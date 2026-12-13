import { auth } from "@clerk/nextjs/server";
import { listVoices, voiceStudioErrorResponse } from "@/lib/voicestudio";

// GET /api/voices — the VoiceStudio voice library.
export async function GET() {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });

  try {
    return Response.json({ voices: await listVoices() });
  } catch (err) {
    return voiceStudioErrorResponse(err);
  }
}
