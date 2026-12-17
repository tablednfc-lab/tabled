import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { hotelRequests, hotelServices } from "@/lib/db/schema";
import { apiError } from "@/lib/api";
import { ensureOpenStay, getRoomByToken } from "@/lib/hotel-data";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";
import { sendOrderPush } from "@/lib/push";
import { ROOM_ORDERING_DISABLED_MESSAGE } from "@/lib/hotel";

export const dynamic = "force-dynamic";

const payloadSchema = z.object({
  serviceId: z.string().min(1).optional().nullable(),
  customLabel: z.string().trim().min(1).max(80).optional().nullable(),
  quantity: z.number().int().min(1).max(50).default(1),
  note: z.string().trim().max(300).optional().nullable(),
});

export async function POST(
  request: Request,
  { params }: { params: Promise<{ token: string }> },
) {
  const { token } = await params;
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return apiError("Send your request as JSON.");
  }
  const parsed = payloadSchema.safeParse(body);
  if (!parsed.success) {
    return apiError("Tell us what you need and we'll bring it up.");
  }
  const payload = parsed.data;

  try {
    const found = await getRoomByToken(token);
    if (!found) return apiError("This QR code is no longer active.", 404);
    const { room, restaurant } = found;
    if (!room.qrEnabled) {
      return apiError(ROOM_ORDERING_DISABLED_MESSAGE, 403);
    }

    await syncExpiredSubscriptions();
    const subscription = await getSubscription(restaurant.id);
    if (!hasAccess(subscription)) {
      return apiError(
        "This hotel is not accepting requests right now. Please call the front desk.",
        402,
      );
    }

    let serviceName: string;
    let isPaid = false;
    let amount = 0;
    let serviceId: string | null = null;

    if (payload.serviceId) {
      const service = await db.query.hotelServices.findFirst({
        where: and(
          eq(hotelServices.id, payload.serviceId),
          eq(hotelServices.restaurantId, restaurant.id),
          eq(hotelServices.isActive, true),
        ),
      });
      if (!service) {
        return apiError("That service is no longer available. Refresh and try again.", 404);
      }
      serviceId = service.id;
      serviceName = service.name;
      isPaid = service.isPaid;
      amount = service.isPaid ? service.price : 0;
    } else if (payload.customLabel) {
      serviceName = payload.customLabel;
    } else {
      return apiError("Choose a service or describe what you need.");
    }

    const created = await db.transaction(async (tx) => {
      const stay = await ensureOpenStay(tx, {
        restaurantId: restaurant.id,
        roomId: room.id,
        roomLabel: room.label,
      });

      const [row] = await tx
        .insert(hotelRequests)
        .values({
          restaurantId: restaurant.id,
          roomId: room.id,
          roomLabel: room.label,
          stayId: stay.id,
          serviceId,
          serviceName,
          isPaid,
          amount,
          quantity: payload.quantity,
          note: payload.note || null,
          status: "pending",
        })
        .returning();
      return row;
    });

    void sendOrderPush(restaurant.id, {
      title: "New room request",
      body: `Room ${room.label} — ${serviceName}`,
      path: "/dashboard/hotel/requests",
    });

    return Response.json(
      {
        request: {
          id: created.id,
          serviceName: created.serviceName,
          quantity: created.quantity,
          status: created.status,
          isPaid: created.isPaid,
          amount: created.amount,
          note: created.note,
          createdAt: created.createdAt.toISOString(),
        },
      },
      { status: 201 },
    );
  } catch (error) {
    console.error("Failed to create hotel request", error);
    return apiError("We could not send your request. Please try again.", 500);
  }
}
