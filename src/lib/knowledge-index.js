import "server-only";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { knowledgeChunks, personaDocuments } from "@/db/schema";
import { EMBED_MODEL, embedDocuments, embedQuery } from "@/lib/ollama";
import {
  UnsupportedDocumentError,
  chunkDocument,
  extractDocumentText,
} from "@/lib/knowledge-text";

// Embedding index for persona knowledge documents: extract text, chunk it,
// embed each chunk with the local Ollama model and store vectors in pgvector.

export const MAX_SEARCH_RESULTS = 20;
export const MAX_QUERY_CHARS = 2000;

// Documents being indexed by this server process, so a document is never
// indexed twice at once (and so stale "processing" rows left behind by a
// restart can be told apart from live ones).
const globalForIndex = globalThis;
const inFlight = (globalForIndex.__knowledgeIndexing ??= new Set());

function setStatus(docId, values) {
  return db.update(personaDocuments).set(values).where(eq(personaDocuments.id, docId));
}

/**
 * Indexes one document. Never throws: failures are recorded on the document
 * (index_status = failed | unsupported, index_error = message).
 */
export async function indexDocument(docId) {
  if (inFlight.has(docId)) return;
  inFlight.add(docId);
  try {
    const [doc] = await db
      .select({
        personaId: personaDocuments.personaId,
        filename: personaDocuments.filename,
        mime: personaDocuments.mime,
        data: personaDocuments.data,
        status: personaDocuments.indexStatus,
        model: personaDocuments.embeddingModel,
      })
      .from(personaDocuments)
      .where(eq(personaDocuments.id, docId));
    if (!doc) return;
    // Already indexed with this model (e.g. scheduled twice); use
    // markForReindex to force a rebuild.
    if (doc.status === "ready" && doc.model === EMBED_MODEL) return;

    await setStatus(docId, { indexStatus: "processing", indexError: null });

    const chunks = chunkDocument(await extractDocumentText(doc));
    if (chunks.length === 0)
      throw new UnsupportedDocumentError("No text could be found in this file.");

    // The filename gives each chunk a little context for retrieval.
    const vectors = await embedDocuments(chunks.map((c) => `${doc.filename}\n\n${c}`));

    await db.transaction(async (tx) => {
      // The document may have been deleted while embedding.
      const [still] = await tx
        .select({ id: personaDocuments.id })
        .from(personaDocuments)
        .where(eq(personaDocuments.id, docId))
        .for("update");
      if (!still) return;

      await tx.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, docId));
      for (let i = 0; i < chunks.length; i += 200) {
        await tx.insert(knowledgeChunks).values(
          chunks.slice(i, i + 200).map((content, j) => ({
            documentId: docId,
            personaId: doc.personaId,
            chunkIndex: i + j,
            content,
            embedding: vectors[i + j],
          })),
        );
      }
      await tx
        .update(personaDocuments)
        .set({
          indexStatus: "ready",
          indexError: null,
          chunkCount: chunks.length,
          embeddingModel: EMBED_MODEL,
          indexedAt: new Date(),
        })
        .where(eq(personaDocuments.id, docId));
    });
  } catch (err) {
    const unsupported = err instanceof UnsupportedDocumentError;
    if (!unsupported) console.error(`Indexing document ${docId} failed:`, err);
    await setStatus(docId, {
      indexStatus: unsupported ? "unsupported" : "failed",
      indexError: String(err?.message || err).slice(0, 500),
      chunkCount: 0,
    }).catch(() => {});
    if (!unsupported)
      await db.delete(knowledgeChunks).where(eq(knowledgeChunks.documentId, docId)).catch(() => {});
  } finally {
    inFlight.delete(docId);
  }
}

/** Indexes documents one after another (keeps Ollama load predictable). */
export async function indexDocuments(docIds) {
  for (const id of docIds) await indexDocument(id);
}

/** Marks a document for re-indexing. Returns false if it isn't the user's. */
export async function markForReindex(userId, personaId, docId) {
  const rows = await db
    .update(personaDocuments)
    .set({ indexStatus: "pending", indexError: null })
    .where(
      and(
        eq(personaDocuments.id, docId),
        eq(personaDocuments.personaId, personaId),
        eq(personaDocuments.userId, userId),
      ),
    )
    .returning({ id: personaDocuments.id });
  return rows.length > 0;
}

/**
 * Ids of a persona's documents that need indexing but aren't being indexed by
 * this process: new uploads, rows left "processing" by a server restart, and
 * documents embedded with a different model than the current one.
 */
export async function documentsNeedingIndex(personaId) {
  const rows = await db
    .select({
      id: personaDocuments.id,
      status: personaDocuments.indexStatus,
      model: personaDocuments.embeddingModel,
    })
    .from(personaDocuments)
    .where(eq(personaDocuments.personaId, personaId));
  return rows
    .filter(
      (r) =>
        !inFlight.has(r.id) &&
        (r.status === "pending" ||
          r.status === "processing" ||
          (r.status === "ready" && r.model !== EMBED_MODEL)),
    )
    .map((r) => r.id);
}

/**
 * Semantic search over a persona's indexed knowledge. Returns the closest
 * chunks with a cosine similarity score (1 = identical).
 */
export async function searchKnowledge(personaId, query, { limit = 5, documentIds } = {}) {
  const vector = await embedQuery(query);
  const literal = `[${vector.join(",")}]`;
  const distance = sql`${knowledgeChunks.embedding} <=> ${literal}::vector`;

  const where = [eq(knowledgeChunks.personaId, personaId)];
  if (documentIds?.length) where.push(inArray(knowledgeChunks.documentId, documentIds));

  return db.transaction(async (tx) => {
    // Keep scanning the HNSW index until `limit` rows pass the persona filter.
    await tx.execute(sql`set local hnsw.iterative_scan = relaxed_order`);
    const rows = await tx
      .select({
        id: knowledgeChunks.id,
        documentId: knowledgeChunks.documentId,
        filename: personaDocuments.filename,
        chunkIndex: knowledgeChunks.chunkIndex,
        content: knowledgeChunks.content,
        distance: distance.mapWith(Number),
      })
      .from(knowledgeChunks)
      .innerJoin(personaDocuments, eq(personaDocuments.id, knowledgeChunks.documentId))
      .where(and(...where))
      .orderBy(distance)
      .limit(limit);
    return rows
      .sort((a, b) => a.distance - b.distance)
      .map(({ distance, ...row }) => ({ ...row, score: 1 - distance }));
  });
}
