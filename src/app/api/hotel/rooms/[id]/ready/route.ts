import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelRooms, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";

const readySchema = z.object({
  confirm: z.literal(true, {
    message: "Confirm the room has been cleaned before releasing it.",
  }),
});

/**
 * Release a room after housekeeping. Only a room currently marked `cleaning`
 * can move to `available`, and the caller must explicitly confirm the cleaning
 * is complete. The QR token is never touched, so the printed code keeps
 * working for the next guest.
 */
export async function POST(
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
    return apiError("Confirm the room has been cleaned.");
  }
  const parsed = readySchema.safeParse(body);
  if (!parsed.success) {
    return apiError(
      parsed.error.issues[0]?.message ??
        "Confirm the room has been cleaned before releasing it.",
    );
  }

  try {
    const room = await db.transaction(async (tx) => {
      const [current] = await tx
        .select()
        .from(hotelRooms)
        .where(
          and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
        )
        .for("update")
        .limit(1);
      if (!current) throw new Error("NOT_FOUND");
      if (current.status !== "cleaning") throw new Error("NOT_CLEANING");

      const openStay = await tx.query.hotelStays.findFirst({
        where: and(
          eq(hotelStays.roomId, current.id),
          eq(hotelStays.restaurantId, restaurant.id),
          eq(hotelStays.status, "open"),
        ),
        columns: { id: true },
      });
      if (openStay) throw new Error("STILL_OCCUPIED");

      const [updated] = await tx
        .update(hotelRooms)
        .set({ status: "available" })
        .where(
          and(
            eq(hotelRooms.id, current.id),
            eq(hotelRooms.restaurantId, restaurant.id),
          ),
        )
        .returning();
      return updated;
    });

    return Response.json({ room });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return apiError("Room not found.", 404);
      if (error.message === "NOT_CLEANING") {
        return apiError(
          "This room is not waiting for cleaning. Only a cleaning room can be released.",
          409,
        );
      }
      if (error.message === "STILL_OCCUPIED") {
        return apiError(
          "This room still has a guest checked in. Check the guest out first.",
          409,
        );
      }
    }
    console.error("Failed to mark room available", error);
    return apiError("We could not update the room. Please try again.", 500);
  }
}
