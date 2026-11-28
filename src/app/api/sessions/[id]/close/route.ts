import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { diningSessions } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";

export async function POST(
  _request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  try {
    const [closed] = await db
      .update(diningSessions)
      .set({ status: "closed", closedAt: new Date() })
      .where(eq(diningSessions.id, id))
      .returning({ id: diningSessions.id, restaurantId: diningSessions.restaurantId });
    if (!closed || closed.restaurantId !== restaurant.id) {
      return apiError("Ordering code not found.", 404);
    }
    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to close ordering code", error);
    return apiError("We could not close that code. Please try again.", 500);
  }
}
