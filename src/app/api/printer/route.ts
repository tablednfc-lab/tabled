import { z } from "zod";
import { eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { printerSettings } from "@/lib/db/schema";
import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { ensurePrinterSettings } from "@/lib/printing";

export const dynamic = "force-dynamic";

function serialize(settings: Awaited<ReturnType<typeof ensurePrinterSettings>>) {
  return {
    id: settings.id,
    enabled: settings.enabled,
    paperWidth: settings.paperWidth === "58" ? "58" : "80",
    connectionType: settings.connectionType,
    printerName: settings.printerName,
    model: settings.model,
    host: settings.host,
    port: settings.port,
    bluetoothAddress: settings.bluetoothAddress,
    bluetoothName: settings.bluetoothName,
    status: settings.status,
    tokenHint: settings.tokenHint,
    hasToken: Boolean(settings.tokenHash),
    lastSeenAt: settings.lastSeenAt ? settings.lastSeenAt.toISOString() : null,
    lastError: settings.lastError,
  };
}

export async function GET() {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const settings = await ensurePrinterSettings(restaurant.id);
  return Response.json({ printer: serialize(settings) });
}

const patchSchema = z.object({
  enabled: z.boolean().optional(),
  paperWidth: z.enum(["58", "80"]).optional(),
  connectionType: z.enum(["browser", "network", "usb", "bluetooth"]).optional(),
  printerName: z.string().trim().max(120).nullable().optional(),
  model: z.string().trim().max(120).nullable().optional(),
  host: z.string().trim().max(120).nullable().optional(),
  port: z.number().int().min(1).max(65535).nullable().optional(),
  bluetoothAddress: z
    .string()
    .trim()
    .regex(/^([0-9A-Fa-f]{2}:){5}[0-9A-Fa-f]{2}$/, "Enter a valid Bluetooth MAC address.")
    .nullable()
    .optional(),
  bluetoothName: z.string().trim().max(120).nullable().optional(),
});

export async function PATCH(request: Request) {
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
    return apiError("Send printer settings as JSON.");
  }
  const parsed = patchSchema.safeParse(body);
  if (!parsed.success) return apiError("Those printer settings are not valid.");

  const current = await ensurePrinterSettings(restaurant.id);
  const patch = parsed.data;

  const nextEnabled = patch.enabled ?? current.enabled;
  const status = nextEnabled
    ? current.lastSeenAt
      ? "connected"
      : "ready"
    : "unconfigured";

  const [updated] = await db
    .update(printerSettings)
    .set({
      ...patch,
      status,
    })
    .where(eq(printerSettings.restaurantId, restaurant.id))
    .returning();

  return Response.json({ printer: serialize(updated) });
}
