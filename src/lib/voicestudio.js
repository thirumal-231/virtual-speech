import "server-only";

// Client for the VoiceStudio desktop app's local API (OpenAI-compatible
// /v1/audio/* plus its own /profiles voice library). Calls are made from the
// Next.js server, which VoiceStudio treats as a trusted loopback client, so no
// API key is needed unless VOICESTUDIO_API_KEY is set (remote backend).

const BASE_URL = (process.env.VOICESTUDIO_URL || "http://127.0.0.1:3900").replace(/\/+$/, "");
const API_KEY = process.env.VOICESTUDIO_API_KEY || "";

export const MAX_SPEECH_CHARS = 4000;
export const MAX_TRANSCRIBE_BYTES = 25 * 1024 * 1024;

export const SPEECH_FORMATS = {
  mp3: "audio/mpeg",
  wav: "audio/wav",
  opus: "audio/ogg",
  aac: "audio/aac",
  flac: "audio/flac",
};

/** VoiceStudio isn't running or can't be reached. Routes map this to 503. */
export class VoiceStudioOfflineError extends Error {
  constructor() {
    super("VoiceStudio isn't running. Open the VoiceStudio app and try again.");
    this.code = "voicestudio_offline";
  }
}

/** VoiceStudio answered with an error. */
export class VoiceStudioError extends Error {
  constructor(message, status) {
    super(message);
    this.code = "voicestudio_error";
    this.status = status;
  }
}

async function vsFetch(path, { timeoutMs = 10_000, headers, ...init } = {}) {
  let res;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      ...init,
      headers: {
        ...(API_KEY && { Authorization: `Bearer ${API_KEY}` }),
        ...headers,
      },
      signal: AbortSignal.timeout(timeoutMs),
      cache: "no-store",
    });
  } catch (err) {
    if (err?.name === "TimeoutError" && timeoutMs > 10_000)
      throw new VoiceStudioError("VoiceStudio took too long to respond.", 504);
    throw new VoiceStudioOfflineError();
  }
  if (!res.ok) throw new VoiceStudioError(await errorMessage(res), res.status);
  return res;
}

async function errorMessage(res) {
  const body = await res.json().catch(() => null);
  const detail = body?.error?.message ?? body?.detail ?? body?.error;
  const text = typeof detail === "string" ? detail : null;
  return text || `VoiceStudio returned ${res.status}.`;
}

function toVoice(profile) {
  return {
    id: profile.id,
    name: profile.name,
    kind: profile.kind ?? null, // "clone" | "design" | …
    language: profile.language && profile.language !== "Auto" ? profile.language : null,
    description: profile.description || "",
    isDemo: Boolean(profile.is_demo),
  };
}

/** Voice library: every voice profile saved in VoiceStudio. */
export async function listVoices() {
  const res = await vsFetch("/profiles", { timeoutMs: 5_000 });
  const profiles = await res.json();
  return profiles
    .map(toVoice)
    .sort((a, b) => a.isDemo - b.isDemo || a.name.localeCompare(b.name));
}

export async function getVoice(id) {
  const voices = await listVoices();
  return voices.find((v) => v.id === id) ?? null;
}

/** The voice's reference recording, as a fetch Response (audio/wav). */
export function voicePreview(id) {
  return vsFetch(`/profiles/${encodeURIComponent(id)}/audio`, { timeoutMs: 15_000 });
}

/**
 * Text-to-speech. Resolves once VoiceStudio starts answering; the returned
 * Response body streams the audio. `voice` is a profile id.
 */
export function synthesize({ text, voice, format = "mp3", speed }) {
  return vsFetch("/v1/audio/speech", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model: "tts-1",
      voice: voice || "default",
      input: text,
      response_format: format,
      ...(speed && { speed }),
    }),
    // Long passages can take a while on the first, cold model load.
    timeoutMs: 5 * 60_000,
  });
}

/** Speech-to-text. `file` is a Blob/File. Returns { text, language? }. */
export async function transcribe({ file, language, prompt }) {
  const form = new FormData();
  form.append("model", "whisper-1");
  form.append("file", file, file.name || "audio.webm");
  form.append("response_format", "json");
  if (language) form.append("language", language);
  if (prompt) form.append("prompt", prompt);
  const res = await vsFetch("/v1/audio/transcriptions", {
    method: "POST",
    body: form,
    timeoutMs: 5 * 60_000,
  });
  const data = await res.json();
  return { text: data.text ?? "", ...(data.language && { language: data.language }) };
}

/** Maps VoiceStudio errors to a JSON Response; rethrows anything else. */
export function voiceStudioErrorResponse(err) {
  if (err instanceof VoiceStudioOfflineError)
    return Response.json({ error: err.message, code: err.code }, { status: 503 });
  if (err instanceof VoiceStudioError) {
    const status = err.status === 404 ? 404 : err.status === 504 ? 504 : 502;
    return Response.json({ error: err.message, code: err.code }, { status });
  }
  throw err;
}
