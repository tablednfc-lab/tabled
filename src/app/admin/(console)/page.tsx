import Link from "next/link";
import { ArrowRight, IndianRupee, Receipt, Store, Users } from "lucide-react";
import {
  AdminStats,
  RestaurantsTable,
  loadAdminRestaurants,
} from "@/components/admin/restaurants-table";
import { formatMoney } from "@/lib/money";
import { MONTHLY_PRICE_LABEL } from "@/lib/plan";

export const dynamic = "force-dynamic";

export default async function AdminOverviewPage() {
  const [stats, rows] = await Promise.all([AdminStats(), loadAdminRestaurants()]);

  const cards = [
    {
      label: "Restaurants",
      value: String(stats.restaurants),
      hint: `${stats.active} active · ${stats.expired} expired · ${stats.suspended} suspended`,
      icon: Store,
    },
    {
      label: "Monthly revenue",
      value: formatMoney(stats.mrr, "INR"),
      hint: `${stats.active} × ${MONTHLY_PRICE_LABEL}`,
      icon: IndianRupee,
    },
    {
      label: "Orders processed",
      value: String(stats.orders),
      hint: "Across all restaurants",
      icon: Receipt,
    },
    {
      label: "Guest spend",
      value: formatMoney(stats.revenue, "INR"),
      hint: "Order value placed by diners",
      icon: Users,
    },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
          Platform overview
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Every restaurant on Tabled, what they sell, and whether they are paying.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {cards.map((card) => (
          <div
            key={card.label}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/50 p-4"
          >
            <div className="flex items-center justify-between">
              <p className="text-sm text-zinc-400">{card.label}</p>
              <card.icon className="size-4 text-zinc-500" aria-hidden />
            </div>
            <p className="mt-2 font-display text-2xl tabular-nums">{card.value}</p>
            <p className="mt-1 text-xs text-zinc-500">{card.hint}</p>
          </div>
        ))}
      </div>

      {stats.expired + stats.suspended > 0 && (
        <div className="rounded-xl border border-orange-900 bg-orange-950/50 px-4 py-3 text-sm text-orange-200">
          {stats.expired + stats.suspended}{" "}
          {stats.expired + stats.suspended === 1 ? "client is" : "clients are"} without
          active access ({stats.expired} expired, {stats.suspended} suspended).{" "}
          <Link href="/admin/clients?status=expired" className="font-medium underline underline-offset-4">
            Review subscriptions
          </Link>
        </div>
      )}

      <div>
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-zinc-300">Restaurants</h2>
          <Link
            href="/admin/restaurants"
            className="inline-flex items-center gap-1 text-xs text-zinc-400 hover:text-white"
          >
            Full list <ArrowRight className="size-3" aria-hidden />
          </Link>
        </div>
        <RestaurantsTable rows={rows.slice(0, 5)} />
      </div>
    </div>
  );
}
