import { auth } from "@clerk/nextjs/server";
import {
  ALLOWED_IMAGE_TYPES,
  MAX_IMAGE_BYTES,
  createAvatar,
  listAvatars,
  validateName,
} from "@/lib/avatars";

const unauthorized = () =>
  Response.json({ error: "Unauthorized" }, { status: 401 });
const badRequest = (error) => Response.json({ error }, { status: 400 });

export async function GET() {
  const { userId } = await auth();
  if (!userId) return unauthorized();

  return Response.json({ avatars: await listAvatars(userId) });
}

export async function POST(request) {
  const { userId } = await auth();
  if (!userId) return unauthorized();

  let form;
  try {
    form = await request.formData();
  } catch {
    return badRequest("Expected multipart form data.");
  }

  const { name, error } = validateName(form.get("name"));
  if (error) return badRequest(error);

  const image = form.get("image");
  if (!image || typeof image === "string" || image.size === 0)
    return badRequest("A photo is required.");
  if (!ALLOWED_IMAGE_TYPES.includes(image.type))
    return badRequest("Photo must be a JPEG, PNG or WebP image.");
  if (image.size > MAX_IMAGE_BYTES)
    return badRequest("Photo must be 5 MB or smaller.");

  const avatar = await createAvatar(userId, {
    name,
    imageData: Buffer.from(await image.arrayBuffer()),
    imageMime: image.type,
  });

  return Response.json({ avatar }, { status: 201 });
}
