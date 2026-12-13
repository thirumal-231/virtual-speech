import { auth } from "@clerk/nextjs/server";
import { deleteDocument, getDocumentFile } from "@/lib/personas";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
const notFound = () =>
  Response.json({ error: "Document not found" }, { status: 404 });

// Downloads the original file.
export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id, docId } = await params;

  const doc = await getDocumentFile(userId, id, docId);
  if (!doc) return notFound();

  return new Response(new Uint8Array(doc.data), {
    headers: {
      "Content-Type": doc.mime,
      "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(doc.filename)}`,
      "Cache-Control": "private, no-store",
    },
  });
}

export async function DELETE(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id, docId } = await params;

  return (await deleteDocument(userId, id, docId))
    ? new Response(null, { status: 204 })
    : notFound();
}
