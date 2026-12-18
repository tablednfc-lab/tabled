import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, asc, desc, eq, gte } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRooms, hotelStays } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { summarizeFolio } from "@/lib/hotel-folio";
import { serializeStay } from "@/lib/hotel-stay-serialize";
import {
  HotelCheckIn,
  type CheckInRoom,
  type CheckInStay,
  type StayWindowRow,
} from "@/components/dashboard/hotel-check-in";

export const metadata: Metadata = { title: "Guest Check-in" };

export default async function HotelCheckInPage() {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const now = new Date();
  const startOfDay = new Date(now);
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setDate(endOfDay.getDate() + 1);
  const windowStart = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

  const [rooms, stays, recentStays] = await Promise.all([
    db.query.hotelRooms.findMany({
      where: and(
        eq(hotelRooms.restaurantId, restaurant.id),
        eq(hotelRooms.isActive, true),
      ),
      orderBy: [asc(hotelRooms.label)],
    }),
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
        gte(hotelStays.checkInAt, windowStart),
      ),
      orderBy: [desc(hotelStays.checkInAt)],
      limit: 500,
    }),
  ]);

  const stayRows: CheckInStay[] = stays.map((stay) => ({
    ...serializeStay(stay),
    ...summarizeFolio(stay.charges),
  }));

  const roomRows: CheckInRoom[] = rooms.map((room) => ({
    id: room.id,
    label: room.label,
    floor: room.floor,
    roomType: room.roomType,
    status: room.status,
    qrEnabled: room.qrEnabled,
  }));

  const windows: StayWindowRow[] = recentStays.map((stay) => ({
    roomId: stay.roomId,
    status: stay.status,
    checkInAt: stay.checkInAt.toISOString(),
    expectedCheckOutAt: stay.expectedCheckOutAt
      ? stay.expectedCheckOutAt.toISOString()
      : null,
    closedAt: stay.closedAt ? stay.closedAt.toISOString() : null,
  }));

  const expectedToday = stayRows.filter((stay) => {
    if (!stay.expectedCheckOutAt) return false;
    const date = new Date(stay.expectedCheckOutAt);
    return date >= startOfDay && date < endOfDay;
  }).length;

  return (
    <HotelCheckIn
      rooms={roomRows}
      stays={stayRows}
      windows={windows}
      currency={restaurant.currency}
      stats={{
        totalRooms: roomRows.length,
        available: roomRows.filter((room) => room.status === "available").length,
        occupied: roomRows.filter((room) => room.status === "occupied").length,
        cleaning: roomRows.filter((room) => room.status === "cleaning").length,
        activeGuests: stayRows.length,
        expectedToday,
        outstanding: stayRows.reduce((sum, stay) => sum + stay.balance, 0),
      }}
    />
  );
}
