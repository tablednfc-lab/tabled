import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelServices } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  isPaid: z.boolean().optional(),
  price: z.number().int().min(0).max(100_000_000).optional(),
  isActive: z.boolean().optional(),
  sortOrder: z.number().int().min(0).max(9999).optional(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the changes as JSON.");
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the service details.");
  }
  if (Object.keys(parsed.data).length === 0) {
    return apiError("Nothing to update.");
  }

  const changes: {
    name?: string;
    isPaid?: boolean;
    price?: number;
    isActive?: boolean;
    sortOrder?: number;
  } = {};
  if (parsed.data.name !== undefined) changes.name = parsed.data.name;
  if (parsed.data.isPaid !== undefined) changes.isPaid = parsed.data.isPaid;
  if (parsed.data.price !== undefined) changes.price = parsed.data.price;
  if (parsed.data.isActive !== undefined) changes.isActive = parsed.data.isActive;
  if (parsed.data.sortOrder !== undefined) changes.sortOrder = parsed.data.sortOrder;

  // A free service must never carry a price.
  if (changes.isPaid === false) changes.price = 0;

  try {
    const [updated] = await db
      .update(hotelServices)
      .set(changes)
      .where(
        and(
          eq(hotelServices.id, id),
          eq(hotelServices.restaurantId, restaurant.id),
        ),
      )
      .returning();
    if (!updated) return apiError("Service not found.", 404);
    return Response.json({ service: updated });
  } catch (error) {
    console.error("Failed to update hotel service", error);
    return apiError("We could not save the service. Please try again.", 500);
  }
}

export async function DELETE(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  try {
    const [updated] = await db
      .update(hotelServices)
      .set({ isActive: false })
      .where(
        and(
          eq(hotelServices.id, id),
          eq(hotelServices.restaurantId, restaurant.id),
        ),
      )
      .returning({ id: hotelServices.id });
    if (!updated) return apiError("Service not found.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to deactivate hotel service", error);
    return apiError("We could not deactivate the service. Please try again.", 500);
  }
}
