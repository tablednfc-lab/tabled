import { and, eq, ne } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { summarizeFolio } from "@/lib/hotel-folio";
import { serializeStay } from "@/lib/hotel-stay-serialize";
import {
  additionalNightsForExtension,
  MAX_STAY_NIGHTS,
  roomRentLabel,
  roomRentTotal,
} from "@/lib/hotel-stay";

const extendSchema = z.object({
  expectedCheckOutAt: z.string().min(1, "Choose the new checkout time."),
});

/**
 * Extend an open stay. The same stay row is updated (never replaced), the extra
 * nights are priced at the stay's agreed rate and appended to the folio as a
 * separate room-rent line, and the room QR token is left untouched.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ stayId: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { stayId } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the new checkout time as JSON.");
  }
  const parsed = extendSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the new checkout time.");
  }

  const newCheckOut = new Date(parsed.data.expectedCheckOutAt);
  if (!Number.isFinite(newCheckOut.getTime())) {
    return apiError("Choose a valid checkout time.");
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [stay] = await tx
        .select()
        .from(hotelStays)
        .where(
          and(
            eq(hotelStays.id, stayId),
            eq(hotelStays.restaurantId, restaurant.id),
          ),
        )
        .for("update")
        .limit(1);
      if (!stay) throw new Error("NOT_FOUND");
      if (stay.status === "closed") throw new Error("CLOSED");
      if (!stay.expectedCheckOutAt) throw new Error("NO_CHECKOUT");
      if (newCheckOut.getTime() <= stay.expectedCheckOutAt.getTime()) {
        throw new Error("NOT_LATER");
      }

      const additionalNights = additionalNightsForExtension(
        stay.expectedCheckOutAt,
        newCheckOut,
      );
      if (additionalNights < 1) throw new Error("NOT_LATER");
      if (stay.nights + additionalNights > MAX_STAY_NIGHTS) {
        throw new Error("TOO_LONG");
      }
      if (stay.ratePerNight <= 0) throw new Error("NO_RATE");

      // Defensive overlap guard: another open stay on the room (or any future
      // arrival captured on a stay) must never share the extended window.
      if (stay.roomId) {
        const [conflict] = await tx
          .select({ id: hotelStays.id })
          .from(hotelStays)
          .where(
            and(
              eq(hotelStays.roomId, stay.roomId),
              eq(hotelStays.restaurantId, restaurant.id),
              ne(hotelStays.id, stay.id),
              eq(hotelStays.status, "open"),
            ),
          )
          .limit(1);
        if (conflict) throw new Error("CONFLICT");
      }

      const [updated] = await tx
        .update(hotelStays)
        .set({
          expectedCheckOutAt: newCheckOut,
          nights: stay.nights + additionalNights,
        })
        .where(eq(hotelStays.id, stay.id))
        .returning();

      const [charge] = await tx
        .insert(hotelFolioCharges)
        .values({
          restaurantId: restaurant.id,
          stayId: stay.id,
          roomId: stay.roomId,
          roomLabel: stay.roomLabel,
          kind: "room",
          description: roomRentLabel(
            additionalNights,
            stay.ratePerNight,
            "(extension)",
          ),
          quantity: additionalNights,
          amount: roomRentTotal(stay.ratePerNight, additionalNights),
          isPaid: false,
        })
        .returning();

      const charges = await tx
        .select()
        .from(hotelFolioCharges)
        .where(eq(hotelFolioCharges.stayId, stay.id));

      return {
        stay: updated,
        additionalNights,
        additionalRent: charge.amount,
        summary: summarizeFolio(charges),
      };
    });

    return Response.json({
      stay: serializeStay(result.stay),
      additionalNights: result.additionalNights,
      additionalRent: result.additionalRent,
      summary: result.summary,
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return apiError("Room bill not found.", 404);
      if (error.message === "CLOSED") {
        return apiError("This stay is already checked out.", 409);
      }
      if (error.message === "NO_CHECKOUT") {
        return apiError(
          "This stay has no expected checkout. Check the guest in again.",
          409,
        );
      }
      if (error.message === "NOT_LATER") {
        return apiError("The new checkout must be later than the current one.");
      }
      if (error.message === "TOO_LONG") {
        return apiError(`A stay cannot exceed ${MAX_STAY_NIGHTS} nights.`);
      }
      if (error.message === "NO_RATE") {
        return apiError("Set a nightly rate for this stay before extending it.");
      }
      if (error.message === "CONFLICT") {
        return apiError("This extension overlaps another booking for the room.", 409);
      }
    }
    console.error("Failed to extend stay", error);
    return apiError("We could not extend the stay. Please try again.", 500);
  }
}
