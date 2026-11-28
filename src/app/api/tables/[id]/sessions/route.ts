import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { restaurantTables } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { createDiningSession } from "@/lib/dining";

const createSchema = z.object({
  customerName: z.string().trim().max(60).optional().nullable(),
});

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

  let body: unknown = {};
  try {
    body = await request.json();
  } catch {
    body = {};
  }
  const parsed = createSchema.safeParse(body ?? {});
  if (!parsed.success) {
    return apiError("Check the customer name.");
  }

  try {
    const table = await db.query.restaurantTables.findFirst({
      where: and(
        eq(restaurantTables.id, id),
        eq(restaurantTables.restaurantId, restaurant.id),
      ),
    });
    if (!table) return apiError("Table not found.", 404);

    const session = await createDiningSession({
      restaurantId: restaurant.id,
      tableId: table.id,
      tableLabel: table.label,
      customerName: parsed.data.customerName || null,
    });

    return Response.json(
      {
        session: {
          id: session.id,
          code: session.code,
          tableLabel: session.tableLabel,
          status: session.status,
          createdAt: session.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create ordering code", error);
    return apiError("We could not create an ordering code. Please try again.", 500);
  }
}
