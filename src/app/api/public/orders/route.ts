import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  diningSessions,
  menuItems,
  orderItems,
  orderRequests,
  orders,
  restaurantTables,
  restaurants,
} from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";
import { ORDER_TYPES } from "@/lib/order-type";
import {
  buildKotSnapshot,
  enqueuePrintJob,
  getPrinterSettings,
  kotDedupeKey,
  type PaperWidth,
} from "@/lib/printing";
import { sendOrderPush } from "@/lib/push";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  slug: z.string().min(1),
  orderType: z.enum(ORDER_TYPES).default("dine-in"),
  tableCode: z.string().min(1).optional().nullable(),
  customerName: z.string().trim().max(60).optional().nullable(),
  customerPhone: z.string().trim().max(30).optional().nullable(),
  deliveryAddress: z.string().trim().max(300).optional().nullable(),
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
  const orderType = payload.orderType;

  if (orderType === "room-service") {
    return apiError("Room service orders must be placed from your room QR code.", 400);
  }

  try {
    const restaurant = await db.query.restaurants.findFirst({
      where: and(
        eq(restaurants.slug, payload.slug),
        eq(restaurants.isActive, true),
      ),
    });
    if (!restaurant) return apiError("This restaurant is not taking orders.", 404);

    if (orderType === "takeaway" && !restaurant.acceptTakeaway) {
      return apiError("This restaurant is not taking takeaway orders.", 400);
    }
    if (orderType === "delivery" && !restaurant.acceptDelivery) {
      return apiError("This restaurant is not taking delivery orders.", 400);
    }
    if (orderType === "delivery" && !payload.deliveryAddress) {
      return apiError("Add a delivery address so we know where to send it.");
    }
    if (orderType === "delivery" && !payload.customerPhone) {
      return apiError("Add a phone number so we can reach you about delivery.");
    }
    if (orderType === "dine-in" && !payload.tableCode) {
      return apiError("Scan the QR code on your table to place a dine-in order.");
    }

    await syncExpiredSubscriptions();
    const subscription = await getSubscription(restaurant.id);
    if (!hasAccess(subscription)) {
      return apiError(
        "This restaurant is not accepting orders right now. Please ask a member of staff.",
        402,
      );
    }

    let table: { id: string; label: string } | null = null;
    if (orderType === "dine-in") {
      const found = await db.query.restaurantTables.findFirst({
        where: and(
          eq(restaurantTables.restaurantId, restaurant.id),
          eq(restaurantTables.code, payload.tableCode!),
        ),
      });
      if (!found) {
        return apiError(
          "We could not match this table. Scan the QR code on your table again.",
          404,
        );
      }
      table = { id: found.id, label: found.label };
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

    const printer = await getPrinterSettings(restaurant.id);
    const printingEnabled = Boolean(printer?.enabled);
    const paperWidth: PaperWidth = printer?.paperWidth === "58" ? "58" : "80";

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
          return {
            orderId: existing?.orderId ?? null,
            duplicate: true as const,
            kotType: null,
            tableLabel: null,
          };
        }
      }

      let sessionId: string | null = null;
      let tableId: string | null = null;
      let tableLabel: string;

      if (orderType === "dine-in" && table) {
        const [session] = await tx
          .select()
          .from(diningSessions)
          .where(
            and(
              eq(diningSessions.restaurantId, restaurant.id),
              eq(diningSessions.tableId, table.id),
              eq(diningSessions.status, "open"),
            ),
          )
          .for("update")
          .limit(1);

        if (!session) {
          throw new OrderError(
            "Ordering is closed for this table. Please ask a member of staff to turn it on.",
            409,
          );
        }
        sessionId = session.id;
        tableId = table.id;
        tableLabel = table.label;
      } else {
        tableLabel = orderType === "takeaway" ? "Takeaway" : "Delivery";
      }

      const [existingOrder] = sessionId
        ? await tx
            .select({ id: orders.id, status: orders.status })
            .from(orders)
            .where(eq(orders.sessionId, sessionId))
            .for("update")
            .limit(1)
        : [];

      if (
        existingOrder &&
        (existingOrder.status === "completed" || existingOrder.status === "cancelled")
      ) {
        throw new OrderError(
          "This bill has already been closed. Ask a member of staff for help.",
          409,
        );
      }

      let orderId: string;
      let orderCreatedAt: Date;
      let kotItems: { name: string; quantity: number; note: string | null }[];
      let kotType: "new" | "additional";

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

        const [refreshed] = await tx
          .update(orders)
          .set({ subtotal, tax, total })
          .where(eq(orders.id, existingOrder.id))
          .returning({ createdAt: orders.createdAt });

        orderId = existingOrder.id;
        orderCreatedAt = refreshed?.createdAt ?? new Date();
        kotType = "additional";
        // Supplementary KOT: only the dishes just added, not the whole bill.
        kotItems = priced.map((line) => ({
          name: line.item.name,
          quantity: line.quantity,
          note: null,
        }));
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
            sessionId,
            tableId,
            tableLabel,
            orderType,
            customerName: payload.customerName || null,
            customerPhone: payload.customerPhone || null,
            deliveryAddress:
              orderType === "delivery" ? payload.deliveryAddress || null : null,
            note: payload.note || null,
            status: "pending",
            subtotal,
            tax,
            total,
          })
          .returning({ id: orders.id, createdAt: orders.createdAt });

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
        orderCreatedAt = created.createdAt;
        kotType = "new";
        kotItems = priced.map((line) => ({
          name: line.item.name,
          quantity: line.quantity,
          note: null,
        }));
      }

      if (printingEnabled) {
        const snapshot = buildKotSnapshot({
          restaurant: {
            name: restaurant.name,
            address: restaurant.address,
            phone: restaurant.phone,
          },
          order: {
            id: orderId,
            tableLabel,
            orderType,
            customerName: payload.customerName || null,
            customerPhone: payload.customerPhone || null,
            deliveryAddress:
              orderType === "delivery" ? payload.deliveryAddress || null : null,
            note: payload.note || null,
            createdAt: orderCreatedAt,
          },
          items: kotItems,
          kotType,
          paperWidth,
        });
        await enqueuePrintJob(tx, {
          restaurantId: restaurant.id,
          orderId,
          kotType,
          kind: "kot",
          dedupeKey: kotDedupeKey(orderId, kotType, idempotencyKey ?? crypto.randomUUID()),
          snapshot,
        });
      }

      if (idempotencyKey) {
        await tx
          .update(orderRequests)
          .set({ orderId })
          .where(eq(orderRequests.key, idempotencyKey));
      }

      return { orderId, duplicate: false as const, kotType, tableLabel };
    });

    if (result.duplicate && !result.orderId) {
      return apiError(
        "We are still saving your order. Please wait a moment and refresh.",
        409,
      );
    }

    // Best-effort push notification. Never block or fail the order on this.
    if (!result.duplicate && result.orderId) {
      const label = result.tableLabel ?? "New order";
      const title =
        result.kotType === "additional" ? "Items added" : "New order";
      void sendOrderPush(restaurant.id, {
        title,
        body: `${label} — open Tabled to view it.`,
        path: "/dashboard/orders",
      });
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
