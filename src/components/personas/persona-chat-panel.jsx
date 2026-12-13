"use client";

import { useEffect, useRef, useState } from "react";
import {
  ArrowUpIcon,
  FileTextIcon,
  Loader2Icon,
  PlayIcon,
  RotateCcwIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

/**
 * Test chat with a saved persona. Replies come from the local Ollama model,
 * grounded in the persona's knowledge base; sources are shown under each reply.
 *
 * messages/setMessages are owned by the builder so the conversation survives
 * closing the panel. speak(key, text) / speakState(key) play a reply in the
 * persona's voice; speak is null when no voice is available.
 */
export function PersonaChatPanel({
  personaId,
  personaName,
  messages,
  setMessages,
  unsaved,
  speak,
  speakState,
  onClose,
}) {
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef = useRef(null);
  const endRef = useRef(null);

  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end" });
  }, [messages]);

  useEffect(() => () => abortRef.current?.abort(), []);

  function updateLast(update) {
    setMessages((list) => [...list.slice(0, -1), update(list.at(-1))]);
  }

  async function send(e) {
    e?.preventDefault();
    const text = input.trim();
    if (!text || busy) return;

    const history = [
      ...messages.filter((m) => !m.error).map(({ role, content }) => ({ role, content })),
      { role: "user", content: text },
    ];
    setMessages((list) => [
      ...list,
      { role: "user", content: text },
      { role: "assistant", content: "", sources: [], pending: true },
    ]);
    setInput("");
    setBusy(true);

    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const res = await fetch(`/api/personas/${personaId}/chat`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: history }),
        signal: controller.signal,
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || "The persona couldn't reply.");
      }

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let buffer = "";
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += value;
        const lines = buffer.split("\n");
        buffer = lines.pop();
        for (const line of lines) {
          if (!line.trim()) continue;
          const event = JSON.parse(line);
          if (event.type === "sources")
            updateLast((m) => ({ ...m, sources: event.sources }));
          else if (event.type === "delta")
            updateLast((m) => ({ ...m, content: m.content + event.text }));
          else if (event.type === "error") throw new Error(event.error);
        }
      }
      updateLast((m) => ({ ...m, pending: false }));
    } catch (err) {
      if (err.name === "AbortError") updateLast((m) => ({ ...m, pending: false, stopped: true }));
      else
        updateLast((m) => ({
          ...m,
          pending: false,
          error: err.message || "The persona couldn't reply.",
        }));
    } finally {
      abortRef.current = null;
      setBusy(false);
    }
  }

  function reset() {
    abortRef.current?.abort();
    setMessages([]);
  }

  return (
    <aside className="flex shrink-0 flex-col border-t bg-background duration-200 animate-in fade-in slide-in-from-right-4 lg:w-96 lg:border-t-0 lg:border-l">
      <div className="flex items-start justify-between gap-2 border-b p-4">
        <div className="min-w-0">
          <h2 className="font-medium">Test chat</h2>
          <p className="text-xs text-muted-foreground">
            Answers from the saved persona and its knowledge, run locally.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            onClick={reset}
            disabled={messages.length === 0}
            aria-label="New conversation"
            title="New conversation"
          >
            <RotateCcwIcon />
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
            <XIcon />
          </Button>
        </div>
      </div>

      {unsaved && (
        <p className="border-b bg-muted/60 px-4 py-2 text-xs text-muted-foreground">
          You have unsaved changes. The chat uses the last saved version.
        </p>
      )}

      <div className="flex min-h-64 flex-1 flex-col gap-4 p-4 lg:overflow-y-auto">
        {messages.length === 0 && (
          <p className="m-auto max-w-56 text-center text-sm text-muted-foreground">
            Ask {personaName || "the persona"} something its documents cover.
          </p>
        )}
        {messages.map((m, i) =>
          m.role === "user" ? (
            <p
              key={i}
              className="max-w-[85%] self-end rounded-2xl bg-primary px-3 py-2 text-sm whitespace-pre-wrap text-primary-foreground"
            >
              {m.content}
            </p>
          ) : (
            <AssistantMessage
              key={i}
              message={m}
              speak={speak && m.content && !m.pending ? () => speak(`chat:${i}`, m.content) : null}
              speakState={speakState(`chat:${i}`)}
            />
          ),
        )}
        <div ref={endRef} />
      </div>

      <form onSubmit={send} className="flex items-end gap-2 border-t p-3">
        <Textarea
          value={input}
          rows={1}
          maxLength={4000}
          placeholder="Message…"
          className="max-h-40 min-h-9 resize-none"
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) send(e);
          }}
        />
        {busy ? (
          <Button
            type="button"
            size="icon"
            variant="outline"
            onClick={() => abortRef.current?.abort()}
            aria-label="Stop"
          >
            <SquareIcon />
          </Button>
        ) : (
          <Button type="submit" size="icon" disabled={!input.trim()} aria-label="Send">
            <ArrowUpIcon />
          </Button>
        )}
      </form>
    </aside>
  );
}

function AssistantMessage({ message, speak, speakState }) {
  const { content, sources, pending, error, stopped } = message;
  return (
    <div className="flex max-w-[92%] flex-col gap-1.5 self-start">
      <div className="rounded-2xl bg-muted px-3 py-2 text-sm whitespace-pre-wrap">
        {content}
        {pending && !content && (
          <span className="flex items-center gap-2 text-muted-foreground">
            <Loader2Icon className="size-3.5 animate-spin" />
            {sources?.length ? "Thinking…" : "Searching knowledge…"}
          </span>
        )}
        {error && <span className="block text-destructive">{error}</span>}
        {stopped && <span className="block text-xs text-muted-foreground">Stopped.</span>}
      </div>
      {(sources?.length > 0 || speak) && !pending && (
        <div className="flex flex-wrap items-center gap-1.5">
          {speak && (
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              onClick={speak}
              aria-label={speakState === "idle" ? "Play reply" : "Stop"}
            >
              {speakState === "loading" ? (
                <Loader2Icon className="animate-spin" />
              ) : speakState === "playing" ? (
                <SquareIcon />
              ) : (
                <PlayIcon />
              )}
            </Button>
          )}
          {sources.map((s) => (
            <span
              key={`${s.documentId}:${s.chunkIndex}`}
              title={s.excerpt}
              className="inline-flex max-w-full items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] text-muted-foreground"
            >
              <FileTextIcon className="size-3 shrink-0" />
              <span className="truncate">{s.filename}</span>
              <span className="tabular-nums">{Math.round(s.score * 100)}%</span>
            </span>
          ))}
        </div>
      )}
    </div>
  );
}
