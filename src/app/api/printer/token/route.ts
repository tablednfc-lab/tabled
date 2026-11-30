import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printerSettings } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { ensurePrinterSettings, generatePrinterToken } from "@/lib/printing";

export const dynamic = "force-dynamic";

/** Creates a fresh bridge token. The plain token is shown once and never stored. */
export async function POST() {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const current = await ensurePrinterSettings(restaurant.id);
  const { token, hash, hint } = generatePrinterToken();

  await db
    .update(printerSettings)
    .set({
      tokenHash: hash,
      tokenHint: hint,
      status: current.enabled ? "ready" : current.status,
    })
    .where(eq(printerSettings.restaurantId, restaurant.id));

  return Response.json({ token, hint });
}
