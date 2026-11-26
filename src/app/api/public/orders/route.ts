import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  menuItems,
  orderItems,
  orders,
  restaurantTables,
  restaurants,
} from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  slug: z.string().min(1),
  tableCode: z.string().min(1),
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
});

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

    const table = await db.query.restaurantTables.findFirst({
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

    const orderId = await db.transaction(async (tx) => {
      const [created] = await tx
        .insert(orders)
        .values({
          restaurantId: restaurant.id,
          tableId: table.id,
          tableLabel: table.label,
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

      return created.id;
    });

    return Response.json({ orderId }, { status: 201 });
  } catch (error) {
    console.error("Failed to place order", error);
    return apiError("Something went wrong while placing your order. Please try again.", 500);
  }
}
