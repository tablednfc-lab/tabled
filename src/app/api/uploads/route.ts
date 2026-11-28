import { db } from "@/lib/db";
import { apiError, getApiRestaurant, requireApiUser } from "@/lib/api";
import {
  deleteRestaurantImage,
  imageUploadsConfigured,
  uploadRestaurantImage,
  type UploadKind,
} from "@/lib/cloudinary";
import { eq, and } from "drizzle-orm";
import { menuItems, restaurants } from "@/lib/db/schema";

export const dynamic = "force-dynamic";

const KINDS: UploadKind[] = ["logo", "cover", "item"];

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  if (!imageUploadsConfigured()) {
    return apiError("Image uploads are not configured yet.", 503);
  }

  const restaurant = await getApiRestaurant(user.id);
  if (!restaurant) return apiError("Set up your restaurant first.", 400);

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return apiError("Send the photo as form data.");
  }

  const file = form.get("file");
  const kindValue = String(form.get("kind") ?? "item");
  if (!(file instanceof File)) {
    return apiError("Choose a photo to upload.");
  }
  if (!KINDS.includes(kindValue as UploadKind)) {
    return apiError("Unknown image type.");
  }
  const kind = kindValue as UploadKind;

  const result = await uploadRestaurantImage({
    file,
    restaurantId: restaurant.id,
    kind,
  });

  if (!result.ok) {
    return apiError(result.message, 400);
  }

  return Response.json({ url: result.url, publicId: result.publicId });
}

export async function DELETE(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const restaurant = await getApiRestaurant(user.id);
  if (!restaurant) return apiError("Set up your restaurant first.", 400);

  let body: { publicId?: string; kind?: string; itemId?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return apiError("Send the image reference as JSON.");
  }

  const publicId = body.publicId?.trim();
  if (!publicId || !publicId.startsWith(`tabled/${restaurant.id}/`)) {
    return apiError("That image does not belong to your restaurant.", 403);
  }

  if (body.kind === "logo" || body.kind === "cover") {
    const field = body.kind === "logo" ? "logoPublicId" : "coverPublicId";
    const urlField = body.kind === "logo" ? "logoUrl" : "coverUrl";
    await db
      .update(restaurants)
      .set({ [field]: null, [urlField]: null })
      .where(eq(restaurants.id, restaurant.id));
  } else if (body.kind === "item" && body.itemId) {
    await db
      .update(menuItems)
      .set({ imagePublicId: null, imageUrl: null })
      .where(
        and(
          eq(menuItems.id, body.itemId),
          eq(menuItems.restaurantId, restaurant.id),
        ),
      );
  }

  await deleteRestaurantImage(publicId);
  return Response.json({ ok: true });
}
