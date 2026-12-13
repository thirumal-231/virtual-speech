import { auth } from "@clerk/nextjs/server";
import {
  createPersona,
  listPersonas,
  validatePersonaInput,
} from "@/lib/personas";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });

export async function GET() {
  const { userId } = await auth();
  if (!userId) return unauthorized();

  return Response.json({ personas: await listPersonas(userId) });
}

export async function POST(request) {
  const { userId } = await auth();
  if (!userId) return unauthorized();

  const body = await request.json().catch(() => ({}));
  const { values, error } = await validatePersonaInput(userId, body, {
    partial: false,
  });
  if (error) return Response.json({ error }, { status: 400 });

  const persona = await createPersona(userId, values);
  return Response.json({ persona }, { status: 201 });
}
