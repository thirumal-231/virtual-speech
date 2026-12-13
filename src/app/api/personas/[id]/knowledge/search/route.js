import { auth } from "@clerk/nextjs/server";
import { personaExists } from "@/lib/personas";
import {
  MAX_QUERY_CHARS,
  MAX_SEARCH_RESULTS,
  searchKnowledge,
} from "@/lib/knowledge-index";
import { OllamaError, OllamaOfflineError } from "@/lib/ollama";

const badRequest = (error) => Response.json({ error }, { status: 400 });

// Semantic search over a persona's knowledge documents.
// Body: { query: string, limit?: number, documentIds?: string[] }
export async function POST(request, { params }) {
  const { userId } = await auth();
  if (!userId) return Response.json({ error: "Unauthorized" }, { status: 401 });
  const { id } = await params;

  if (!(await personaExists(userId, id)))
    return Response.json({ error: "Persona not found" }, { status: 404 });

  const body = await request.json().catch(() => null);
  const query = typeof body?.query === "string" ? body.query.trim() : "";
  if (!query) return badRequest("A search query is required.");
  if (query.length > MAX_QUERY_CHARS)
    return badRequest(`Queries must be ${MAX_QUERY_CHARS} characters or fewer.`);

  const limit = Math.min(Math.max(Number(body.limit) || 5, 1), MAX_SEARCH_RESULTS);
  const documentIds = Array.isArray(body.documentIds)
    ? body.documentIds.filter((d) => typeof d === "string")
    : undefined;

  try {
    const results = await searchKnowledge(id, query, { limit, documentIds });
    return Response.json({ results });
  } catch (err) {
    if (err instanceof OllamaOfflineError)
      return Response.json({ error: err.message, code: err.code }, { status: 503 });
    if (err instanceof OllamaError)
      return Response.json({ error: err.message, code: err.code }, { status: 502 });
    throw err;
  }
}
