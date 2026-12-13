import { auth } from "@clerk/nextjs/server";
import {
  deletePersona,
  getPersona,
  updatePersona,
  validatePersonaInput,
} from "@/lib/personas";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
const notFound = () =>
  Response.json({ error: "Persona not found" }, { status: 404 });

export async function GET(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  const persona = await getPersona(userId, id);
  return persona ? Response.json({ persona }) : notFound();
}

export async function PATCH(request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  const body = await request.json().catch(() => ({}));
  const { values, error } = await validatePersonaInput(userId, body, {
    partial: true,
  });
  if (error) return Response.json({ error }, { status: 400 });

  const persona = await updatePersona(userId, id, values);
  return persona ? Response.json({ persona }) : notFound();
}

export async function DELETE(_request, { params }) {
  const { userId } = await auth();
  if (!userId) return unauthorized();
  const { id } = await params;

  return (await deletePersona(userId, id))
    ? new Response(null, { status: 204 })
    : notFound();
}
