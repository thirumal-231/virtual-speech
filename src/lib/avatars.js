import "server-only";
import { randomBytes } from "node:crypto";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/db";
import { avatars } from "@/db/schema";

export const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
export const MAX_NAME_LENGTH = 60;

const ID_ALPHABET =
  "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz";

/** Random public id like "av_x8Kq2mZpL0aR". */
export function newAvatarId() {
  const bytes = randomBytes(12);
  let id = "";
  for (const b of bytes) id += ID_ALPHABET[b % ID_ALPHABET.length];
  return `av_${id}`;
}

// Every column except the image bytes.
const summaryColumns = {
  id: avatars.id,
  name: avatars.name,
  personaId: avatars.personaId,
  createdAt: avatars.createdAt,
  updatedAt: avatars.updatedAt,
};

/** Shape sent to the client. */
export function toAvatarDto(row) {
  return {
    id: row.id,
    name: row.name,
    personaId: row.personaId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    imageUrl: `/api/avatars/${row.id}/image?v=${new Date(row.updatedAt).getTime()}`,
  };
}

export function validateName(raw) {
  const name = typeof raw === "string" ? raw.trim() : "";
  if (!name) return { error: "Avatar name is required." };
  if (name.length > MAX_NAME_LENGTH)
    return { error: `Avatar name must be ${MAX_NAME_LENGTH} characters or fewer.` };
  return { name };
}

export async function listAvatars(userId) {
  const rows = await db
    .select(summaryColumns)
    .from(avatars)
    .where(eq(avatars.userId, userId))
    .orderBy(desc(avatars.createdAt));
  return rows.map(toAvatarDto);
}

export async function getAvatar(userId, id) {
  const [row] = await db
    .select(summaryColumns)
    .from(avatars)
    .where(and(eq(avatars.id, id), eq(avatars.userId, userId)));
  return row ? toAvatarDto(row) : null;
}

export async function getAvatarImage(userId, id) {
  const [row] = await db
    .select({ data: avatars.imageData, mime: avatars.imageMime })
    .from(avatars)
    .where(and(eq(avatars.id, id), eq(avatars.userId, userId)));
  return row ?? null;
}

export async function createAvatar(userId, { name, imageData, imageMime }) {
  const [row] = await db
    .insert(avatars)
    .values({ id: newAvatarId(), userId, name, imageData, imageMime })
    .returning(summaryColumns);
  return toAvatarDto(row);
}

export async function renameAvatar(userId, id, name) {
  const [row] = await db
    .update(avatars)
    .set({ name, updatedAt: new Date() })
    .where(and(eq(avatars.id, id), eq(avatars.userId, userId)))
    .returning(summaryColumns);
  return row ? toAvatarDto(row) : null;
}

export async function deleteAvatar(userId, id) {
  const rows = await db
    .delete(avatars)
    .where(and(eq(avatars.id, id), eq(avatars.userId, userId)))
    .returning({ id: avatars.id });
  return rows.length > 0;
}
