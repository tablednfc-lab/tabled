import type { Metadata } from "next";
import { requireRestaurant } from "@/lib/session";
import { getInventorySummary, listInventoryItems } from "@/lib/inventory";
import { InventoryManager } from "@/components/dashboard/inventory-manager";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage() {
  const { restaurant } = await requireRestaurant();

  const [items, summary] = await Promise.all([
    listInventoryItems(restaurant.id, "all"),
    getInventorySummary(restaurant.id),
  ]);

  return (
    <InventoryManager
      currency={restaurant.currency}
      initialItems={items}
      initialSummary={summary}
    />
  );
}
