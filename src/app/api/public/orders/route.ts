import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  diningSessions,
  menuItems,
  orderItems,
  orderRequests,
  orders,
  restaurants,
} from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  slug: z.string().min(1),
  sessionCode: z.string().trim().min(1).optional().nullable(),
  orderId: z.string().min(1).optional().nullable(),
  customerName: z.string().trim().max(60).optional().nullable(),
  note: z.string().trim().max(300).optional().nullable(),
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(50),
  idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
});

class OrderError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send your order as JSON.");
  }

  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Your order is missing some details. Please try again.");
  }
  const payload = parsed.data;

  if (!payload.sessionCode && !payload.orderId) {
    return apiError(
      "Enter the ordering code from your table to place an order.",
      400,
    );
  }

  try {
    const restaurant = await db.query.restaurants.findFirst({
      where: and(
        eq(restaurants.slug, payload.slug),
        eq(restaurants.isActive, true),
      ),
    });
    if (!restaurant) return apiError("This restaurant is not taking orders.", 404);

    await syncExpiredSubscriptions();
    const subscription = await getSubscription(restaurant.id);
    if (!hasAccess(subscription)) {
      return apiError(
        "This restaurant is not accepting orders right now. Please ask a member of staff.",
        402,
      );
    }

    const quantities = new Map<string, number>();
    for (const line of payload.items) {
      quantities.set(
        line.menuItemId,
        (quantities.get(line.menuItemId) ?? 0) + line.quantity,
      );
    }
    const ids = [...quantities.keys()];

    const availableItems = await db
      .select()
      .from(menuItems)
      .where(
        and(eq(menuItems.restaurantId, restaurant.id), inArray(menuItems.id, ids)),
      );

    if (availableItems.length !== ids.length) {
      return apiError("One of the dishes is no longer on the menu. Refresh and try again.");
    }
    if (availableItems.some((item) => !item.isAvailable)) {
      return apiError("One of the dishes just sold out. Refresh your menu and try again.");
    }

    const priced = availableItems.map((item) => ({
      item,
      quantity: Math.min(quantities.get(item.id) ?? 1, 20),
    }));

    const idempotencyKey = payload.idempotencyKey || null;

    const result = await db.transaction(async (tx) => {
      if (idempotencyKey) {
        const claimed = await tx
          .insert(orderRequests)
          .values({ key: idempotencyKey })
          .onConflictDoNothing()
          .returning({ key: orderRequests.key });

        if (claimed.length === 0) {
          const [existing] = await tx
            .select({ orderId: orderRequests.orderId })
            .from(orderRequests)
            .where(eq(orderRequests.key, idempotencyKey))
            .limit(1);
          return { orderId: existing?.orderId ?? null, duplicate: true as const };
        }
      }

      // Resolve the bill, holding a row lock so concurrent taps serialise.
      let session: typeof diningSessions.$inferSelect | null = null;
      if (payload.sessionCode) {
        const [found] = await tx
          .select()
          .from(diningSessions)
          .where(
            and(
              eq(diningSessions.restaurantId, restaurant.id),
              eq(
                diningSessions.code,
                payload.sessionCode.trim().toUpperCase(),
              ),
              eq(diningSessions.status, "open"),
            ),
          )
          .for("update")
          .limit(1);
        if (!found) {
          throw new OrderError(
            "That ordering code is not valid or has already been closed. Ask a member of staff.",
            404,
          );
        }
        session = found;
      }

      let existingOrder:
        | { id: string; status: string }
        | null = null;

      if (session) {
        const [order] = await tx
          .select({ id: orders.id, status: orders.status })
          .from(orders)
          .where(eq(orders.sessionId, session.id))
          .for("update")
          .limit(1);
        existingOrder = order ?? null;
      } else if (payload.orderId) {
        const [order] = await tx
          .select({ id: orders.id, status: orders.status })
          .from(orders)
          .where(
            and(
              eq(orders.id, payload.orderId),
              eq(orders.restaurantId, restaurant.id),
            ),
          )
          .for("update")
          .limit(1);
        if (!order) throw new OrderError("We could not find that order.", 404);
        existingOrder = order;
      }

      if (
        existingOrder &&
        (existingOrder.status === "completed" || existingOrder.status === "cancelled")
      ) {
        throw new OrderError(
          "This bill has already been closed. Ask a member of staff for a new code.",
          409,
        );
      }

      let orderId: string;

      if (existingOrder) {
        const currentItems = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existingOrder.id));

        const byMenuItem = new Map<string, (typeof currentItems)[number]>();
        for (const row of currentItems) {
          if (row.menuItemId) byMenuItem.set(row.menuItemId, row);
        }

        for (const line of priced) {
          const existingLine = byMenuItem.get(line.item.id);
          if (existingLine) {
            await tx
              .update(orderItems)
              .set({ quantity: existingLine.quantity + line.quantity })
              .where(eq(orderItems.id, existingLine.id));
          } else {
            await tx.insert(orderItems).values({
              orderId: existingOrder.id,
              menuItemId: line.item.id,
              name: line.item.name,
              price: line.item.price,
              quantity: line.quantity,
            });
          }
        }

        const allItems = await tx
          .select()
          .from(orderItems)
          .where(eq(orderItems.orderId, existingOrder.id));
        const subtotal = allItems.reduce(
          (sum, row) => sum + row.price * row.quantity,
          0,
        );
        const tax = Math.round((subtotal * restaurant.taxPercent) / 100);
        const total = subtotal + tax;

        await tx
          .update(orders)
          .set({ subtotal, tax, total })
          .where(eq(orders.id, existingOrder.id));

        orderId = existingOrder.id;
      } else {
        // First order on this code — create the single bill for the session.
        if (!session) {
          throw new OrderError(
            "That ordering code is not valid. Ask a member of staff.",
            404,
          );
        }

        const subtotal = priced.reduce(
          (sum, line) => sum + line.item.price * line.quantity,
          0,
        );
        const tax = Math.round((subtotal * restaurant.taxPercent) / 100);
        const total = subtotal + tax;

        const [created] = await tx
          .insert(orders)
          .values({
            restaurantId: restaurant.id,
            sessionId: session.id,
            tableId: session.tableId,
            tableLabel: session.tableLabel,
            customerName: session.customerName || payload.customerName || null,
            note: payload.note || null,
            status: "pending",
            subtotal,
            tax,
            total,
          })
          .returning({ id: orders.id });

        await tx.insert(orderItems).values(
          priced.map((line) => ({
            orderId: created.id,
            menuItemId: line.item.id,
            name: line.item.name,
            price: line.item.price,
            quantity: line.quantity,
          })),
        );

        orderId = created.id;
      }

      if (idempotencyKey) {
        await tx
          .update(orderRequests)
          .set({ orderId })
          .where(eq(orderRequests.key, idempotencyKey));
      }

      return { orderId, duplicate: false as const };
    });

    if (result.duplicate && !result.orderId) {
      return apiError(
        "We are still saving your order. Please wait a moment and refresh.",
        409,
      );
    }

    return Response.json({ orderId: result.orderId, duplicate: result.duplicate });
  } catch (error) {
    if (error instanceof OrderError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to place order", error);
    return apiError("Something went wrong while placing your order. Please try again.", 500);
  }
}
