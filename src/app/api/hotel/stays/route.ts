import { and, desc, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelFolioCharges, hotelRooms, hotelStays } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { FOLIO_PAYMENT_METHODS, roomStatusLabel } from "@/lib/hotel";
import { summarizeFolio } from "@/lib/hotel-folio";
import { serializeStay } from "@/lib/hotel-stay-serialize";
import {
  isRoomFreeForWindow,
  MAX_STAY_NIGHTS,
  nightsBetween,
  roomRentLabel,
  roomRentTotal,
  splitAdvance,
} from "@/lib/hotel-stay";

export const dynamic = "force-dynamic";

const checkInSchema = z.object({
  roomId: z.string().min(1, "Choose a room."),
  guestName: z.string().trim().min(1, "Enter the guest's name.").max(120),
  guestPhone: z.string().trim().min(3, "Enter the guest's mobile number.").max(24),
  guestEmail: z.string().trim().email("Enter a valid email.").max(160).optional(),
  guestAddress: z.string().trim().min(1, "Enter the guest's address.").max(300),
  idProofType: z.string().trim().min(1, "Choose an ID proof type.").max(40),
  idProofNumber: z.string().trim().min(1, "Enter the ID proof number.").max(60),
  checkInAt: z.string().optional(),
  expectedCheckOutAt: z.string().min(1, "Choose an expected checkout time."),
  adults: z.number().int().min(1, "At least one adult is required.").max(30),
  children: z.number().int().min(0).max(30),
  ratePerNight: z.number().int().min(0).max(100_000_000),
  advanceAmount: z.number().int().min(0).max(100_000_000).optional(),
  advancePaymentMethod: z.enum(FOLIO_PAYMENT_METHODS).optional(),
  notes: z.string().trim().max(500).optional(),
});

function optionalText(value: string | undefined) {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const filter = new URL(request.url).searchParams.get("filter") ?? "open";

  try {
    const stays = await db.query.hotelStays.findMany({
      where:
        filter === "all"
          ? eq(hotelStays.restaurantId, restaurant.id)
          : and(
              eq(hotelStays.restaurantId, restaurant.id),
              eq(hotelStays.status, "open"),
            ),
      orderBy: [desc(hotelStays.openedAt)],
      limit: 100,
      with: { charges: true },
    });

    return Response.json({
      stays: stays.map((stay) => ({
        ...serializeStay(stay),
        ...summarizeFolio(stay.charges),
      })),
    });
  } catch (error) {
    console.error("Failed to load stays", error);
    return apiError("We could not load room bills. Please try again.", 500);
  }
}

