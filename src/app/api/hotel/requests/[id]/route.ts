import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  hotelFolioCharges,
  hotelRequests,
  hotelRooms,
} from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  canTransitionRequest,
  isRequestStatus,
  REQUEST_STATUSES,
} from "@/lib/hotel";
import { folioLineAmount } from "@/lib/hotel-folio";

const updateSchema = z.object({
  status: z.enum(REQUEST_STATUSES),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the new status as JSON.");
  }
  const parsed = updateSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("That request status is not valid.");
  }
  const nextStatus = parsed.data.status;

  try {
    const result = await db.transaction(async (tx) => {
      const [existing] = await tx
        .select()
        .from(hotelRequests)
        .where(
          and(
            eq(hotelRequests.id, id),
            eq(hotelRequests.restaurantId, restaurant.id),
          ),
        )
        .for("update")
        .limit(1);
      if (!existing) throw new Error("NOT_FOUND");

      if (!canTransitionRequest(existing.status, nextStatus)) {
        throw new Error("INVALID_TRANSITION");
      }

      const [updated] = await tx
        .update(hotelRequests)
        .set({ status: nextStatus })
        .where(eq(hotelRequests.id, id))
        .returning();

      // A paid service becomes payable only when it is actually completed.
      // Free services never post a charge. Idempotent per request id.
      if (nextStatus === "completed" && existing.isPaid && existing.stayId) {
        const already = await tx
          .select({ id: hotelFolioCharges.id })
          .from(hotelFolioCharges)
          .where(eq(hotelFolioCharges.requestId, existing.id))
          .limit(1);
        if (already.length === 0) {
          await tx.insert(hotelFolioCharges).values({
            restaurantId: restaurant.id,
            stayId: existing.stayId,
            roomId: existing.roomId,
            roomLabel: existing.roomLabel,
            requestId: existing.id,
            kind: "service",
            description: existing.serviceName,
            quantity: existing.quantity,
            amount: folioLineAmount(existing.amount, existing.quantity),
          });
        }
      }

      // Completing a request means the room is clean/ready again only if it
      // was flagged cleaning; leave occupied/maintenance untouched.
      if (nextStatus === "completed" && existing.roomId) {
        await tx
          .update(hotelRooms)
          .set({ status: "occupied" })
          .where(
            and(
              eq(hotelRooms.id, existing.roomId),
              eq(hotelRooms.restaurantId, restaurant.id),
              eq(hotelRooms.status, "cleaning"),
            ),
          );
      }

      return updated;
    });

    return Response.json({
      request: {
        id: result.id,
        status: isRequestStatus(result.status) ? result.status : "pending",
        roomLabel: result.roomLabel,
        serviceName: result.serviceName,
        quantity: result.quantity,
        note: result.note,
        isPaid: result.isPaid,
        amount: result.amount,
        createdAt: result.createdAt.toISOString(),
        updatedAt: result.updatedAt.toISOString(),
      },
    });
  } catch (error) {
    if (error instanceof Error) {
      if (error.message === "NOT_FOUND") return apiError("Request not found.", 404);
      if (error.message === "INVALID_TRANSITION") {
        return apiError("That status change is not allowed.", 409);
      }
    }
    console.error("Failed to update hotel request", error);
    return apiError("We could not update the request. Please try again.", 500);
  }
}
