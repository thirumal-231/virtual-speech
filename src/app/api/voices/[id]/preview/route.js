import { auth } from "@clerk/nextjs/server";
import { voicePreview, voiceStudioErrorResponse } from "@/lib/voicestudio";

// GET /api/voices/:id/preview — the voice's reference recording.
export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  try {
    const upstream = await voicePreview(id);
    return new Response(upstream.body, {
      headers: {
        "Content-Type": upstream.headers.get("content-type") ?? "audio/wav",
        "Cache-Control": "private, max-age=300",
      },
    });
  } catch (err) {
    return voiceStudioErrorResponse(err);
  }
}
