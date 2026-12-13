import "server-only";

// Client for a local Ollama server, used to embed knowledge-base text and to
// generate persona replies.
// Everything stays on this machine: no hosted model API is involved.

const BASE_URL = (process.env.OLLAMA_URL || "http://127.0.0.1:11434").replace(/\/+$/, "");
export const EMBED_MODEL = process.env.OLLAMA_EMBED_MODEL || "nomic-embed-text";
export const CHAT_MODEL = process.env.OLLAMA_CHAT_MODEL || "llama3.1:8b";
// Context window for chat; must fit the system prompt, retrieved knowledge
// and conversation history.
const CHAT_CONTEXT = Number(process.env.OLLAMA_CHAT_CONTEXT) || 8192;

// Texts sent per /api/embed request.
const EMBED_BATCH = 32;

// nomic-embed-text is trained with task prefixes; other models ignore them
// harmlessly, but set OLLAMA_EMBED_PREFIXES=false to turn them off.
const USE_PREFIXES = process.env.OLLAMA_EMBED_PREFIXES !== "false";
const DOCUMENT_PREFIX = USE_PREFIXES ? "search_document: " : "";
const QUERY_PREFIX = USE_PREFIXES ? "search_query: " : "";

/** Ollama isn't running or can't be reached. Routes map this to 503. */
export class OllamaOfflineError extends Error {
  constructor() {
    super("Ollama isn't running. Start it with `ollama serve` and try again.");
    this.code = "ollama_offline";
  }
}

/** Ollama answered with an error (e.g. the model isn't pulled). */
export class OllamaError extends Error {
  constructor(message, status) {
    super(message);
    this.code = "ollama_error";
    this.status = status;
  }
}

function modelHint(message, model) {
  return /not found/i.test(message)
    ? `Model "${model}" isn't pulled. Run \`ollama pull ${model}\`.`
    : message;
}

async function ollamaFetch(path, { timeoutMs = 120_000, body, signal, raw = false } = {}) {
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: signal
        ? AbortSignal.any([signal, AbortSignal.timeout(timeoutMs)])
        : AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (err) {
    if (err?.name === "TimeoutError") throw new OllamaError("Ollama timed out.", 504);
    if (err?.name === "AbortError") throw err;
    throw new OllamaOfflineError();
  }
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const message = data.error || `Ollama returned ${res.status}.`;
    throw new OllamaError(res.status === 404 ? modelHint(message, body.model) : message, res.status);
  }
  return raw ? res : res.json();
}

async function embed(inputs) {
  const out = [];
  for (let i = 0; i < inputs.length; i += EMBED_BATCH) {
    const { embeddings } = await ollamaFetch("/api/embed", {
      body: { model: EMBED_MODEL, input: inputs.slice(i, i + EMBED_BATCH), truncate: true },
    });
    out.push(...embeddings);
  }
  return out;
}

/** Embeds document chunks. Returns one vector per text, in order. */
export function embedDocuments(texts) {
  return embed(texts.map((t) => DOCUMENT_PREFIX + t));
}

/** Embeds a search query. */
export async function embedQuery(text) {
  const [vector] = await embed([QUERY_PREFIX + text]);
  return vector;
}

/**
 * Streams a chat reply. Yields text deltas as the model produces them.
 * messages: [{ role: "system" | "user" | "assistant", content }]
 */
export async function* chatStream(messages, { signal, temperature = 0.4 } = {}) {
  const res = await ollamaFetch("/api/chat", {
    raw: true,
    signal,
    // Generous: the first request may have to load the model into memory.
    timeoutMs: 300_000,
    body: {
      model: CHAT_MODEL,
      messages,
      stream: true,
      options: { num_ctx: CHAT_CONTEXT, temperature },
    },
  });

  // Ollama streams one JSON object per line.
  const decoder = new TextDecoder();
  let buffer = "";
  for await (const bytes of res.body) {
    buffer += decoder.decode(bytes, { stream: true });
    let newline;
    while ((newline = buffer.indexOf("\n")) !== -1) {
      const line = buffer.slice(0, newline).trim();
      buffer = buffer.slice(newline + 1);
      if (!line) continue;
      const event = JSON.parse(line);
      if (event.error) throw new OllamaError(event.error, 500);
      if (event.message?.content) yield event.message.content;
      if (event.done) return;
    }
  }
}
