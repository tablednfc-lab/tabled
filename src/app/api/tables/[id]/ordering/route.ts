import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  closeOpenSessionsForTable,
  findOrderForSession,
  openSessionForTable,
} from "@/lib/dining";

const toggleSchema = z.object({ open: z.boolean() });

export async function POST(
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
    return apiError("Send whether ordering should be on or off.");
  }
  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Send whether ordering should be on or off.");
  }

  try {
    const table = await db.query.restaurantTables.findFirst({
      where: and(
        eq(restaurantTables.id, id),
        eq(restaurantTables.restaurantId, restaurant.id),
      ),
    });
    if (!table) return apiError("Table not found.", 404);

    if (parsed.data.open) {
      const session = await openSessionForTable({
        restaurantId: restaurant.id,
        tableId: table.id,
        tableLabel: table.label,
      });
      const order = await findOrderForSession(session.id);
      return Response.json({
        orderingOpen: true,
        session: { id: session.id, tableLabel: session.tableLabel },
        orderId: order?.id ?? null,
      });
    }

    await closeOpenSessionsForTable(restaurant.id, table.id);
    return Response.json({ orderingOpen: false });
  } catch (error) {
    console.error("Failed to toggle table ordering", error);
    return apiError("We could not update ordering for this table. Please try again.", 500);
  }
}
