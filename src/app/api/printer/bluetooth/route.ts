import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printerSettings } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { ensurePrinterSettings } from "@/lib/printing";

export const dynamic = "force-dynamic";

const bodySchema = z.object({
  address: z
    .string()
    .trim()
    .regex(/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/)
    .nullable()
    .optional(),
  name: z.string().trim().max(120).nullable().optional(),
  connected: z.boolean().default(false),
});

/**
 * Records the Bluetooth printer chosen in the Android app for this restaurant
 * and marks it as connected so the dashboard status reflects reality. The
 * printer itself lives on the phone; only its identity is stored here.
 */
export async function POST(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the Bluetooth printer details as JSON.");
  }
  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) return apiError("Those Bluetooth printer details are not valid.");

  const { address, name, connected } = parsed.data;
  const current = await ensurePrinterSettings(restaurant.id);

  await db
    .update(printerSettings)
    .set({
      connectionType: connected ? "bluetooth" : current.connectionType,
      bluetoothAddress: address === undefined ? current.bluetoothAddress : address,
      bluetoothName: name === undefined ? current.bluetoothName : name,
      status: connected ? "connected" : current.status,
      lastSeenAt: connected ? new Date() : current.lastSeenAt,
      lastError: connected ? null : current.lastError,
    })
    .where(eq(printerSettings.restaurantId, restaurant.id));

  return Response.json({ ok: true });
}
