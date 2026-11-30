import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { db } from "@/lib/db";
import {
  buildTestSnapshot,
  enqueuePrintJob,
  ensurePrinterSettings,
  type PaperWidth,
} from "@/lib/printing";

export const dynamic = "force-dynamic";

export async function POST() {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  try {
    const settings = await ensurePrinterSettings(restaurant.id);
    const paperWidth: PaperWidth = settings.paperWidth === "58" ? "58" : "80";

    const snapshot = buildTestSnapshot(
      {
        name: restaurant.name,
        address: restaurant.address,
        phone: restaurant.phone,
      },
      paperWidth,
    );

    await enqueuePrintJob(
      db,
      {
        restaurantId: restaurant.id,
        orderId: null,
        kotType: "test",
        kind: "test",
        dedupeKey: `test:${crypto.randomUUID()}`,
        snapshot,
      },
    );

    return Response.json({ ok: true });
  } catch (error) {
    console.error("Failed to queue test print", error);
    return apiError("We could not queue a test print.", 500);
  }
}
