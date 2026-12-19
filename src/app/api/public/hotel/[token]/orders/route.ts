import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  hotelFolioCharges,
  menuItems,
  orderItems,
  orderRequests,
  orders,
} from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { ensureOpenStay, getRoomByToken } from "@/lib/hotel-data";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";
import {
  buildKotSnapshot,
  enqueuePrintJob,
  getPrinterSettings,
  kotDedupeKey,
  type PaperWidth,
} from "@/lib/printing";
import { sendOrderPush } from "@/lib/push";
import { ROOM_ORDERING_DISABLED_MESSAGE } from "@/lib/hotel";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  items: z
    .array(
      z.object({
        menuItemId: z.string().min(1),
        quantity: z.number().int().min(1).max(20),
      }),
    )
    .min(1)
    .max(50),
  note: z.string().trim().max(300).optional().nullable(),
  idempotencyKey: z.string().trim().min(8).max(120).optional().nullable(),
});

class RoomOrderError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}


export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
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

  try {
    const found = await getRoomByToken(token);
    if (!found) return apiError("This QR code is no longer active.", 404);
    const { room, restaurant } = found;
    if (!room.qrEnabled) {
      return apiError(ROOM_ORDERING_DISABLED_MESSAGE, 403);
    }

    await syncExpiredSubscriptions();
    const subscription = await getSubscription(restaurant.id);
    if (!hasAccess(subscription)) {
      return apiError(
        "This hotel is not accepting orders right now. Please call the front desk.",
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

    const subtotal = priced.reduce(
      (sum, line) => sum + line.item.price * line.quantity,
      0,
    );
    const tax = Math.round((subtotal * restaurant.taxPercent) / 100);
    const total = subtotal + tax;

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
          return { orderId: existing?.orderId ?? null, duplicate: true as const };
        }
      }

      const stay = await ensureOpenStay(tx, {
        restaurantId: restaurant.id,
        roomId: room.id,
        roomLabel: room.label,
      });

      const [created] = await tx
        .insert(orders)
        .values({
          restaurantId: restaurant.id,
          roomId: room.id,
          stayId: stay.id,
          tableLabel: `Room ${room.label}`,
          orderType: "room-service",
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

      // Post the food charge to the room folio immediately. It stays unpaid
      // until the owner settles the folio at checkout.
      await tx.insert(hotelFolioCharges).values({
        restaurantId: restaurant.id,
        stayId: stay.id,
        roomId: room.id,
        roomLabel: room.label,
        orderId: created.id,
        kind: "food",
        description: `Food order — Room ${room.label}`,
        quantity: 1,
        amount: total,
      });

      if (printingEnabled) {
        const snapshot = buildKotSnapshot({
          restaurant: {
            name: restaurant.name,
            address: restaurant.address,
            phone: restaurant.phone,
          },
          order: {
            id: created.id,
            tableLabel: `Room ${room.label}`,
            orderType: "room-service",
            customerName: null,
            customerPhone: null,
            deliveryAddress: null,
            note: payload.note || null,
            createdAt: created.createdAt,
          },
          items: priced.map((line) => ({
            name: line.item.name,
            quantity: line.quantity,
            note: null,
          })),
          kotType: "new",
          paperWidth,
        });
        await enqueuePrintJob(tx, {
          restaurantId: restaurant.id,
          orderId: created.id,
          kotType: "new",
          kind: "kot",
          dedupeKey: kotDedupeKey(created.id, "new", idempotencyKey ?? crypto.randomUUID()),
          snapshot,
        });
      }

      if (idempotencyKey) {
        await tx
          .update(orderRequests)
          .set({ orderId: created.id })
          .where(eq(orderRequests.key, idempotencyKey));
      }

      return { orderId: created.id, duplicate: false as const };
    });

    if (result.duplicate && !result.orderId) {
      return apiError(
        "We are still saving your order. Please wait a moment and refresh.",
        409,
      );
    }

    if (!result.duplicate && result.orderId) {
      void sendOrderPush(restaurant.id, {
        title: "New room order",
        body: `Room ${room.label} — open Tabled to view it.`,
        path: "/dashboard/orders",
      });
    }

    return Response.json({
      orderId: result.orderId,
      duplicate: result.duplicate,
      total,
    });
  } catch (error) {
    if (error instanceof RoomOrderError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to place room order", error);
    return apiError("Something went wrong while placing your order. Please try again.", 500);
  }
}
