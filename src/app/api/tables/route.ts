import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { slugify } from "@/lib/slug";

const createSchema = z.object({
  label: z.string().trim().min(1, "Name the table.").max(40),
  code: z.string().trim().optional(),
});

async function uniqueTableCode(restaurantId: string, base: string) {
  const root = slugify(base) || "table";
  let candidate = root;
  let attempt = 2;
  while (
    await db.query.restaurantTables.findFirst({
      where: and(
        eq(restaurantTables.restaurantId, restaurantId),
        eq(restaurantTables.code, candidate),
      ),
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
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the table as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the table name.");
  }

  try {
    const code = await uniqueTableCode(
      restaurant.id,
      parsed.data.code || parsed.data.label,
    );
    const [created] = await db
      .insert(restaurantTables)
      .values({
        restaurantId: restaurant.id,
        label: parsed.data.label,
        code,
      })
      .returning();
    return Response.json({ table: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create table", error);
    return apiError("We could not add the table. Please try again.", 500);
  }
}
