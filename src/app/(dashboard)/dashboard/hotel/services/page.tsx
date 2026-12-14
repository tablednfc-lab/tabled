import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { asc, eq } from "drizzle-orm";
import { db } from "@/lib/db";
import { hotelServices } from "@/lib/db/schema";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import {
  HotelServicesManager,
  type HotelServiceRow,
} from "@/components/dashboard/hotel-services-manager";

export const metadata: Metadata = { title: "Guest services" };

export default async function HotelServicesPage() {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  const rows = await db.query.hotelServices.findMany({
    where: eq(hotelServices.restaurantId, restaurant.id),
    orderBy: [asc(hotelServices.sortOrder), asc(hotelServices.createdAt)],
  });

  const services: HotelServiceRow[] = rows
    .filter((row) => row.isActive)
    .map((row) => ({
      id: row.id,
      name: row.name,
      isPaid: row.isPaid,
      price: row.price,
      isActive: row.isActive,
    }));

  return (
    <HotelServicesManager services={services} currency={restaurant.currency} />
  );
}