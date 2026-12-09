import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import {
  computeValuation,
  getActiveItemDtos,
  listStockMovements,
} from "@/lib/inventory";
import {
  InventoryValidationError,
  parseIstDateParam,
} from "@/lib/inventory-units";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ type: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const { type } = await params;
  const search = new URL(request.url).searchParams;

  try {
    if (type === "current-stock") {
      const items = await getActiveItemDtos(restaurant.id);
      return Response.json({ items, currency: restaurant.currency });
    }
    if (type === "low-stock") {
      const items = (await getActiveItemDtos(restaurant.id)).filter(
        (item) => item.lowStock,
      );
      return Response.json({ items, currency: restaurant.currency });
    }
    if (type === "out-of-stock") {
      const items = (await getActiveItemDtos(restaurant.id)).filter(
        (item) => item.outOfStock,
      );
      return Response.json({ items, currency: restaurant.currency });
    }
    if (type === "valuation") {
      const items = await getActiveItemDtos(restaurant.id);
      const valuation = computeValuation(items);
      return Response.json({ valuation, currency: restaurant.currency });
    }
    if (type === "wastage" || type === "stock-in-out") {
      const fromParam = search.get("from")?.trim();
      const toParam = search.get("to")?.trim();
      const page = Number(search.get("page") ?? "1");
      const pageSize = Number(search.get("pageSize") ?? "25");
      const result = await listStockMovements(restaurant.id, {
        types: type === "wastage" ? ["waste"] : ["in", "out"],
        from: fromParam ? parseIstDateParam(fromParam, false) : undefined,
        to: toParam ? parseIstDateParam(toParam, true) : undefined,
        page: Number.isFinite(page) ? page : 1,
        pageSize: Number.isFinite(pageSize) ? pageSize : 25,
      });
      return Response.json({ ...result, currency: restaurant.currency });
    }
    return apiError("Unknown report.", 404);
  } catch (error) {
    if (error instanceof InventoryValidationError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to build inventory report", error);
    return apiError("We could not build the report.", 500);
  }
}
