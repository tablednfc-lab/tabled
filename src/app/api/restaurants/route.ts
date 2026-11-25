import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  menuCategories,
  restaurantTables,
  restaurants,
  subscriptions,
} from "@/lib/db/schema";
import { apiError, requireApiUser } from "@/lib/api";
import { slugify } from "@/lib/slug";

const createSchema = z.object({
  name: z.string().trim().min(2, "Restaurant name is too short.").max(80),
  slug: z.string().trim().optional(),
  tagline: z.string().trim().max(120).optional().nullable(),
  description: z.string().trim().max(600).optional().nullable(),
  address: z.string().trim().max(200).optional().nullable(),
  phone: z.string().trim().max(30).optional().nullable(),
  currency: z.string().trim().length(3).optional(),
  taxPercent: z.number().int().min(0).max(30).optional(),
});

async function uniqueSlug(base: string) {
  const root = slugify(base) || "restaurant";
  let candidate = root;
  let attempt = 2;
  while (
    await db.query.restaurants.findFirst({
      where: eq(restaurants.slug, candidate),
    })
  ) {
    candidate = `${root}-${attempt}`;
    attempt += 1;
  }
  return candidate;
}

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send your restaurant details as JSON.");
  }

  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the restaurant details.");
  }

  try {
    const existing = await db.query.restaurants.findFirst({
      where: eq(restaurants.ownerId, user.id),
    });
    if (existing) {
      return apiError("You already have a restaurant set up.", 409);
    }

    const requested = parsed.data.slug ? slugify(parsed.data.slug) : "";
    if (parsed.data.slug && requested.length < 2) {
      return apiError("Use at least 2 letters or numbers for the link.");
    }
    const slug = requested
      ? await uniqueSlug(requested)
      : await uniqueSlug(parsed.data.name);

    const restaurant = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(restaurants)
        .values({
          ownerId: user.id,
          name: parsed.data.name,
          slug,
          tagline: parsed.data.tagline || null,
          description: parsed.data.description || null,
          address: parsed.data.address || null,
          phone: parsed.data.phone || null,
          currency: parsed.data.currency?.toUpperCase() ?? "INR",
          taxPercent: parsed.data.taxPercent ?? 0,
        })
        .returning();

      await tx.insert(menuCategories).values(
        ["Starters", "Mains", "Drinks"].map((name, index) => ({
          restaurantId: created.id,
          name,
          sortOrder: index,
        })),
      );

      await tx.insert(restaurantTables).values(
        [1, 2, 3, 4].map((number) => ({
          restaurantId: created.id,
          label: `Table ${number}`,
          code: `t${number}`,
        })),
      );

      await tx.insert(subscriptions).values({
        restaurantId: created.id,
        status: "trialing",
        trialEndsAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000),
        currency: created.currency,
      });

      return created;
    });

    return Response.json({ restaurant }, { status: 201 });
  } catch (error) {
    console.error("Failed to create restaurant", error);
    return apiError("We could not create your restaurant. Please try again.", 500);
  }
}
