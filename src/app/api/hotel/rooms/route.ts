import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelRooms } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { generateRoomToken, ROOM_STATUSES } from "@/lib/hotel";

const createSchema = z.object({
  label: z.string().trim().min(1, "Name the room.").max(40),
  floor: z.string().trim().max(40).optional().nullable(),
  roomType: z.string().trim().max(60).optional().nullable(),
  status: z.enum(ROOM_STATUSES).optional(),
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
    return apiError("Send the room as JSON.");
  }
  const parsed = createSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the room details.");
  }

  try {
    const [created] = await db
      .insert(hotelRooms)
      .values({
        restaurantId: restaurant.id,
        label: parsed.data.label,
        floor: parsed.data.floor?.trim() || null,
        roomType: parsed.data.roomType?.trim() || null,
        status: parsed.data.status ?? "available",
        qrToken: generateRoomToken(),
      })
      .returning();
    return Response.json({ room: created }, { status: 201 });
  } catch (error) {
    const code =
      error && typeof error === "object"
        ? ((error as { code?: string; cause?: { code?: string } }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (code === "23505") {
      return apiError("A room with that number already exists.");
    }
    console.error("Failed to create room", error);
    return apiError("We could not add the room. Please try again.", 500);
  }
}
