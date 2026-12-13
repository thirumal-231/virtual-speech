import { auth } from "@clerk/nextjs/server";
import {
  MAX_TRANSCRIBE_BYTES,
  transcribe,
  voiceStudioErrorResponse,
} from "@/lib/voicestudio";

// POST /api/transcribe  multipart: file (audio), language?, prompt?  →  { text }
export async function POST(request) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  const file = form?.get("file");
  if (!file || typeof file === "string")
    return Response.json({ error: "Attach an audio file as `file`." }, { status: 400 });
  if (file.size === 0)
    return Response.json({ error: "The audio file is empty." }, { status: 400 });
  if (file.size > MAX_TRANSCRIBE_BYTES)
    return Response.json({ error: "Audio must be 25 MB or smaller." }, { status: 413 });

  const language = form.get("language");
  const prompt = form.get("prompt");

  try {
    const result = await transcribe({
      file,
      language: typeof language === "string" ? language : undefined,
      prompt: typeof prompt === "string" ? prompt : undefined,
    });
    return Response.json(result);
  } catch (err) {
    return voiceStudioErrorResponse(err);
  }
}
