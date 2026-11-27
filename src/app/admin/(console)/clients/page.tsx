import type { Metadata } from "next";
import { ClientsTable } from "@/components/admin/clients-table";
import {
  loadAdminClients,
  loadClientCounts,
  parseClientFilter,
} from "@/lib/admin-clients";

export const metadata: Metadata = { title: "Clients & subscriptions" };
export const dynamic = "force-dynamic";

export default async function AdminClientsPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; status?: string }>;
}) {
  const params = await searchParams;
  const query = (params.q ?? "").slice(0, 120);
  const filter = parseClientFilter(params.status);

  const [rows, counts] = await Promise.all([
    loadAdminClients({ q: query, status: filter }),
    loadClientCounts(),
  ]);

  const summary = [
    { label: "Active", value: counts.active, tone: "text-emerald-300" },
    { label: "Expired", value: counts.expired, tone: "text-red-300" },
    { label: "Suspended", value: counts.suspended, tone: "text-orange-300" },
    { label: "On trial", value: counts.trialing, tone: "text-amber-300" },
  ];

  return (
    <div className="space-y-6">
      <div>
        <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
          Clients & subscriptions
        </h1>
        <p className="mt-1 text-sm text-zinc-400">
          Activate, renew, extend, suspend or cancel access. Payments are collected
          offline in cash and recorded here.
        </p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {summary.map((item) => (
          <div
            key={item.label}
            className="rounded-2xl border border-zinc-800 bg-zinc-900/50 px-4 py-3"
          >
            <p className="text-xs uppercase tracking-wider text-zinc-500">
              {item.label}
            </p>
            <p className={`mt-1 font-display text-2xl tabular-nums ${item.tone}`}>
              {item.value}
            </p>
          </div>
        ))}
      </div>

      <ClientsTable rows={rows} query={query} filter={filter} />
    </div>
  );
}
