import { after } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { indexDocuments, markForReindex } from "@/lib/knowledge-index";

// Rebuilds a document's embeddings (e.g. after a failure or model change).
export async function POST(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id, docId } = await params;

  if (!(await markForReindex(userId, id, docId)))
    return Response.json({ error: "Document not found" }, { status: 404 });

  after(() => indexDocuments([docId]));
  return Response.json({ indexStatus: "pending" }, { status: 202 });
}
