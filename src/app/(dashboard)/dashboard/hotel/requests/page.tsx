import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { requireRestaurant } from "@/lib/session";
import { businessHasHotel } from "@/lib/hotel";
import { HotelRequestsBoard } from "@/components/dashboard/hotel-requests-board";

export const metadata: Metadata = { title: "Guest requests" };

export default async function HotelRequestsPage() {
  const { restaurant } = await requireRestaurant();
  if (!businessHasHotel(restaurant.businessType)) redirect("/dashboard/settings");

  return <HotelRequestsBoard currency={restaurant.currency} />;
}
