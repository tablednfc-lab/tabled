import { RestaurantsTable, loadAdminRestaurants } from "@/components/admin/restaurants-table";

export const dynamic = "force-dynamic";

export default async function AdminRestaurantsPage() {
  const rows = await loadAdminRestaurants();
  const paying = rows.filter((row) => row.subscriptionStatus === "active").length;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
          Restaurants
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          {rows.length} {rows.length === 1 ? "restaurant" : "restaurants"} ·{" "}
          {paying} paying ₹899/month.
        </p>
      </div>
      <RestaurantsTable rows={rows} />
    </div>
  );
}
