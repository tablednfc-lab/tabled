import type { Metadata } from "next";
import { MenuScreen } from "@/components/customer/menu-screen";
import { getRestaurantBySlug } from "@/lib/menu-data";

type Params = { slug: string };

export async function generateMetadata({
  params,
}: {
  params: Promise<Params>;
}): Promise<Metadata> {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);
  if (!restaurant) return { title: "Menu not found" };
  return {
    title: `${restaurant.name} — Menu`,
    description:
      restaurant.tagline ??
      `Browse the menu at ${restaurant.name} and order from your table.`,
  };
}

export default async function RestaurantMenuPage({
  params,
  searchParams,
}: {
  params: Promise<Params>;
  searchParams: Promise<{ table?: string; orderId?: string }>;
}) {
  const { slug } = await params;
  const { table, orderId } = await searchParams;
  return <MenuScreen slug={slug} tableCode={table} orderId={orderId} />;
}

export const dynamic = "force-dynamic";