/**
 * Check a guest into an available room. Allotment, stay creation, room status
 * and the opening rent charge are written in one transaction. The room's QR
 * token is never regenerated — check-in only turns ordering on for the existing
 * printed code.
 */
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
    return apiError("Send the check-in details as JSON.");
  }
  const parsed = checkInSchema.safeParse(body);
  if (!parsed.success) {
    return apiError(parsed.error.issues[0]?.message ?? "Check the guest details.");
  }
  const input = parsed.data;

  const now = new Date();
  const checkInAt = input.checkInAt ? new Date(input.checkInAt) : now;
  if (!Number.isFinite(checkInAt.getTime())) {
    return apiError("Choose a valid check-in time.");
  }
  if (checkInAt.getTime() > now.getTime() + 5 * 60 * 1000) {
    return apiError("Check-in time cannot be in the future.");
  }
  if (checkInAt.getTime() < now.getTime() - 30 * 24 * 60 * 60 * 1000) {
    return apiError("Check-in time is too far in the past.");
  }

  const expectedCheckOutAt = new Date(input.expectedCheckOutAt);
  if (!Number.isFinite(expectedCheckOutAt.getTime())) {
    return apiError("Choose a valid expected checkout time.");
  }
  if (expectedCheckOutAt.getTime() <= checkInAt.getTime()) {
    return apiError("Expected checkout must be after check-in.");
  }
  const nights = nightsBetween(checkInAt, expectedCheckOutAt);
  if (nights < 1 || nights > MAX_STAY_NIGHTS) {
    return apiError(`A stay must be between 1 and ${MAX_STAY_NIGHTS} nights.`);
  }

  const rentTotal = roomRentTotal(input.ratePerNight, nights);
  const advanceAmount = input.advanceAmount ?? 0;
  if (advanceAmount > rentTotal) {
    return apiError("Advance cannot be more than the total room rent.");
  }
  if (advanceAmount > 0 && !input.advancePaymentMethod) {
    return apiError("Choose how the advance was paid.");
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [room] = await tx
        .select()
        .from(hotelRooms)
        .where(
          and(
            eq(hotelRooms.id, input.roomId),
            eq(hotelRooms.restaurantId, restaurant.id),
          ),
        )
        .for("update")
        .limit(1);
      if (!room) throw new Error("ROOM_NOT_FOUND");
      if (!room.isActive) throw new Error("ROOM_INACTIVE");
      if (room.status !== "available") {
        throw new Error(room.status === "occupied" ? "ROOM_OCCUPIED" : "ROOM_BUSY");
      }

      const roomStays = await tx
        .select({
          checkInAt: hotelStays.checkInAt,
          expectedCheckOutAt: hotelStays.expectedCheckOutAt,
          closedAt: hotelStays.closedAt,
        })
        .from(hotelStays)
        .where(
          and(
            eq(hotelStays.roomId, room.id),
            eq(hotelStays.restaurantId, restaurant.id),
          ),
        )
        .limit(500);
      if (!isRoomFreeForWindow(roomStays, checkInAt, expectedCheckOutAt)) {
        throw new Error("ROOM_BOOKED");
      }

      const [stay] = await tx
        .insert(hotelStays)
        .values({
          restaurantId: restaurant.id,
          roomId: room.id,
          roomLabel: room.label,
          guestName: input.guestName,
          guestPhone: input.guestPhone,
          guestEmail: optionalText(input.guestEmail),
          guestAddress: optionalText(input.guestAddress),
          idProofType: optionalText(input.idProofType),
          idProofNumber: optionalText(input.idProofNumber),
          notes: optionalText(input.notes),
          status: "open",
          checkInAt,
          expectedCheckOutAt,
          nights,
          ratePerNight: input.ratePerNight,
          adults: input.adults,
          children: input.children,
          advanceAmount,
        })
        .returning();

      await tx
        .update(hotelRooms)
        .set({ status: "occupied", qrEnabled: true })
        .where(
          and(
            eq(hotelRooms.id, room.id),
            eq(hotelRooms.restaurantId, restaurant.id),
          ),
        );

      const { paid, due } = splitAdvance(rentTotal, advanceAmount);
      const charges = [];
      if (paid > 0) {
        charges.push({
          restaurantId: restaurant.id,
          stayId: stay.id,
          roomId: room.id,
          roomLabel: room.label,
          kind: "room",
          description: roomRentLabel(nights, input.ratePerNight, "(advance paid)"),
          quantity: 1,
          amount: paid,
          isPaid: true,
          paidAt: now,
          paymentMethod: input.advancePaymentMethod ?? null,
        });
      }
      if (due > 0) {
        charges.push({
          restaurantId: restaurant.id,
          stayId: stay.id,
          roomId: room.id,
          roomLabel: room.label,
          kind: "room",
          description: roomRentLabel(nights, input.ratePerNight),
          quantity: 1,
          amount: due,
          isPaid: false,
        });
      }
      const inserted = charges.length
        ? await tx.insert(hotelFolioCharges).values(charges).returning()
        : [];

      return { stay, charges: inserted };
    });

    return Response.json(
      {
        stay: serializeStay(result.stay),
        summary: summarizeFolio(result.charges),
      },
      { status: 201 },
    );
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "ROOM_NOT_FOUND") return apiError("Room not found.", 404);
      if (error.message === "ROOM_INACTIVE") {
        return apiError("This room is deactivated. Reactivate it first.", 409);
      }
      if (error.message === "ROOM_OCCUPIED") {
        return apiError("This room already has a guest checked in.", 409);
      }
      if (error.message === "ROOM_BOOKED") {
        return apiError(
          "This room is already booked for the selected dates. Pick another room.",
          409,
        );
      }
      if (error.message === "ROOM_BUSY") {
        const room = await db.query.hotelRooms.findFirst({
          where: and(
            eq(hotelRooms.id, input.roomId),
            eq(hotelRooms.restaurantId, restaurant.id),
          ),
        });
        return apiError(
          `This room is ${roomStatusLabel(room?.status ?? null).toLowerCase()} and cannot be checked in.`,
          409,
        );
      }
    }
    const code =
      error && typeof error === "object"
        ? ((error as { code?: string; cause?: { code?: string } }).code ??
          (error as { cause?: { code?: string } }).cause?.code)
        : undefined;
    if (code === "23505") {
      return apiError("This room already has a guest checked in.", 409);
    }
    console.error("Failed to check in guest", error);
    return apiError("We could not check the guest in. Please try again.", 500);
  }
}
