import "server-only";
import { randomBytes } from "node:crypto";
import { and, count, desc, eq, inArray, sql } from "drizzle-orm";
import { db } from "@/db";
import { avatars, personaDocuments, personas } from "@/db/schema";
import { VoiceStudioOfflineError, listVoices } from "@/lib/voicestudio";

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

/**
 * VoiceStudio voices keyed by id, or null if VoiceStudio isn't running, so
 * personas still load without it (their voice then shows as unknown).
 */
async function voicesById() {
  try {
    return new Map((await listVoices()).map((v) => [v.id, v]));
  } catch (err) {
    if (err instanceof VoiceStudioOfflineError) return null;
    throw err;
  }
}

// voice: the VoiceStudio voice, or { id, name: null, status } when it can't be
// shown: "offline" (VoiceStudio not running) or "missing" (deleted there).
function resolveVoice(voiceId, voices) {
  if (!voiceId) return null;
  if (!voices) return { id: voiceId, name: null, status: "offline" };
  return voices.get(voiceId) ?? { id: voiceId, name: null, status: "missing" };
}

function toPersonaDto(row, voices) {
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
    voice: resolveVoice(row.voiceId, voices),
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
    else {
      const voiceId = String(body.voiceId);
      const voices = await voicesById();
      if (!voices)
        return { error: "VoiceStudio isn't running, so the voice can't be checked. Open VoiceStudio and try again." };
      if (!voices.has(voiceId)) return { error: "Voice not found in VoiceStudio." };
      values.voiceId = voiceId;
    }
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
  const [rows, voices] = await Promise.all([
    selectPersonas()
      .where(eq(personas.userId, userId))
      .orderBy(desc(personas.updatedAt)),
    voicesById(),
  ]);
  return rows.map((row) => toPersonaDto(row, voices));
}

export async function getPersona(userId, id) {
  const [[row], voices] = await Promise.all([
    selectPersonas().where(and(eq(personas.id, id), eq(personas.userId, userId))),
    voicesById(),
  ]);
  return row ? toPersonaDto(row, voices) : null;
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
  indexStatus: personaDocuments.indexStatus,
  indexError: personaDocuments.indexError,
  chunkCount: personaDocuments.chunkCount,
  indexedAt: personaDocuments.indexedAt,
  createdAt: personaDocuments.createdAt,
};

const ownedDoc = (userId, personaId, docId) =>
  and(
    eq(personaDocuments.id, docId),
    eq(personaDocuments.personaId, personaId),
    eq(personaDocuments.userId, userId),
  );

/** Just what chat needs, without the VoiceStudio lookup getPersona does. */
export async function getPersonaForChat(userId, id) {
  const [row] = await db
    .select({ id: personas.id, name: personas.name, systemPrompt: personas.systemPrompt })
    .from(personas)
    .where(and(eq(personas.id, id), eq(personas.userId, userId)));
  return row ?? null;
}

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
