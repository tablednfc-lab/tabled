import "server-only";
import { getApiRestaurant, getApiUser } from "./api";
import { findPrinterByToken } from "./printing";

export type PrintAuth = {
  restaurantId: string;
  via: "bridge" | "dashboard";
};

/**
 * Print job endpoints accept either a per-restaurant bridge token (Bearer) or a
 * signed-in dashboard session. Printer access is never public: a valid token is
 * required for the local bridge, and the token is scoped to one restaurant.
 */
export async function resolvePrintAuth(
  request: Request,
): Promise<PrintAuth | null> {
  const header = request.headers.get("authorization");
  if (header?.startsWith("Bearer ")) {
    const token = header.slice(7).trim();
    if (!token) return null;
    const settings = await findPrinterByToken(token);
    if (!settings) return null;
    return { restaurantId: settings.restaurantId, via: "bridge" };
  }

  const user = await getApiUser();
  if (!user) return null;
  const restaurant = await getApiRestaurant(user.id);
  if (!restaurant) return null;
  return { restaurantId: restaurant.id, via: "dashboard" };
}
