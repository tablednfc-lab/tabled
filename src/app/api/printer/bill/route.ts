import { apiError, requireApiRestaurant, requireApiUser } from "@/lib/api";
import { escPosBase64 } from "@/lib/escpos";
import { getOrderForRestaurant } from "@/lib/menu-data";
import { isPaymentMethod, PAYMENT_META } from "@/lib/payment";
import {
  buildBillSnapshot,
  ensurePrinterSettings,
  type PaperWidth,
} from "@/lib/printing";

export const dynamic = "force-dynamic";

/**
 * Renders the final customer bill to ESC/POS for a configured Bluetooth
 * printer. Separate from KOT jobs: this never touches the print queue.
 */
export async function GET(request: Request) {
  const { user, response } = await requireApiUser();
  if (!user) return response;
  const { restaurant, response: restaurantError } = await requireApiRestaurant(
    user.id,
  );
  if (!restaurant) return restaurantError;

  const orderId = new URL(request.url).searchParams.get("orderId")?.trim();
  if (!orderId) return apiError("Choose an order to print.");

  const order = await getOrderForRestaurant(restaurant.id, orderId);
  if (!order) return apiError("Order not found.", 404);

  try {
    const settings = await ensurePrinterSettings(restaurant.id);
    const paperWidth: PaperWidth = settings.paperWidth === "58" ? "58" : "80";

    const snapshot = buildBillSnapshot({
      restaurant: {
        name: restaurant.name,
        address: restaurant.address,
        phone: restaurant.phone,
        taxPercent: restaurant.taxPercent,
        currency: restaurant.currency,
      },
      order: {
        id: order.id,
        tableLabel: order.tableLabel,
        orderType: order.orderType,
        customerName: order.customerName,
        note: order.note,
        createdAt: order.createdAt,
        paidAt: order.paidAt,
        paymentMethod: order.paymentMethod,
        subtotal: order.subtotal,
        tax: order.tax,
        total: order.total,
      },
      items: order.items.map((item) => ({
        name: item.name,
        quantity: item.quantity,
        price: item.price,
      })),
      paymentLabel: isPaymentMethod(order.paymentMethod)
        ? PAYMENT_META[order.paymentMethod].label
        : null,
      paperWidth,
    });

    return Response.json({
      ok: true,
      escpos: escPosBase64(snapshot),
      paperWidth,
    });
  } catch (error) {
    console.error("Failed to render bill for printing", error);
    return apiError("We could not prepare the bill for printing.", 500);
  }
}
