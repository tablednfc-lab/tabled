import type { Metadata } from "next";
import Link from "next/link";
import { QrCode } from "lucide-react";
import { Button } from "@/components/ui/button";
import { HotelGuestClient } from "@/components/customer/hotel-guest-client";
import {
  getActiveHotelServices,
  getHotelMenu,
  getOpenStayForRoom,
  getRoomByToken,
} from "@/lib/hotel-data";
import { getSubscription, hasAccess, syncExpiredSubscriptions } from "@/lib/subscriptions";

export const metadata: Metadata = { title: "Room service" };
export const dynamic = "force-dynamic";

export default async function HotelRoomPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const { token } = await params;
  const found = await getRoomByToken(token);

  if (!found) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-muted text-brand">
            <QrCode className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-xl tracking-tight">
            This QR code is no longer active
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Please ask the front desk for a new room code.
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link href="/">Go home</Link>
          </Button>
        </div>
      </main>
    );
  }

  const { room, restaurant } = found;
  await syncExpiredSubscriptions();
  const subscription = await getSubscription(restaurant.id);

  if (!room.qrEnabled) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center">
          <span className="mx-auto flex size-12 items-center justify-center rounded-full bg-brand-muted text-brand">
            <QrCode className="size-6" aria-hidden />
          </span>
          <h1 className="mt-4 font-display text-xl tracking-tight">
            Room ordering unavailable
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Room ordering is currently unavailable. Please contact hotel staff.
          </p>
          <Button asChild variant="outline" className="mt-6">
            <Link href="/">Go home</Link>
          </Button>
        </div>
      </main>
    );
  }

  if (!hasAccess(subscription)) {
    return (
      <main className="flex min-h-svh items-center justify-center bg-background px-4">
        <div className="w-full max-w-sm rounded-2xl border bg-card p-8 text-center">
          <h1 className="font-display text-xl tracking-tight">
            Not accepting requests
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            This hotel is not accepting requests right now. Please call the front
            desk.
          </p>
        </div>
      </main>
    );
  }

  const [services, menu, stay] = await Promise.all([
    getActiveHotelServices(restaurant.id),
    getHotelMenu(restaurant.id),
    getOpenStayForRoom(room.id),
  ]);

  return (
    <HotelGuestClient
      token={token}
      room={{ label: room.label, floor: room.floor, roomType: room.roomType }}
      restaurant={{
        name: restaurant.name,
        currency: restaurant.currency,
        taxPercent: restaurant.taxPercent,
      }}
      services={services.map((service) => ({
        id: service.id,
        name: service.name,
        isPaid: service.isPaid,
        price: service.price,
      }))}
      categories={menu
        .filter((category) => category.items.some((item) => item.isAvailable))
        .map((category) => ({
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
            })),
        }))}
      hasOpenStay={Boolean(stay)}
    />
  );
}
