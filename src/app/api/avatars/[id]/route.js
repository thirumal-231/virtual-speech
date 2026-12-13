import { auth } from "@clerk/nextjs/server";
import {
  deleteAvatar,
  getAvatar,
  renameAvatar,
  validateName,
} from "@/lib/avatars";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
const notFound = () =>
  Response.json({ error: "Avatar not found" }, { status: 404 });

export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  const avatar = await getAvatar(userId, id);
  return avatar ? Response.json({ avatar }) : notFound();
}

export async function PATCH(request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const { name, error } = validateName(body.name);
  if (error) return Response.json({ error }, { status: 400 });

  const avatar = await renameAvatar(userId, id, name);
  return avatar ? Response.json({ avatar }) : notFound();
}

export async function DELETE(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  return (await deleteAvatar(userId, id))
    ? new Response(null, { status: 204 })
    : notFound();
}
