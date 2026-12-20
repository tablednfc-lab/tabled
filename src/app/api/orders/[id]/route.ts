import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { diningSessions, orders } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { isOrderStatus, ORDER_STATUSES } from "@/lib/order-status";
import { PAYMENT_METHODS } from "@/lib/payment";

const updateSchema = z.object({
  status: z.enum(ORDER_STATUSES),
  paymentMethod: z.enum(PAYMENT_METHODS).optional().nullable(),
});

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(user.id);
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
    return apiError("That order status is not valid.");
  }

  const { status, paymentMethod } = parsed.data;

  try {
    const [existing] = await db
      .select({ orderType: orders.orderType, paidAt: orders.paidAt })
      .from(orders)
      .where(and(eq(orders.id, id), eq(orders.restaurantId, restaurant.id)))
      .limit(1);
    if (!existing) return apiError("Order not found.", 404);

    // Room-service orders are billed on the room folio, so completing one only
    // means the food was delivered — payment is collected there, not here.
    const isRoomService = existing.orderType === "room-service";

    if (status === "completed" && !isRoomService && !paymentMethod) {
      return apiError("Choose how the guest paid before completing the bill.");
    }

    const [updated] = await db
      .update(orders)
      .set({
        status,
        ...(status === "completed" && !isRoomService
          ? {
              paymentMethod: paymentMethod ?? null,
              // Keep the original payment time when a bill is updated again;
              // reprints must show when payment was first recorded.
              paidAt: existing.paidAt ?? new Date(),
            }
          : {}),
      })
      .where(
        and(eq(orders.id, id), eq(orders.restaurantId, restaurant.id)),
      )
      .returning();
    if (!updated) return apiError("Order not found.", 404);

    // Closing the bill frees the table so the next customer starts fresh.
    if (
      updated.sessionId &&
      (updated.status === "completed" || updated.status === "cancelled")
    ) {
      await db
        .update(diningSessions)
        .set({ status: "closed", closedAt: new Date() })
        .where(eq(diningSessions.id, updated.sessionId));
    }

    return Response.json({
      order: {
        id: updated.id,
        status: isOrderStatus(updated.status) ? updated.status : "pending",
        tableLabel: updated.tableLabel,
        customerName: updated.customerName,
        note: updated.note,
        subtotal: updated.subtotal,
        tax: updated.tax,
        total: updated.total,
        paymentMethod: updated.paymentMethod,
        paidAt: updated.paidAt ? updated.paidAt.toISOString() : null,
        createdAt: updated.createdAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("Failed to update order", error);
    return apiError("We could not update the order. Please try again.", 500);
  }
}
