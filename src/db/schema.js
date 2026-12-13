import {
  customType,
  index,
  integer,
  pgTable,
  text,
  timestamp,
} from "drizzle-orm/pg-core";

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
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [index("persona_documents_persona_id_idx").on(t.personaId)],
);
