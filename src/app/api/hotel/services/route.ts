import { z } from "zod";
import { db } from "@/lib/db";
import { hotelServices } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";

const createSchema = z.object({
  name: z.string().trim().min(1, "Name the service.").max(60),
  isPaid: z.boolean().optional(),
  price: z.number().int().min(0).max(100_000_000).optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the service as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the service details.");
  }

  const isPaid = parsed.data.isPaid ?? false;
  const price = isPaid ? parsed.data.price ?? 0 : 0;

  try {
    const [created] = await db
      .insert(hotelServices)
      .values({
        restaurantId: restaurant.id,
        name: parsed.data.name,
        isPaid,
        price,
        sortOrder: parsed.data.sortOrder ?? 0,
      })
      .returning();
    return Response.json({ service: created }, { status: 201 });
  } catch (error) {
    console.error("Failed to create hotel service", error);
    return apiError("We could not add the service. Please try again.", 500);
  }
}
