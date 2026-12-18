import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, desc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelStays } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { summarizeFolio, type FolioChargeLike } from "@/lib/hotel-folio";
import { serializeStay, type HotelStayRecord } from "@/lib/hotel-stay-serialize";
import {
  HotelFolio,
  type StaySummaryRow,
} from "@/components/dashboard/hotel-folio";

export const metadata: Metadata = { title: "Room bills" };

function toRow(stay: HotelStayRecord & { charges: FolioChargeLike[] }) {
  return {
    ...serializeStay(stay),
    ...summarizeFolio(stay.charges),
  } satisfies StaySummaryRow;
}

export default async function HotelFolioPage({
  searchParams,
}: {
  searchParams: Promise<{ stay?: string }>;
}) {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const { stay: initialStayId } = await searchParams;

  const startOfDay = new Date();
  startOfDay.setHours(0, 0, 0, 0);

  const [openStays, pastStays] = await Promise.all([
    db.query.hotelStays.findMany({
      where: and(
        eq(hotelStays.restaurantId, restaurant.id),
        eq(hotelStays.status, "open"),
      ),
      orderBy: [desc(hotelStays.checkInAt)],
      limit: 100,
      with: { charges: true },
    }),
    db.query.hotelStays.findMany({
      where: and(
        eq(hotelStays.restaurantId, restaurant.id),
        eq(hotelStays.status, "closed"),
        gte(hotelStays.closedAt, startOfDay),
      ),
      orderBy: [desc(hotelStays.closedAt)],
      limit: 50,
      with: { charges: true },
    }),
  ]);

  return (
    <HotelFolio
      stays={openStays.map(toRow)}
      pastStays={pastStays.map(toRow)}
      initialStayId={initialStayId}
      currency={restaurant.currency}
    />
  );
}
