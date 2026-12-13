import {
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  vector,
} from "drizzle-orm/pg-core";

// Must match the output size of OLLAMA_EMBED_MODEL (nomic-embed-text: 768).
// Changing models to one with a different size needs a migration.
export const EMBEDDING_DIMENSIONS = 768;

const bytea = customType({
  dataType() {
    return "bytea";
  },
});

export const avatars = pgTable(
  "avatars",
  {
    // Random public id, e.g. "av_x8Kq2mZpL0aR"
    id: text("id").primaryKey(),
    // Clerk user id of the owner
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    imageData: bytea("image_data").notNull(),
    imageMime: text("image_mime").notNull(),
    // Set once a persona has been created for this avatar
    personaId: text("persona_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("avatars_user_id_idx").on(t.userId, t.createdAt)],
);

export const personas = pgTable(
  "personas",
  {
    // Random public id, e.g. "ps_x8Kq2mZpL0aR"
    id: text("id").primaryKey(),
    userId: text("user_id").notNull(),
    name: text("name").notNull(),
    systemPrompt: text("system_prompt").notNull().default(""),
    avatarId: text("avatar_id").references(() => avatars.id, {
      onDelete: "set null",
    }),
    // VoiceStudio voice profile id (see src/lib/voicestudio.js)
    voiceId: text("voice_id"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("personas_user_id_idx").on(t.userId, t.updatedAt)],
);

// Knowledge-base documents uploaded for a persona.
export const personaDocuments = pgTable(
  "persona_documents",
  {
    id: text("id").primaryKey(),
    personaId: text("persona_id")
      .notNull()
      .references(() => personas.id, { onDelete: "cascade" }),
    userId: text("user_id").notNull(),
    filename: text("filename").notNull(),
    mime: text("mime").notNull(),
    size: integer("size").notNull(),
    data: bytea("data").notNull(),
    // Embedding index state: pending | processing | ready | failed | unsupported
    indexStatus: text("index_status").notNull().default("pending"),
    indexError: text("index_error"),
    chunkCount: integer("chunk_count").notNull().default(0),
    // Ollama model the chunks were embedded with
    embeddingModel: text("embedding_model"),
    indexedAt: timestamp("indexed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("persona_documents_persona_id_idx").on(t.personaId)],
);

// Text chunks of knowledge documents with their embeddings (pgvector).
export const knowledgeChunks = pgTable(
  "knowledge_chunks",
  {
    id: integer("id").primaryKey().generatedAlwaysAsIdentity(),
    documentId: text("document_id")
      .notNull()
      .references(() => personaDocuments.id, { onDelete: "cascade" }),
    // Denormalized so search can filter without a join
    personaId: text("persona_id")
      .notNull()
      .references(() => personas.id, { onDelete: "cascade" }),
    chunkIndex: integer("chunk_index").notNull(),
    content: text("content").notNull(),
    embedding: vector("embedding", { dimensions: EMBEDDING_DIMENSIONS }).notNull(),
  },
  (t) => [
    index("knowledge_chunks_persona_id_idx").on(t.personaId),
    index("knowledge_chunks_document_id_idx").on(t.documentId, t.chunkIndex),
    index("knowledge_chunks_embedding_idx").using(
      "hnsw",
      t.embedding.op("vector_cosine_ops"),
    ),
  ],
);
