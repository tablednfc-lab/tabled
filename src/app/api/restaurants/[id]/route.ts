import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurants } from "@/lib/db/schema";
import { apiError, requireApiUser } from "@/lib/api";
import { slugify } from "@/lib/slug";
import { isThemeId } from "@/lib/themes";
import { BUSINESS_TYPES } from "@/lib/hotel";

const updateSchema = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  slug: z.string().trim().optional(),
  tagline: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(600).optional().nullable(),
  logoUrl: z.string().trim().max(500).optional().nullable(),
  logoPublicId: z.string().trim().max(300).optional().nullable(),
  coverUrl: z.string().trim().max(500).optional().nullable(),
  coverPublicId: z.string().trim().max(300).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  currency: z.string().trim().length(3).optional(),
  taxPercent: z.number().int().min(0).max(30).optional(),
  theme: z.string().trim().optional(),
  businessType: z.enum(BUSINESS_TYPES).optional(),
  isActive: z.boolean().optional(),
  acceptTakeaway: z.boolean().optional(),
  acceptDelivery: z.boolean().optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the changes as JSON.");
  }

  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the details.");
  }

  try {
    const current = await db.query.restaurants.findFirst({
      where: and(eq(restaurants.id, id), eq(restaurants.ownerId, user.id)),
    });
    if (!current) return apiError("Restaurant not found.", 404);

    const changes = { ...parsed.data };

    if (changes.slug !== undefined) {
      const slug = slugify(changes.slug);
      if (slug.length < 2) {
        return apiError("Use at least 2 letters or numbers for the link.");
      }
      const taken = await db.query.restaurants.findFirst({
        where: and(eq(restaurants.slug, slug), ne(restaurants.id, id)),
      });
      if (taken) {
        return apiError("That menu link is already used by another restaurant.");
      }
      changes.slug = slug;
    }

    if (changes.currency) changes.currency = changes.currency.toUpperCase();

    if (changes.theme !== undefined) {
      if (!isThemeId(changes.theme)) {
        return apiError("Pick a theme from the list.");
      }
    }

    const [updated] = await db
      .update(restaurants)
      .set(changes)
      .where(eq(restaurants.id, id))
      .returning();

    return Response.json({ restaurant: updated });
  } catch (error) {
    console.error("Failed to update restaurant", error);
    return apiError("We could not save the changes. Please try again.", 500);
  }
}
