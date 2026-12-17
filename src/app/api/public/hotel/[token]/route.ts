import { apiError } from "@/lib/api";
import {
  getActiveHotelServices,
  getHotelMenu,
  getOpenStayForRoom,
  getRoomByToken,
} from "@/lib/hotel-data";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";

export const dynamic = "force-dynamic";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  try {
    const found = await getRoomByToken(token);
    if (!found) {
      return apiError("This QR code is no longer active.", 404);
    }
    const { room, restaurant } = found;

    await syncExpiredSubscriptions();
    const subscription = await getSubscription(restaurant.id);
    if (!hasAccess(subscription)) {
      return apiError(
        "This hotel is not accepting requests right now. Please call the front desk.",
        402,
      );
    }

    const [services, menu, stay] = await Promise.all([
      getActiveHotelServices(restaurant.id),
      getHotelMenu(restaurant.id),
      getOpenStayForRoom(room.id),
    ]);

    return Response.json({
      room: { label: room.label, floor: room.floor, roomType: room.roomType },
      restaurant: {
        name: restaurant.name,
        currency: restaurant.currency,
        taxPercent: restaurant.taxPercent,
      },
      services: services.map((service) => ({
        id: service.id,
        name: service.name,
        isPaid: service.isPaid,
        price: service.price,
      })),
      menu: menu.map((category) => ({
        id: category.id,
        name: category.name,
        items: category.items
          .filter((item) => item.isAvailable)
          .map((item) => ({
            id: item.id,
            name: item.name,
            description: item.description,
            price: item.price,
            isVeg: item.isVeg,
            isSpicy: item.isSpicy,
            imageUrl: item.imageUrl,
          })),
      })),
      hasOpenStay: Boolean(stay),
      orderingEnabled: Boolean(room.qrEnabled),
    });
  } catch (error) {
    console.error("Failed to load hotel context", error);
    return apiError("We could not load this room. Please try again.", 500);
  }
}
