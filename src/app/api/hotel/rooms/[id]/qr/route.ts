import { and, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelRooms } from "@/lib/db/schema";
import { apiError, requireApiHotelRestaurant, requireApiUser } from "@/lib/api";
import { generateRoomToken } from "@/lib/hotel";

function resolveBaseUrl(request: Request) {
  const headers = request.headers;
  const host =
    headers.get("x-forwarded-host") ?? headers.get("host") ?? "localhost:4000";
  const proto =
    headers.get("x-forwarded-proto") ??
    (process.env.NODE_ENV === "production" ? "https" : "http");
  return `${proto}://${host}`;
}

/**
 * Regenerate a room's QR token. The old token stops working immediately (its
 * URL is unknown to the server once replaced), so a lost or leaked code cannot
 * be reused. Returns the new token and a ready-to-use QR data URL.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  try {
    const [updated] = await db
      .update(hotelRooms)
      .set({
        qrToken: generateRoomToken(),
      })
      .where(
        and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
      )
      .returning();
    if (!updated) return apiError("Room not found.", 404);

    const baseUrl = resolveBaseUrl(request);
    const url = `${baseUrl}/h/${updated.qrToken}`;
    const qrDataUrl = await QRCode.toDataURL(url, {
      margin: 1,
      width: 480,
      color: { dark: "#1c1917", light: "#ffffff" },
    });

    return Response.json({
      room: { id: updated.id, label: updated.label, qrToken: updated.qrToken },
      url,
      qrDataUrl,
    });
  } catch (error) {
    console.error("Failed to regenerate room QR", error);
    return apiError("We could not regenerate the QR code. Please try again.", 500);
  }
}

const toggleSchema = z.object({ enabled: z.boolean() });

/**
 * Pause or resume a room's QR ordering without touching its token. The printed
 * code keeps pointing at the same `/h/<token>` URL, so re-enabling restores
 * access for the existing QR while disabled rooms reject new guest actions.
 */
export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiHotelRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const { id } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send the QR status as JSON.");
  }
  const parsed = toggleSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Choose whether room ordering is on or off.");
  }

  try {
    const [updated] = await db
      .update(hotelRooms)
      .set({ qrEnabled: parsed.data.enabled })
      .where(
        and(eq(hotelRooms.id, id), eq(hotelRooms.restaurantId, restaurant.id)),
      )
      .returning({
        id: hotelRooms.id,
        label: hotelRooms.label,
        qrEnabled: hotelRooms.qrEnabled,
      });
    if (!updated) return apiError("Room not found.", 404);
    return Response.json({ room: updated });
  } catch (error) {
    console.error("Failed to toggle room QR", error);
    return apiError("We could not update the QR code. Please try again.", 500);
  }
}
