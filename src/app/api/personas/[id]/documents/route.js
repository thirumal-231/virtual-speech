import { after } from "next/server";
import { auth } from "@clerk/nextjs/server";
import {
  addDocument,
  countDocuments,
  listDocuments,
  personaExists,
} from "@/lib/personas";
import {
  KNOWLEDGE_TYPES,
  MAX_DOCUMENTS,
  MAX_DOCUMENT_BYTES,
  fileExtension,
} from "@/lib/knowledge";
import { documentsNeedingIndex, indexDocuments } from "@/lib/knowledge-index";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
const notFound = () =>
  Response.json({ error: "Persona not found" }, { status: 404 });
const badRequest = (error) => Response.json({ error }, { status: 400 });

export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  if (!(await personaExists(userId, id))) return notFound();

  // Resume indexing that a server restart interrupted, and re-embed documents
  // indexed with a different model. Runs after the response is sent.
  const stale = await documentsNeedingIndex(id);
  if (stale.length) after(() => indexDocuments(stale));

  return Response.json({ documents: await listDocuments(userId, id) });
}

// One file per request, as multipart field "file".
export async function POST(request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  if (!(await personaExists(userId, id))) return notFound();

  let form;
  try {
    form = await request.formData();
  } catch {
    return badRequest("Expected multipart form data.");
  }

  const file = form.get("file");
  if (!file || typeof file === "string" || file.size === 0)
    return badRequest("A non-empty file is required.");

  const filename = file.name.slice(0, 255);
  const mime = KNOWLEDGE_TYPES[fileExtension(filename)];
  if (!mime)
    return badRequest(
      "Supported files are PDF, DOC, DOCX, Markdown, CSV, JSON and LOG.",
    );
  if (file.size > MAX_DOCUMENT_BYTES)
    return badRequest(
      `Files must be ${MAX_DOCUMENT_BYTES / 1024 / 1024} MB or smaller.`,
    );
  if ((await countDocuments(id)) >= MAX_DOCUMENTS)
    return badRequest(`A persona can have at most ${MAX_DOCUMENTS} documents.`);

  const document = await addDocument(userId, id, {
    filename,
    mime,
    data: Buffer.from(await file.arrayBuffer()),
  });
  // Embed with the local Ollama model once the upload has been answered.
  after(() => indexDocuments([document.id]));
  return Response.json({ document }, { status: 201 });
}
