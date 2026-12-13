import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { avatars, personaDocuments, personas } from "@/db/schema";
import { getVoice } from "@/lib/voices";

export const MAX_PERSONA_NAME_LENGTH = 60;
export const MAX_SYSTEM_PROMPT_LENGTH = 20_000;

const ID_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

export function newId(prefix) {
  const bytes = randomBytes(12);
  let id = "";
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
  return `${prefix}_${id}`;
}

const docCount = db
  .select({ personaId: personaDocuments.personaId, n: count().as("n") })
  .from(personaDocuments)
  .groupBy(personaDocuments.personaId)
  .as("doc_count");

const personaColumns = {
  id: personas.id,
  name: personas.name,
  systemPrompt: personas.systemPrompt,
  avatarId: personas.avatarId,
  voiceId: personas.voiceId,
  createdAt: personas.createdAt,
  updatedAt: personas.updatedAt,
  avatarName: avatars.name,
  avatarUpdatedAt: avatars.updatedAt,
  documentCount: sql`coalesce(${docCount.n}, 0)`.mapWith(Number),
};

function selectPersonas() {
  return db
    .select(personaColumns)
    .from(personas)
    .leftJoin(avatars, eq(avatars.id, personas.avatarId))
    .leftJoin(docCount, eq(docCount.personaId, personas.id));
}

function toPersonaDto(row) {
  return {
    id: row.id,
    name: row.name,
    systemPrompt: row.systemPrompt,
    avatarId: row.avatarId,
    voiceId: row.voiceId,
    avatar: row.avatarId
      ? {
          id: row.avatarId,
          name: row.avatarName,
          imageUrl: `/api/avatars/${row.avatarId}/image?v=${new Date(row.avatarUpdatedAt).getTime()}`,
        }
      : null,
    voice: getVoice(row.voiceId),
    documentCount: row.documentCount,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

/**
 * Validates a create/update body. Only keys present in `body` are returned,
 * so PATCH can send a subset. Returns { values } or { error }.
 */
export async function validatePersonaInput(userId, body, { partial }) {
  const values = {};

  if (!partial || "name" in body) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return { error: "Persona name is required." };
    if (name.length > MAX_PERSONA_NAME_LENGTH)
      return { error: `Persona name must be ${MAX_PERSONA_NAME_LENGTH} characters or fewer.` };
    values.name = name;
  }

  if ("systemPrompt" in body) {
    if (typeof body.systemPrompt !== "string")
      return { error: "System prompt must be text." };
    if (body.systemPrompt.length > MAX_SYSTEM_PROMPT_LENGTH)
      return { error: `System prompt must be ${MAX_SYSTEM_PROMPT_LENGTH.toLocaleString()} characters or fewer.` };
    values.systemPrompt = body.systemPrompt;
  }

  if ("avatarId" in body) {
    if (body.avatarId === null) values.avatarId = null;
    else {
      const [owned] = await db
        .select({ id: avatars.id })
        .from(avatars)
        .where(and(eq(avatars.id, String(body.avatarId)), eq(avatars.userId, userId)));
      if (!owned) return { error: "Avatar not found." };
      values.avatarId = owned.id;
    }
  }

  if ("voiceId" in body) {
    if (body.voiceId === null) values.voiceId = null;
    else if (!getVoice(body.voiceId)) return { error: "Voice not found." };
    else values.voiceId = body.voiceId;
  }

  return { values };
}

/** Keep avatars.persona_id pointing at the latest persona that uses each avatar. */
async function syncAvatarPersona(tx, avatarIds) {
  const ids = [...new Set(avatarIds.filter(Boolean))];
  if (ids.length === 0) return;
  await tx
    .update(avatars)
    .set({
      personaId: sql`(select ${personas.id} from ${personas} where ${personas.avatarId} = ${avatars.id} order by ${personas.updatedAt} desc limit 1)`,
    })
    .where(inArray(avatars.id, ids));
}

export async function listPersonas(userId) {
  const rows = await selectPersonas()
    .where(eq(personas.userId, userId))
    .orderBy(desc(personas.updatedAt));
  return rows.map(toPersonaDto);
}

export async function getPersona(userId, id) {
  const [row] = await selectPersonas().where(
    and(eq(personas.id, id), eq(personas.userId, userId)),
  );
  return row ? toPersonaDto(row) : null;
}

export async function createPersona(userId, values) {
  const id = newId("ps");
  await db.transaction(async (tx) => {
    await tx.insert(personas).values({ id, userId, ...values });
    await syncAvatarPersona(tx, [values.avatarId]);
  });
  return getPersona(userId, id);
}

export async function updatePersona(userId, id, values) {
  const found = await db.transaction(async (tx) => {
    const [before] = await tx
      .select({ avatarId: personas.avatarId })
      .from(personas)
      .where(and(eq(personas.id, id), eq(personas.userId, userId)));
    if (!before) return false;
    await tx
      .update(personas)
      .set({ ...values, updatedAt: new Date() })
      .where(eq(personas.id, id));
    await syncAvatarPersona(tx, [before.avatarId, values.avatarId]);
    return true;
  });
  return found ? getPersona(userId, id) : null;
}

export async function deletePersona(userId, id) {
  return db.transaction(async (tx) => {
    const rows = await tx
      .delete(personas)
      .where(and(eq(personas.id, id), eq(personas.userId, userId)))
      .returning({ avatarId: personas.avatarId });
    if (rows.length === 0) return false;
    await syncAvatarPersona(tx, [rows[0].avatarId]);
    return true;
  });
}

// ---- Knowledge documents ----

const documentColumns = {
  id: personaDocuments.id,
  filename: personaDocuments.filename,
  mime: personaDocuments.mime,
  size: personaDocuments.size,
  createdAt: personaDocuments.createdAt,
};

const ownedDoc = (userId, personaId, docId) =>
  and(
    eq(personaDocuments.id, docId),
    eq(personaDocuments.personaId, personaId),
    eq(personaDocuments.userId, userId),
  );

export async function personaExists(userId, id) {
  const [row] = await db
    .select({ id: personas.id })
    .from(personas)
    .where(and(eq(personas.id, id), eq(personas.userId, userId)));
  return !!row;
}

export async function listDocuments(userId, personaId) {
  return db
    .select(documentColumns)
    .from(personaDocuments)
    .where(
      and(
        eq(personaDocuments.personaId, personaId),
        eq(personaDocuments.userId, userId),
      ),
    )
    .orderBy(desc(personaDocuments.createdAt));
}

export async function countDocuments(personaId) {
  const [{ n }] = await db
    .select({ n: count() })
    .from(personaDocuments)
    .where(eq(personaDocuments.personaId, personaId));
  return n;
}

export async function addDocument(userId, personaId, { filename, mime, data }) {
  const [row] = await db
    .insert(personaDocuments)
    .values({
      id: newId("doc"),
      personaId,
      userId,
      filename,
      mime,
      size: data.length,
      data,
    })
    .returning(documentColumns);
  return row;
}

export async function getDocumentFile(userId, personaId, docId) {
  const [row] = await db
    .select({
      filename: personaDocuments.filename,
      mime: personaDocuments.mime,
      data: personaDocuments.data,
    })
    .from(personaDocuments)
    .where(ownedDoc(userId, personaId, docId));
  return row ?? null;
}

export async function deleteDocument(userId, personaId, docId) {
  const rows = await db
    .delete(personaDocuments)
    .where(ownedDoc(userId, personaId, docId))
    .returning({ id: personaDocuments.id });
  return rows.length > 0;
}
