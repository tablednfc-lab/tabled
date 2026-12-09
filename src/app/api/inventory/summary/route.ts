import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { getInventorySummary } from "@/lib/inventory";

export async function GET() {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  try {
    const summary = await getInventorySummary(restaurant.id);
    return Response.json({ summary, currency: restaurant.currency });
  } catch (error) {
    console.error("Failed to build inventory summary", error);
    return apiError("We could not load the inventory summary.", 500);
  }
}
