import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { headers } from "next/headers";
import { asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { db } from "@/lib/db";
import { hotelRooms } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import {
  HotelRoomsManager,
  type HotelRoomRow,
} from "@/components/dashboard/hotel-rooms-manager";

export const metadata: Metadata = { title: "Rooms & QR codes" };

export default async function HotelRoomsPage() {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const requestHeaders = await headers();
  const host =
    requestHeaders.get("x-forwarded-host") ??
    requestHeaders.get("host") ??
    "localhost:4000";
  const proto =
    requestHeaders.get("x-forwarded-proto") ??
    (process.env.NODE_ENV === "production" ? "https" : "http");
  const baseUrl = `${proto}://${host}`;

  const rooms = await db.query.hotelRooms.findMany({
    where: eq(hotelRooms.restaurantId, restaurant.id),
    orderBy: [asc(hotelRooms.label)],
  });

  const withQr: HotelRoomRow[] = await Promise.all(
    rooms.map(async (room) => {
      const link = `${baseUrl}/h/${room.qrToken}`;
      const qrDataUrl = await QRCode.toDataURL(link, {
        margin: 1,
        width: 320,
        color: { dark: "#1c1917", light: "#ffffff" },
      });
      return {
        id: room.id,
        label: room.label,
        floor: room.floor,
        roomType: room.roomType,
        status: room.status,
        isActive: room.isActive,
        qrEnabled: room.qrEnabled,
        qrToken: room.qrToken,
        link,
        qrDataUrl,
      };
    }),
  );

  return <HotelRoomsManager rooms={withQr.filter((room) => room.isActive)} />;
}