"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeftIcon,
  AudioLinesIcon,
  CheckIcon,
  FileTextIcon,
  CircleAlertIcon,
  MessageCircleIcon,
  Loader2Icon,
  PlayIcon,
  RefreshCwIcon,
  SquareIcon,
  Trash2Icon,
  UploadIcon,
  UserRoundIcon,
  XIcon,
} from "lucide-react";
import { toast } from "sonner";
import { cn } from "cn";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { voiceDetails, voiceName } from "@/lib/voice-format";
import { PersonaChatPanel } from "@/components/personas/persona-chat-panel";
import {
  KNOWLEDGE_ACCEPT,
  KNOWLEDGE_TYPES,
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BYTES,
  fileExtension,
} from "@/lib/knowledge";

const EDITABLE = ["name", "systemPrompt", "avatarId", "voiceId"];

export function PersonaBuilder() {
  const { id } = useParams();
  const avatarId = useSearchParams().get("avatarId");
  // Keyed so all state resets when switching between personas.
  return (
    <Builder key={id ?? "new"} personaId={id ?? null} initialAvatarId={avatarId} />
  );
}

function Builder({ personaId, initialAvatarId }) {
  const router = useRouter();
  const isNew = !personaId;

  const [status, setStatus] = useState(isNew ? "ready" : "loading"); // loading | ready | notfound | error
  const [saved, setSaved] = useState(null);
  const [draft, setDraft] = useState({
    name: "",
    systemPrompt: "",
    avatarId: initialAvatarId,
    voiceId: null,
  });
  const [documents, setDocuments] = useState([]);
  const [pending, setPending] = useState([]); // [{ key, file }]
  const [removed, setRemoved] = useState([]); // document ids
  const [avatars, setAvatars] = useState(null);
  const [voices, setVoices] = useState(null); // null while loading
  const [voicesError, setVoicesError] = useState(null); // { message, offline }
  const player = useAudioPlayer();
  const [panel, setPanel] = useState(null); // "avatar" | "voice" | "chat" | null
  const [chat, setChat] = useState([]); // test chat messages
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/avatars")
      .then((res) => (res.ok ? res.json() : { avatars: [] }))
      .then((data) => setAvatars(data.avatars))
      .catch(() => setAvatars([]));
  }, []);

  function applyVoices({ voices, error }) {
    setVoices(voices);
    setVoicesError(error);
  }

  useEffect(() => {
    fetchVoices().then(applyVoices);
  }, []);

  function reloadVoices() {
    setVoices(null);
    setVoicesError(null);
    fetchVoices().then(applyVoices);
  }

  useEffect(() => {
    if (isNew) return;
    let cancelled = false;
    Promise.all([
      fetch(`/api/personas/${personaId}`),
      fetch(`/api/personas/${personaId}/documents`),
    ])
      .then(async ([pRes, dRes]) => {
        if (cancelled) return;
        if (pRes.status === 404) return setStatus("notfound");
        if (!pRes.ok || !dRes.ok) throw new Error();
        const { persona } = await pRes.json();
        const { documents } = await dRes.json();
        if (cancelled) return;
        setSaved(persona);
        setDraft(pick(persona));
        setDocuments(documents);
        setStatus("ready");
      })
      .catch(() => !cancelled && setStatus("error"));
    return () => {
      cancelled = true;
    };
  }, [isNew, personaId]);

  const changes = saved
    ? Object.fromEntries(
        EDITABLE.filter((k) => draft[k] !== saved[k]).map((k) => [k, draft[k]]),
      )
    : pick(draft);
  const dirty =
    isNew ||
    Object.keys(changes).length > 0 ||
    pending.length > 0 ||
    removed.length > 0;
  const hasUnsaved = isNew
    ? Boolean(draft.name || draft.systemPrompt || pending.length)
    : dirty;

  useEffect(() => {
    if (!hasUnsaved) return;
    const warn = (e) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsaved]);

  const visibleDocs = documents.filter((d) => !removed.includes(d.id));
  const indexing = documents.some(
    (d) => d.indexStatus === "pending" || d.indexStatus === "processing",
  );

  // Poll while documents are being embedded so their status stays current.
  useEffect(() => {
    if (isNew || !indexing) return;
    const timer = setInterval(async () => {
      const res = await fetch(`/api/personas/${personaId}/documents`).catch(() => null);
      if (!res?.ok) return;
      const { documents: fresh } = await res.json();
      setDocuments((docs) => {
        const byId = new Map(fresh.map((d) => [d.id, d]));
        return docs.map((d) => byId.get(d.id) ?? d);
      });
    }, 2000);
    return () => clearInterval(timer);
  }, [isNew, indexing, personaId]);

  async function reindex(docId) {
    const res = await fetch(`/api/personas/${personaId}/documents/${docId}/reindex`, {
      method: "POST",
    });
    if (!res.ok) return toast.error("Couldn't restart indexing.");
    setDocuments((docs) =>
      docs.map((d) => (d.id === docId ? { ...d, indexStatus: "pending", indexError: null } : d)),
    );
  }
  const selectedAvatar =
    avatars?.find((a) => a.id === draft.avatarId) ??
    (saved?.avatar?.id === draft.avatarId ? saved.avatar : null);
  const selectedVoice = resolveSelectedVoice(
    draft.voiceId,
    voices,
    voicesError,
    saved?.voice,
  );
  const canTestVoice = Boolean(selectedVoice?.name && !selectedVoice.status);

  // Chat replies are spoken in the saved persona's voice, if it's available.
  const chatVoice = saved?.voice?.name && !saved.voice.status ? saved.voice : null;
  function speakReply(key, text) {
    player.play(key, () =>
      fetchAudio("/api/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: text.slice(0, 4000), voiceId: chatVoice.id }),
      }),
    );
  }

  function testVoice() {
    const name = draft.name.trim();
    const text = name
      ? `Hi, I'm ${name}. This is how I'll sound when we talk.`
      : "Hi there. This is how I'll sound when we talk.";
    player.play(`test:${selectedVoice.id}`, () =>
      fetchAudio("/api/speech", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, voiceId: selectedVoice.id }),
      }),
    );
  }

  const set = (key) => (value) => setDraft((d) => ({ ...d, [key]: value }));

  function addFiles(fileList) {
    const files = Array.from(fileList);
    let room = MAX_DOCUMENTS - visibleDocs.length - pending.length;
    const accepted = [];
    for (const file of files) {
      if (!KNOWLEDGE_TYPES[fileExtension(file.name)]) {
        toast.error(`${file.name}: unsupported file type`);
      } else if (file.size === 0) {
        toast.error(`${file.name}: file is empty`);
      } else if (file.size > MAX_DOCUMENT_BYTES) {
        toast.error(`${file.name}: larger than ${formatBytes(MAX_DOCUMENT_BYTES)}`);
      } else if (room <= 0) {
        toast.error(`A persona can have at most ${MAX_DOCUMENTS} documents.`);
        break;
      } else {
        accepted.push({ key: crypto.randomUUID(), file });
        room--;
      }
    }
    if (accepted.length) setPending((p) => [...p, ...accepted]);
  }

  async function save(e) {
    e?.preventDefault();
    if (!draft.name.trim()) {
      setError("Give your persona a name.");
      return;
    }
    setSaving(true);
    setError("");
    try {
      let persona = saved;
      if (isNew || Object.keys(changes).length > 0) {
        const res = await fetch(isNew ? "/api/personas" : `/api/personas/${personaId}`, {
          method: isNew ? "POST" : "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(changes),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(data.error || "Couldn't save the persona.");
        persona = data.persona;
      }

      for (const docId of removed) {
        await fetch(`/api/personas/${persona.id}/documents/${docId}`, {
          method: "DELETE",
        });
      }

      const failed = [];
      const uploaded = [];
      for (const item of pending) {
        const body = new FormData();
        body.append("file", item.file);
        const res = await fetch(`/api/personas/${persona.id}/documents`, {
          method: "POST",
          body,
        });
        const data = await res.json().catch(() => ({}));
        if (res.ok) uploaded.push(data.document);
        else {
          failed.push(item);
          toast.error(`${item.file.name}: ${data.error || "upload failed"}`);
        }
      }

      if (isNew) {
        toast.success("Persona created");
        router.replace(`/dashboard/build/${persona.id}`);
        return;
      }
      setSaved(persona);
      setDraft(pick(persona));
      setDocuments((docs) => [
        ...uploaded,
        ...docs.filter((d) => !removed.includes(d.id)),
      ]);
      setRemoved([]);
      setPending(failed);
      if (failed.length === 0) toast.success("Persona saved");
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete "${saved.name}"? This can't be undone.`)) return;
    setDeleting(true);
    try {
      const res = await fetch(`/api/personas/${personaId}`, { method: "DELETE" });
      if (!res.ok) throw new Error();
      toast.success("Persona deleted");
      router.push("/dashboard/personas");
    } catch {
      setError("Couldn't delete the persona.");
      setDeleting(false);
    }
  }

  if (status !== "ready") {
    return (
      <div className="flex flex-col items-center gap-3 py-24 text-center text-sm text-muted-foreground">
        {status === "loading" ? (
          <Loader2Icon className="size-5 animate-spin" />
        ) : (
          <>
            <p>
              {status === "notfound"
                ? "This persona doesn't exist."
                : "Couldn't load this persona."}
            </p>
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/dashboard/personas" />}>
              Back to personas
            </Button>
          </>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col lg:h-[calc(100dvh-3.5rem-1px)] lg:flex-row">
      {/* Builder form */}
      <form
        onSubmit={save}
        className="flex min-w-0 flex-1 flex-col gap-6 p-6 lg:overflow-y-auto"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <Button
              variant="ghost"
              size="icon-sm"
              nativeButton={false}
              render={<Link href="/dashboard/personas" aria-label="Back to personas" />}
            >
              <ArrowLeftIcon />
            </Button>
            <div className="min-w-0">
              <h1 className="truncate text-2xl font-semibold tracking-tight">
                {isNew ? "Build a persona" : saved.name}
              </h1>
              {!isNew && (
                <p className="font-mono text-xs text-muted-foreground">{saved.id}</p>
              )}
            </div>
          </div>
          <div className="flex items-center gap-2">
            {!isNew && dirty && <Badge variant="outline">Unsaved changes</Badge>}
            {!isNew && (
              <Button
                type="button"
                variant="destructive"
                size="icon"
                onClick={remove}
                disabled={deleting}
                aria-label="Delete persona"
              >
                {deleting ? <Loader2Icon className="animate-spin" /> : <Trash2Icon />}
              </Button>
            )}
            <Button type="submit" disabled={!dirty || saving}>
              {saving && <Loader2Icon data-icon="inline-start" className="animate-spin" />}
              {isNew ? "Create persona" : "Save"}
            </Button>
          </div>
        </div>

        {error && <p className="text-sm text-destructive">{error}</p>}

        <div className="flex flex-col gap-2">
          <Label htmlFor="persona-name">Persona name</Label>
          <Input
            id="persona-name"
            value={draft.name}
            maxLength={60}
            placeholder="e.g. Support agent"
            autoComplete="off"
            onChange={(e) => set("name")(e.target.value)}
          />
        </div>

        <Section
          step={1}
          title="System prompt"
          description="How the persona should think, speak and behave."
        >
          <Textarea
            value={draft.systemPrompt}
            maxLength={20000}
            rows={8}
            placeholder="You are a friendly product specialist. Keep answers short and…"
            className="min-h-40"
            onChange={(e) => set("systemPrompt")(e.target.value)}
          />
          <p className="self-end text-xs text-muted-foreground">
            {draft.systemPrompt.length.toLocaleString()} / 20,000
          </p>
        </Section>

        <Section
          step={2}
          title="Avatar"
          description="The face this persona speaks through."
          active={panel === "avatar"}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={panel === "avatar"}
              onClick={() => setPanel(panel === "avatar" ? null : "avatar")}
            >
              {selectedAvatar ? "Change" : "Choose avatar"}
            </Button>
          }
        >
          {selectedAvatar ? (
            <SelectedRow
              media={
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedAvatar.imageUrl}
                  alt=""
                  className="size-10 rounded-2xl object-cover"
                />
              }
              title={selectedAvatar.name}
              subtitle={<span className="font-mono">{selectedAvatar.id}</span>}
              onClear={() => set("avatarId")(null)}
            />
          ) : (
            <p className="text-sm text-muted-foreground">No avatar selected.</p>
          )}
        </Section>

        <Section
          step={3}
          title="Voice"
          description="How the persona sounds."
          active={panel === "voice"}
          action={
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-expanded={panel === "voice"}
              onClick={() => setPanel(panel === "voice" ? null : "voice")}
            >
              {selectedVoice ? "Change" : "Choose voice"}
            </Button>
          }
        >
          {selectedVoice ? (
            <SelectedRow
              media={<VoiceIcon />}
              title={voiceName(selectedVoice)}
              subtitle={voiceDetails(selectedVoice)}
              onClear={() => set("voiceId")(null)}
              extra={
                canTestVoice && (
                  <PlayButton
                    label="Test voice"
                    showLabel
                    state={player.stateFor(`test:${selectedVoice.id}`)}
                    onClick={testVoice}
                  />
                )
              }
            />
          ) : (
            <p className="text-sm text-muted-foreground">No voice selected.</p>
          )}
        </Section>

        <Section
          step={4}
          title="Knowledge"
          description="Documents the persona can draw on when answering."
        >
          <KnowledgeDropzone onFiles={addFiles} />
          {(visibleDocs.length > 0 || pending.length > 0) && (
            <ul className="flex flex-col gap-2">
              {pending.map(({ key, file }) => (
                <DocumentRow
                  key={key}
                  name={file.name}
                  size={file.size}
                  badge="Not uploaded"
                  onRemove={() => setPending((p) => p.filter((x) => x.key !== key))}
                />
              ))}
              {visibleDocs.map((doc) => (
                <DocumentRow
                  key={doc.id}
                  name={doc.filename}
                  size={doc.size}
                  href={`/api/personas/${personaId}/documents/${doc.id}`}
                  index={doc}
                  onReindex={() => reindex(doc.id)}
                  onRemove={() => setRemoved((r) => [...r, doc.id])}
                />
              ))}
            </ul>
          )}
          {(pending.length > 0 || removed.length > 0) && (
            <p className="text-xs text-muted-foreground">
              Document changes are applied when you {isNew ? "create" : "save"} the persona.
            </p>
          )}
        </Section>
      </form>

      {/* Picker panel, opened beside the avatar view */}
      {panel === "avatar" && (
        <AvatarPicker
          avatars={avatars}
          selectedId={draft.avatarId}
          onSelect={(id) => {
            set("avatarId")(id);
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "voice" && (
        <VoicePicker
          voices={voices}
          error={voicesError}
          onRetry={reloadVoices}
          player={player}
          selectedId={draft.voiceId}
          onSelect={(id) => {
            set("voiceId")(id);
            setPanel(null);
          }}
          onClose={() => setPanel(null)}
        />
      )}
      {panel === "chat" && !isNew && (
        <PersonaChatPanel
          personaId={personaId}
          personaName={saved.name}
          messages={chat}
          setMessages={setChat}
          unsaved={dirty}
          speak={chatVoice ? speakReply : null}
          speakState={player.stateFor}
          onClose={() => setPanel(null)}
        />
      )}

      {/* Avatar view */}
      <AvatarView
        avatar={selectedAvatar}
        voice={selectedVoice}
        personaName={draft.name.trim()}
        documentCount={visibleDocs.length + pending.length}
        onChooseAvatar={() => setPanel("avatar")}
        onOpenChat={isNew ? null : () => setPanel(panel === "chat" ? null : "chat")}
        chatOpen={panel === "chat"}
      />
    </div>
  );
}

function pick(obj) {
  return {
    name: obj.name ?? "",
    systemPrompt: obj.systemPrompt ?? "",
    avatarId: obj.avatarId ?? null,
    voiceId: obj.voiceId ?? null,
  };
}

async function fetchVoices() {
  try {
    const res = await fetch("/api/voices");
    const data = await res.json().catch(() => ({}));
    if (res.ok) return { voices: data.voices, error: null };
    return {
      voices: [],
      error: {
        message: data.error || "Couldn't load voices.",
        offline: data.code === "voicestudio_offline",
      },
    };
  } catch {
    return { voices: [], error: { message: "Couldn't load voices.", offline: false } };
  }
}

// The voice to show for the draft's voiceId. While the library is loading or
// VoiceStudio is unreachable, fall back to what the server resolved on load.
function resolveSelectedVoice(id, voices, voicesError, savedVoice) {
  if (!id) return null;
  const found = voices?.find((v) => v.id === id);
  if (found) return found;
  if (savedVoice?.id === id && (voices === null || voicesError)) return savedVoice;
  return { id, name: null, status: voicesError?.offline ? "offline" : "missing" };
}

/** Fetches audio and returns an object URL; throws with the API's message. */
async function fetchAudio(url, init) {
  const res = await fetch(url, init);
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    throw new Error(data.error || "Couldn't load audio.");
  }
  return URL.createObjectURL(await res.blob());
}

/** Plays one clip at a time. `play(key, load)` toggles; load returns a URL. */
function useAudioPlayer() {
  const audioRef = useRef(null);
  const urlRef = useRef(null);
  const requestRef = useRef(0);
  const [current, setCurrent] = useState({ key: null, loading: false });

  function release() {
    audioRef.current?.pause();
    audioRef.current = null;
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    urlRef.current = null;
  }

  function stop() {
    requestRef.current++;
    release();
    setCurrent({ key: null, loading: false });
  }

  async function play(key, load) {
    if (current.key === key) return stop();
    release();
    const request = ++requestRef.current;
    setCurrent({ key, loading: true });
    try {
      const url = await load();
      if (request !== requestRef.current) return URL.revokeObjectURL(url);
      urlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => request === requestRef.current && stop();
      await audio.play();
      if (request === requestRef.current) setCurrent({ key, loading: false });
    } catch (err) {
      if (request !== requestRef.current) return;
      release();
      setCurrent({ key: null, loading: false });
      toast.error(err.message || "Couldn't play audio.");
    }
  }

  useEffect(
    () => () => {
      requestRef.current++;
      audioRef.current?.pause();
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    },
    [],
  );

  return {
    play,
    stop,
    stateFor: (key) =>
      current.key !== key ? "idle" : current.loading ? "loading" : "playing",
  };
}

function PlayButton({ label, state, onClick, showLabel = false }) {
  const icon =
    state === "loading" ? (
      <Loader2Icon className="animate-spin" />
    ) : state === "playing" ? (
      <SquareIcon />
    ) : (
      <PlayIcon />
    );
  const text = state === "idle" ? label : state === "loading" ? "Generating…" : "Stop";
  return showLabel ? (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      {icon}
      {text}
    </Button>
  ) : (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      onClick={onClick}
      aria-label={state === "idle" ? label : "Stop"}
    >
      {icon}
    </Button>
  );
}

function formatBytes(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}

function Section({ step, title, description, action, active, children }) {
  return (
    <section
      className={cn(
        "flex flex-col gap-4 rounded-3xl bg-card p-5 ring-1 ring-foreground/5 transition",
        active && "ring-primary/40",
      )}
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex gap-3">
          <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-primary text-xs font-medium text-primary-foreground">
            {step}
          </span>
          <div>
            <h2 className="font-medium">{title}</h2>
            <p className="text-sm text-muted-foreground">{description}</p>
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

function SelectedRow({ media, title, subtitle, onClear, extra }) {
  return (
    <div className="flex items-center gap-3 rounded-3xl bg-muted/60 p-2 pr-3">
      {media}
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium">{title}</p>
        <p className="truncate text-xs text-muted-foreground">{subtitle}</p>
      </div>
      {extra}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onClear}
        aria-label={`Remove ${title}`}
      >
        <XIcon />
      </Button>
    </div>
  );
}

function VoiceIcon({ className }) {
  return (
    <span
      className={cn(
        "flex size-10 shrink-0 items-center justify-center rounded-2xl bg-primary/10 text-primary",
        className,
      )}
    >
      <AudioLinesIcon className="size-5" />
    </span>
  );
}

function KnowledgeDropzone({ onFiles }) {
  const inputRef = useRef(null);
  const [over, setOver] = useState(false);

  return (
    <div
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        onFiles(e.dataTransfer.files);
      }}
      className={cn(
        "flex flex-col items-center gap-2 rounded-3xl border border-dashed px-6 py-8 text-center transition",
        over && "border-primary bg-primary/5",
      )}
    >
      <UploadIcon className="size-5 text-muted-foreground" />
      <p className="text-sm">
        Drag files here or{" "}
        <button
          type="button"
          className="font-medium text-primary underline-offset-4 hover:underline"
          onClick={() => inputRef.current?.click()}
        >
          browse
        </button>
      </p>
      <p className="text-xs text-muted-foreground">
        PDF, DOC, DOCX, Markdown, CSV, JSON or LOG · up to{" "}
        {formatBytes(MAX_DOCUMENT_BYTES)} each · {MAX_DOCUMENTS} files max
      </p>
      <input
        ref={inputRef}
        type="file"
        multiple
        accept={KNOWLEDGE_ACCEPT}
        className="hidden"
        onChange={(e) => {
          onFiles(e.target.files);
          e.target.value = "";
        }}
      />
    </div>
  );
}

const INDEX_LABELS = {
  pending: "Queued",
  processing: "Indexing",
  failed: "Index failed",
  unsupported: "Not indexed",
};

function IndexStatus({ index, onReindex }) {
  const { indexStatus: status, indexError: error, chunkCount } = index;
  if (status === "ready")
    return (
      <Badge variant="secondary" title="Embedded locally with Ollama">
        <CheckIcon data-icon="inline-start" />
        {chunkCount} {chunkCount === 1 ? "chunk" : "chunks"}
      </Badge>
    );
  const busy = status === "pending" || status === "processing";
  return (
    <>
      <Badge variant={busy ? "outline" : "destructive"} title={error || undefined}>
        {busy ? (
          <Loader2Icon data-icon="inline-start" className="animate-spin" />
        ) : (
          <CircleAlertIcon data-icon="inline-start" />
        )}
        {INDEX_LABELS[status] ?? status}
      </Badge>
      {status === "failed" && (
        <Button
          type="button"
          variant="ghost"
          size="icon-sm"
          onClick={onReindex}
          aria-label="Retry indexing"
          title={error ? `Retry: ${error}` : "Retry indexing"}
        >
          <RefreshCwIcon />
        </Button>
      )}
    </>
  );
}

function DocumentRow({ name, size, href, badge, index, onReindex, onRemove }) {
  return (
    <li className="flex items-center gap-3 rounded-2xl bg-muted/60 py-2 pr-2 pl-3">
      <FileTextIcon className="size-4 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        {href ? (
          <a href={href} className="block truncate text-sm font-medium hover:underline">
            {name}
          </a>
        ) : (
          <p className="truncate text-sm font-medium">{name}</p>
        )}
        <p className="truncate text-xs text-muted-foreground">
          {formatBytes(size)}
          {index?.indexError && index.indexStatus !== "ready" && ` · ${index.indexError}`}
        </p>
      </div>
      {badge && <Badge variant="outline">{badge}</Badge>}
      {index && <IndexStatus index={index} onReindex={onReindex} />}
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        onClick={onRemove}
        aria-label={`Remove ${name}`}
      >
        <XIcon />
      </Button>
    </li>
  );
}

function PanelShell({ title, description, onClose, children }) {
  return (
    <aside className="flex shrink-0 flex-col border-t bg-background duration-200 animate-in fade-in slide-in-from-right-4 lg:w-80 lg:border-t-0 lg:border-l">
      <div className="flex items-start justify-between gap-2 border-b p-4">
        <div>
          <h2 className="font-medium">{title}</h2>
          <p className="text-xs text-muted-foreground">{description}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onClose} aria-label="Close">
          <XIcon />
        </Button>
      </div>
      <div className="flex-1 p-4 lg:overflow-y-auto">{children}</div>
    </aside>
  );
}

function AvatarPicker({ avatars, selectedId, onSelect, onClose }) {
  return (
    <PanelShell title="Choose an avatar" description="Your avatars" onClose={onClose}>
      {avatars === null ? (
        <div className="flex justify-center py-8 text-muted-foreground">
          <Loader2Icon className="size-5 animate-spin" />
        </div>
      ) : avatars.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-muted-foreground">
          <UserRoundIcon className="size-6" />
          <p>You don&apos;t have any avatars yet.</p>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href="/dashboard/avatars" />}>
            Create an avatar
          </Button>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3">
          {avatars.map((avatar) => {
            const selected = avatar.id === selectedId;
            return (
              <li key={avatar.id}>
                <button
                  type="button"
                  onClick={() => onSelect(avatar.id)}
                  aria-pressed={selected}
                  className={cn(
                    "relative flex w-full flex-col overflow-hidden rounded-2xl bg-card text-left ring-1 ring-foreground/5 transition hover:ring-primary/40 focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none",
                    selected && "ring-2 ring-primary hover:ring-primary",
                  )}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={avatar.imageUrl}
                    alt=""
                    loading="lazy"
                    className="aspect-square w-full object-cover"
                  />
                  <span className="truncate px-2 py-1.5 text-xs font-medium">
                    {avatar.name}
                  </span>
                  {selected && <SelectedCheck className="absolute top-2 right-2" />}
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </PanelShell>
  );
}

function VoicePicker({ voices, error, onRetry, player, selectedId, onSelect, onClose }) {
  const description =
    voices === null
      ? "Loading voices from VoiceStudio…"
      : error
        ? "VoiceStudio voice library"
        : `${voices.length} ${voices.length === 1 ? "voice" : "voices"} in VoiceStudio`;

  return (
    <PanelShell title="Choose a voice" description={description} onClose={onClose}>
      {voices === null ? (
        <div className="flex justify-center py-8 text-muted-foreground">
          <Loader2Icon className="size-5 animate-spin" />
        </div>
      ) : error || voices.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-8 text-center text-sm text-muted-foreground">
          {error ? <CircleAlertIcon className="size-6" /> : <AudioLinesIcon className="size-6" />}
          <div className="flex flex-col gap-1">
            <p className="font-medium text-foreground">
              {error?.offline
                ? "VoiceStudio isn't running"
                : error
                  ? "Couldn't load voices"
                  : "No voices yet"}
            </p>
            <p>
              {error?.offline
                ? "Open the VoiceStudio app on this Mac, then try again."
                : error
                  ? error.message
                  : "Clone or design a voice in VoiceStudio, then refresh."}
            </p>
          </div>
          <Button size="sm" variant="outline" onClick={onRetry}>
            <RefreshCwIcon />
            {error ? "Try again" : "Refresh"}
          </Button>
        </div>
      ) : (
        <div className="flex flex-col gap-3">
          <ul className="flex flex-col gap-2">
            {voices.map((voice) => {
              const selected = voice.id === selectedId;
              const previewKey = `preview:${voice.id}`;
              return (
                <li
                  key={voice.id}
                  className={cn(
                    "flex items-center gap-1 rounded-2xl pr-2 ring-1 ring-foreground/5 transition hover:bg-muted/60",
                    selected && "bg-primary/5 ring-2 ring-primary",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => onSelect(voice.id)}
                    aria-pressed={selected}
                    className="flex min-w-0 flex-1 items-center gap-3 rounded-2xl p-2 text-left focus-visible:ring-3 focus-visible:ring-ring/30 focus-visible:outline-none"
                  >
                    <VoiceIcon />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-medium">{voice.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {voiceDetails(voice)}
                      </span>
                      {voice.description && (
                        <span className="block truncate text-xs text-muted-foreground">
                          {voice.description}
                        </span>
                      )}
                    </span>
                    {selected && <SelectedCheck />}
                  </button>
                  <PlayButton
                    label={`Preview ${voice.name}`}
                    state={player.stateFor(previewKey)}
                    onClick={() =>
                      player.play(previewKey, () =>
                        fetchAudio(`/api/voices/${encodeURIComponent(voice.id)}/preview`),
                      )
                    }
                  />
                </li>
              );
            })}
          </ul>
          <Button size="sm" variant="ghost" className="self-center" onClick={onRetry}>
            <RefreshCwIcon />
            Refresh
          </Button>
        </div>
      )}
    </PanelShell>
  );
}

function SelectedCheck({ className }) {
  return (
    <span
      className={cn(
        "flex size-5 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground",
        className,
      )}
    >
      <CheckIcon className="size-3" />
    </span>
  );
}

function AvatarView({
  avatar,
  voice,
  personaName,
  documentCount,
  onChooseAvatar,
  onOpenChat,
  chatOpen,
}) {
  return (
    <aside className="flex shrink-0 flex-col gap-4 border-t bg-sidebar p-5 lg:w-[22rem] lg:overflow-y-auto lg:border-t-0 lg:border-l">
      <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
        Avatar view
      </p>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={avatar.imageUrl}
          alt={avatar.name}
          className="aspect-[3/4] w-full rounded-3xl object-cover ring-1 ring-foreground/10"
        />
      ) : (
        <button
          type="button"
          onClick={onChooseAvatar}
          className="flex aspect-[3/4] w-full flex-col items-center justify-center gap-2 rounded-3xl border border-dashed text-sm text-muted-foreground transition hover:border-primary hover:text-foreground"
        >
          <UserRoundIcon className="size-8" />
          Choose an avatar
        </button>
      )}
      <div className="flex flex-col gap-1">
        <p className="truncate text-lg font-semibold">
          {personaName || "Untitled persona"}
        </p>
        {avatar && (
          <p className="truncate text-sm text-muted-foreground">
            Avatar: {avatar.name}
          </p>
        )}
      </div>
      <dl className="flex flex-col gap-2 text-sm">
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-background/70 px-3 py-2">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <AudioLinesIcon className="size-4" />
            Voice
          </dt>
          <dd className="truncate font-medium">
            {voice ? voiceName(voice) : "—"}
          </dd>
        </div>
        <div className="flex items-center justify-between gap-2 rounded-2xl bg-background/70 px-3 py-2">
          <dt className="flex items-center gap-2 text-muted-foreground">
            <FileTextIcon className="size-4" />
            Knowledge
          </dt>
          <dd className="font-medium">
            {documentCount} {documentCount === 1 ? "document" : "documents"}
          </dd>
        </div>
      </dl>
      {onOpenChat && (
        <Button
          type="button"
          variant={chatOpen ? "secondary" : "outline"}
          onClick={onOpenChat}
          aria-expanded={chatOpen}
        >
          <MessageCircleIcon data-icon="inline-start" />
          {chatOpen ? "Close test chat" : "Test chat"}
        </Button>
      )}
    </aside>
  );
}
