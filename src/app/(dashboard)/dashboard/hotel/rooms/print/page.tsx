import type { Metadata } from "next";
import Link from "next/link";
import { headers } from "next/headers";
import { and, asc, eq } from "drizzle-orm";
import QRCode from "qrcode";
import { ArrowLeft } from "lucide-react";
import { db } from "@/lib/db";
import { hotelRooms } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { PrintButton } from "@/components/dashboard/print-button";
import { Button } from "@/components/ui/button";
import { redirect } from "next/navigation";

export const metadata: Metadata = { title: "Print room QR codes" };

export default async function PrintRoomQrPage() {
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
    where: and(
      eq(hotelRooms.restaurantId, restaurant.id),
      eq(hotelRooms.isActive, true),
    ),
    orderBy: [asc(hotelRooms.label)],
  });

  const withQr = await Promise.all(
    rooms.map(async (room) => ({
      id: room.id,
      label: room.label,
      floor: room.floor,
      roomType: room.roomType,
      qrDataUrl: await QRCode.toDataURL(`${baseUrl}/h/${room.qrToken}`, {
        margin: 1,
        width: 480,
        color: { dark: "#1c1917", light: "#ffffff" },
      }),
    })),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between print:hidden">
        <div>
          <Button asChild variant="ghost" size="sm" className="-ml-2 mb-1 h-7 px-2">
            <Link href="/dashboard/hotel/rooms">
              <ArrowLeft className="size-3.5" aria-hidden />
              Rooms &amp; QR codes
            </Link>
          </Button>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Print room QR codes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            One unique code per room. Print, cut and place one inside each room.
          </p>
        </div>
        <PrintButton />
      </div>

      {withQr.length === 0 ? (
        <div className="rounded-2xl border border-dashed bg-card px-6 py-16 text-center print:hidden">
          <p className="font-medium">No rooms to print yet</p>
          <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
            Add rooms first, then come back to print their QR codes.
          </p>
          <Button asChild variant="outline" className="mt-4">
            <Link href="/dashboard/hotel/rooms">Add a room</Link>
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 print:grid-cols-3 print:gap-3">
          {withQr.map((room) => (
            <article
              key={room.id}
              className="break-inside-avoid rounded-2xl border bg-white p-4 text-center text-zinc-900 print:rounded-none print:border-zinc-300"
            >
              <p className="font-display text-base leading-tight">
                {restaurant.name}
              </p>
              <p className="mt-0.5 text-[11px] uppercase tracking-widest text-zinc-500">
                Room {room.label}
              </p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={room.qrDataUrl}
                alt={`QR code for room ${room.label}`}
                className="mx-auto mt-3 size-full max-w-[220px]"
              />
              <p className="mt-2 text-xs font-medium">
                Scan for services &amp; room service
              </p>
              <p className="text-[11px] text-zinc-500">
                {[room.floor, room.roomType].filter(Boolean).join(" · ") ||
                  "In-room code"}
              </p>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}