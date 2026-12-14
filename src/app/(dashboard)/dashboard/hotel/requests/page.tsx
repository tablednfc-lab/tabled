import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { and, desc, eq, inArray } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelRequests } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import {
  HotelRequestsBoard,
  type RequestRow,
} from "@/components/dashboard/hotel-requests-board";

export const metadata: Metadata = { title: "Guest requests" };

const OPEN_STATUSES = ["pending", "accepted", "in_progress"];

export default async function HotelRequestsPage() {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const rows = await db.query.hotelRequests.findMany({
    where: and(
      eq(hotelRequests.restaurantId, restaurant.id),
      inArray(hotelRequests.status, OPEN_STATUSES),
    ),
    orderBy: [desc(hotelRequests.createdAt)],
    limit: 100,
  });

  const requests: RequestRow[] = rows.map((row) => ({
    id: row.id,
    roomId: row.roomId,
    roomLabel: row.roomLabel,
    stayId: row.stayId,
    serviceName: row.serviceName,
    isPaid: row.isPaid,
    amount: row.amount,
    quantity: row.quantity,
    note: row.note,
    status: row.status,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  }));

  return (
    <HotelRequestsBoard
      initialRequests={requests}
      currency={restaurant.currency}
    />
  );
}