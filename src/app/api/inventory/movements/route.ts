import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { listStockMovements } from "@/lib/inventory";
import {
  InventoryValidationError,
  isStockMovementType,
  parseIstDateParam,
  type StockMovementType,
} from "@/lib/inventory-units";

export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } =
    await requireApiRestaurant(user.id);
  if (!restaurant) return restaurantError;

  const params = new URL(request.url).searchParams;

  const itemId = params.get("itemId")?.trim() || undefined;
  const typeParam = params.get("type")?.trim() || undefined;
  let type: StockMovementType | undefined;
  if (typeParam) {
    if (!isStockMovementType(typeParam)) {
      return apiError("Unknown movement type.");
    }
    type = typeParam;
  }

  const pageParam = params.get("page");
  const pageSizeParam = params.get("pageSize");
  const page = pageParam ? Number(pageParam) : undefined;
  const pageSize = pageSizeParam ? Number(pageSizeParam) : undefined;

  try {
    const fromParam = params.get("from")?.trim();
    const toParam = params.get("to")?.trim();
    const result = await listStockMovements(restaurant.id, {
      itemId,
      type,
      from: fromParam ? parseIstDateParam(fromParam, false) : undefined,
      to: toParam ? parseIstDateParam(toParam, true) : undefined,
      page: page && Number.isFinite(page) ? page : undefined,
      pageSize: pageSize && Number.isFinite(pageSize) ? pageSize : undefined,
    });
    return Response.json(result);
  } catch (error) {
    if (error instanceof InventoryValidationError) {
      return apiError(error.message, error.status);
    }
    console.error("Failed to list stock movements", error);
    return apiError("We could not load the stock history.", 500);
  }
}
