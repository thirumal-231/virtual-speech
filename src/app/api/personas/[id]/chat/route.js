import { auth } from "@clerk/nextjs/server";
import { getPersonaForChat } from "@/lib/personas";
import {
  buildChatMessages,
  retrieveForChat,
  validateChatMessages,
} from "@/lib/persona-chat";
import { OllamaError, OllamaOfflineError, chatStream } from "@/lib/ollama";

// POST /api/personas/:id/chat  { messages: [{ role, content }] }
//
// Answers as the persona, grounded in its knowledge base (RAG), using local
// Ollama models only. Streams newline-delimited JSON events:
//   { type: "sources", sources: [{ documentId, filename, chunkIndex, score, excerpt }] }
//   { type: "delta", text }   (repeated)
//   { type: "done" }  or  { type: "error", error, code }

const ollamaError = (err) =>
  Response.json(
    { error: err.message, code: err.code },
    { status: err instanceof OllamaOfflineError ? 503 : 502 },
  );

export async function POST(request, { params }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  const persona = await getPersonaForChat(userId, id);
  if (!persona) return Response.json({ error: "Persona not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const { messages, error } = validateChatMessages(body?.messages);
  if (error) return Response.json({ error }, { status: 400 });

  let sources;
  try {
    sources = await retrieveForChat(persona.id, messages);
  } catch (err) {
    if (err instanceof OllamaOfflineError) return ollamaError(err);
    // Answer without knowledge rather than not at all.
    console.error(`Knowledge retrieval for persona ${persona.id} failed:`, err);
    sources = [];
  }

  // Start generating before responding so a missing model or offline Ollama
  // is reported as a proper HTTP error, not mid-stream.
  const generator = chatStream(buildChatMessages(persona, messages, sources), {
    signal: request.signal,
  });
  let first;
  try {
    first = await generator.next();
  } catch (err) {
    if (err instanceof OllamaError || err instanceof OllamaOfflineError) return ollamaError(err);
    throw err;
  }

  const encoder = new TextEncoder();
  // Enqueue/close throw once the client has disconnected; ignore that.
  const send = (controller, event) => {
    try {
      controller.enqueue(encoder.encode(`${JSON.stringify(event)}\n`));
    } catch {}
  };

  const stream = new ReadableStream({
    async start(controller) {
      send(controller, {
        type: "sources",
        sources: sources.map((s) => ({
          documentId: s.documentId,
          filename: s.filename,
          chunkIndex: s.chunkIndex,
          score: Math.round(s.score * 1000) / 1000,
          excerpt: s.content.slice(0, 280),
        })),
      });
      try {
        if (!first.done) send(controller, { type: "delta", text: first.value });
        for await (const text of generator) send(controller, { type: "delta", text });
        send(controller, { type: "done" });
      } catch (err) {
        if (err?.name !== "AbortError") {
          console.error(`Chat for persona ${persona.id} failed:`, err);
          send(controller, {
            type: "error",
            error: err instanceof OllamaError ? err.message : "The reply couldn't be generated.",
            code: err?.code,
          });
        }
      }
      try {
        controller.close();
      } catch {}
    },
    cancel() {
      // Client went away: stop generating.
      generator.return();
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "application/x-ndjson; charset=utf-8",
      "Cache-Control": "no-store",
    },
  });
}
