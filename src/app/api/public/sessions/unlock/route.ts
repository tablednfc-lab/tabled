import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurants } from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { findOpenSessionByCode, findOrderForSession } from "@/lib/dining";
import { isOrderStatus } from "@/lib/order-status";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  slug: z.string().min(1),
  code: z.string().trim().min(3).max(20),
});

export async function POST(request: Request) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send your code as JSON.");
  }

  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Enter the ordering code from your table.");
  }

  try {
    const restaurant = await db.query.restaurants.findFirst({
      where: and(
        eq(restaurants.slug, parsed.data.slug),
        eq(restaurants.isActive, true),
      ),
    });
    if (!restaurant) return apiError("This restaurant is not taking orders.", 404);

    const session = await findOpenSessionByCode(restaurant.id, parsed.data.code);
    if (!session) {
      return apiError(
        "That code is not valid or has already been closed. Ask a member of staff.",
        404,
      );
    }

    const order = await findOrderForSession(session.id);

    return Response.json({
      session: {
        id: session.id,
        code: session.code,
        tableLabel: session.tableLabel,
        status: session.status,
      },
      order: order
        ? {
            id: order.id,
            status: isOrderStatus(order.status) ? order.status : "pending",
            tableLabel: order.tableLabel,
            customerName: order.customerName,
            note: order.note,
            subtotal: order.subtotal,
            tax: order.tax,
            total: order.total,
            items: order.items.map((item) => ({
              id: item.id,
              name: item.name,
              price: item.price,
              quantity: item.quantity,
            })),
          }
        : null,
    });
  } catch (error) {
    console.error("Failed to unlock ordering code", error);
    return apiError("We could not check that code. Please try again.", 500);
  }
}
