import { auth } from "@clerk/nextjs/server";
import {
  MAX_SPEECH_CHARS,
  getVoice,
  SPEECH_FORMATS,
  synthesize,
  voiceStudioErrorResponse,
} from "@/lib/voicestudio";

// POST /api/speech  { text, voiceId?, format?, speed? }  →  audio stream
export async function POST(request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const text = typeof body.text === "string" ? body.text.trim() : "";
  if (!text) return Response.json({ error: "Text is required." }, { status: 400 });
  if (text.length > MAX_SPEECH_CHARS)
    return Response.json(
      { error: `Text must be ${MAX_SPEECH_CHARS.toLocaleString()} characters or fewer.` },
      { status: 400 },
    );

  const format = body.format ?? "mp3";
  if (!SPEECH_FORMATS[format])
    return Response.json(
      { error: `Format must be one of: ${Object.keys(SPEECH_FORMATS).join(", ")}.` },
      { status: 400 },
    );

  const speed = body.speed == null ? undefined : Number(body.speed);
  if (speed !== undefined && !(speed >= 0.25 && speed <= 4))
    return Response.json({ error: "Speed must be between 0.25 and 4." }, { status: 400 });

  const voice = body.voiceId == null ? undefined : String(body.voiceId);

  try {
    // VoiceStudio silently falls back to its default voice for unknown ids,
    // so check first rather than speak in the wrong voice.
    if (voice && !(await getVoice(voice)))
      return Response.json({ error: "Voice not found in VoiceStudio." }, { status: 404 });
    const upstream = await synthesize({ text, voice, format, speed });
    // Stream VoiceStudio's audio straight through to the browser.
    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? SPEECH_FORMATS[format],
        "Cache-Control": "no-store",
      },
    });
  } catch (err) {
    return voiceStudioErrorResponse(err);
  }
}
