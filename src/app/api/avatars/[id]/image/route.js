import { auth } from "@clerk/nextjs/server";
import { getAvatarImage } from "@/lib/avatars";

export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return new Response("Unauthorized", { status: 401 });
  const { id } = await params;

  const image = await getAvatarImage(userId, id);
  if (!image) return new Response("Not found", { status: 404 });

  return new Response(new Uint8Array(image.data), {
    headers: {
      "Content-Type": image.mime,
      // URLs carry a ?v= version, so the browser can keep them.
      "Cache-Control": "private, max-age=31536000, immutable",
    },
  });
}
