import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  menuItems,
  orderItems,
  orderRequests,
  orders,
  restaurantTables,
  restaurants,
} from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  slug: z.string().min(1),
  tableCode: z.string().min(1).optional().nullable(),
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
  orderId: z.string().min(1).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
});

// A customer may only add items while the kitchen has not started preparing.
const ADDABLE_STATUSES = ["pending"] as const;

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
  const addingToOrder = Boolean(payload.orderId);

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

    // A table is only required when starting a brand new order.
    let table: typeof restaurantTables.$inferSelect | undefined;
    if (!addingToOrder) {
      if (!payload.tableCode) {
        return apiError(
          "Scan the QR code on your table to place an order.",
          400,
        );
      }
      table = await db.query.restaurantTables.findFirst({
        where: and(
          eq(restaurantTables.restaurantId, restaurant.id),
          eq(restaurantTables.code, payload.tableCode),
        ),
      });
      if (!table) {
        return apiError(
          "We could not match this table. Scan the QR code on your table again.",
          404,
        );
      }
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
      // Claim the request key first so a repeated click cannot apply twice.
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
          return {
            orderId: existing?.orderId ?? null,
            duplicate: true as const,
          };
        }
      }

      let orderId: string;

      if (payload.orderId) {
        // Lock the row so concurrent additions serialise instead of clobbering.
        const [existingOrder] = await tx
          .select()
          .from(orders)
          .where(
            and(
              eq(orders.id, payload.orderId),
              eq(orders.restaurantId, restaurant.id),
            ),
          )
          .for("update")
          .limit(1);

        if (!existingOrder) {
          throw new OrderError("We could not find that order.", 404);
        }
        if (!ADDABLE_STATUSES.includes(existingOrder.status as "pending")) {
          throw new OrderError(
            "This order can no longer be changed because the kitchen has already started preparing it.",
            409,
          );
        }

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
            tableId: table!.id,
            tableLabel: table!.label,
            customerName: payload.customerName || null,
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

    return Response.json(
      { orderId: result.orderId, duplicate: result.duplicate },
      { status: addingToOrder ? 200 : 201 },
    );
  } catch (error) {
    if (error instanceof OrderError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to place order", error);
    return apiError("Something went wrong while placing your order. Please try again.", 500);
  }
}

class OrderError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}
