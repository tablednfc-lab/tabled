import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelRooms } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { ROOM_STATUSES } from "@/lib/hotel";

const updateSchema = z.object({
  label: z.string().trim().min(1).max(40).optional(),
  floor: z.string().trim().max(40).optional().nullable(),
  roomType: z.string().trim().max(60).optional().nullable(),
  status: z.enum(ROOM_STATUSES).optional(),
  isActive: z.boolean().optional(),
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
    return apiError(parsed.error.issues[0]?.message ?? "Check the room details.");
  }
  if (Object.keys(parsed.data).length === 0) {
    return apiError("Nothing to update.");
  }

  if (parsed.data.status !== undefined) {
    const current = await db.query.hotelRooms.findFirst({
      where: and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
    });
    if (!current) return apiError("Room not found.", 404);
    if (parsed.data.status !== current.status) {
      if (parsed.data.status === "occupied") {
        return apiError(
          "Rooms become occupied when a guest checks in. Use Guest Check-in.",
          409,
        );
      }
      if (current.status === "occupied") {
        return apiError(
          "Check the guest out before changing this room's status.",
          409,
        );
      }
      if (current.status === "cleaning" && parsed.data.status === "available") {
        return apiError(
          "Use Mark as clean to confirm housekeeping before releasing this room.",
          409,
        );
      }
    }
  }

  try {
    if (parsed.data.label !== undefined) {
      const taken = await db.query.hotelRooms.findFirst({
        where: and(
          eq(hotelRooms.restaurantId, restaurant.id),
          eq(hotelRooms.label, parsed.data.label),
          ne(hotelRooms.id, id),
        ),
      });
      if (taken) return apiError("Another room already uses that number.");
    }

    const [updated] = await db
      .update(hotelRooms)
      .set({
        ...(parsed.data.label !== undefined ? { label: parsed.data.label } : {}),
        ...(parsed.data.floor !== undefined
          ? { floor: parsed.data.floor?.trim() || null }
          : {}),
        ...(parsed.data.roomType !== undefined
          ? { roomType: parsed.data.roomType?.trim() || null }
          : {}),
        ...(parsed.data.status !== undefined ? { status: parsed.data.status } : {}),
        ...(parsed.data.isActive !== undefined
          ? { isActive: parsed.data.isActive }
          : {}),
      })
      .where(
        and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
      )
      .returning();
    if (!updated) return apiError("Room not found.", 404);
    return Response.json({ room: updated });
  } catch (error) {
    console.error("Failed to update room", error);
    return apiError("We could not save the room. Please try again.", 500);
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
    // Deactivate rather than hard-delete so historical orders/requests/folio
    // rows keep a valid room reference.
    const [updated] = await db
      .update(hotelRooms)
      .set({ isActive: false })
      .where(
        and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
      )
      .returning({ id: hotelRooms.id });
    if (!updated) return apiError("Room not found.", 404);
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to deactivate room", error);
    return apiError("We could not deactivate the room. Please try again.", 500);
  }
}
