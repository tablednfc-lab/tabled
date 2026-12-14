import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, desc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelStays } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { summarizeFolio } from "@/lib/hotel-folio";
import {
  HotelFolio,
  type StaySummaryRow,
} from "@/components/dashboard/hotel-folio";

export const metadata: Metadata = { title: "Room bills" };

export default async function HotelFolioPage({
  searchParams,
}: {
  searchParams: Promise<{ stay?: string }>;
}) {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const { stay: initialStayId } = await searchParams;

  const stays = await db.query.hotelStays.findMany({
    where: and(
      eq(hotelStays.restaurantId, restaurant.id),
      eq(hotelStays.status, "open"),
    ),
    orderBy: [desc(hotelStays.openedAt)],
    limit: 100,
    with: { charges: true },
  });

  const rows: StaySummaryRow[] = stays.map((stay) => {
    const summary = summarizeFolio(stay.charges);
    return {
      id: stay.id,
      roomId: stay.roomId,
      roomLabel: stay.roomLabel,
      guestName: stay.guestName,
      guestPhone: stay.guestPhone,
      status: stay.status,
      openedAt: stay.openedAt.toISOString(),
      closedAt: stay.closedAt ? stay.closedAt.toISOString() : null,
      total: summary.total,
      paid: summary.paid,
      balance: summary.balance,
      foodTotal: summary.foodTotal,
      serviceTotal: summary.serviceTotal,
      chargeCount: summary.chargeCount,
    };
  });

  return (
    <HotelFolio
      stays={rows}
      initialStayId={initialStayId}
      currency={restaurant.currency}
    />
  );
}