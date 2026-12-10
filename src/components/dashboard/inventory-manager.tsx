"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpRight,
  Boxes,
  ClipboardList,
  Loader2,
  Package,
  PackageX,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Wallet,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatMoney } from "@/lib/money";
import {
  INVENTORY_UNITS,
  STOCK_OUT_REASONS,
  isCompatibleUnit,
  parseQuantity,
  type InventoryUnit,
} from "@/lib/inventory-units";
import { cn } from "@/lib/utils";

export const DEFAULT_CATEGORIES = [
  "Vegetables",
  "Fruits",
  "Dairy Products",
  "Meat & Chicken",
  "Rice & Grains",
  "Spices & Masala",
  "Oil & Sauces",
  "Beverages",
  "Packaging Materials",
  "Other",
];

export type InventoryItem = {
  id: string;
  name: string;
  sku: string | null;
  category: string;
  unit: string;
  currentQuantity: string;
  reorderLevel: string;
  unitCost: number | null;
  isActive: boolean;
  lowStock: boolean;
  outOfStock: boolean;
  valuePaise: number | null;
  createdAt: string;
  updatedAt: string;
};

export type InventorySummary = {
  totalItems: number;
  totalStockValuePaise: number;
  valuationIncomplete: boolean;
  lowStockCount: number;
  outOfStockCount: number;
  todayStockInCount: number;
  todayStockOutCount: number;
};

export type Movement = {
  id: string;
  inventoryItemId: string;
  itemName: string;
  unit: string;
  type: "in" | "out" | "adjust" | "waste";
  quantity: string;
  reason: string;
  note: string | null;
  reference: string | null;
  createdAt: string;
};

type StockKind = "in" | "out" | "adjust" | "wastage";

const MOVEMENT_LABEL: Record<Movement["type"], string> = {
  in: "Stock In",
  out: "Stock Out",
  adjust: "Adjustment",
  waste: "Wastage",
};

const MOVEMENT_TONE: Record<Movement["type"], string> = {
  in: "border-emerald-200 bg-emerald-50 text-emerald-700",
  out: "border-rose-200 bg-rose-50 text-rose-700",
  adjust: "border-sky-200 bg-sky-50 text-sky-700",
  waste: "border-amber-200 bg-amber-50 text-amber-800",
};

async function apiFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const message =
      (data as { error?: string } | null)?.error ?? "Something went wrong.";
    throw new Error(message);
  }
  return data as T;
}

function newIdempotencyKey(): string {
  try {
    if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
      return crypto.randomUUID();
    }
  } catch {
    // ignore
  }
  return `inv-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function istToday(): string {
  const now = new Date();
  const ist = new Date(now.getTime() + 5.5 * 60 * 60 * 1000);
  return ist.toISOString().slice(0, 10);
}

function formatQty(value: string, unit: string): string {
  return `${value} ${unit}`;
}

export function InventoryManager({
  currency,
  initialItems,
  initialSummary,
}: {
  currency: string;
  initialItems: InventoryItem[];
  initialSummary: InventorySummary;
}) {
  const [items, setItems] = useState<InventoryItem[]>(initialItems);
  const [summary, setSummary] = useState<InventorySummary>(initialSummary);
  const [tab, setTab] = useState<"items" | "history" | "reports">("items");
  const [refreshing, setRefreshing] = useState(false);

  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(
    "active",
  );
  const [stockFilter, setStockFilter] = useState<"all" | "low" | "out">("all");

  const [itemDialog, setItemDialog] = useState<
    { mode: "create" } | { mode: "edit"; item: InventoryItem } | null
  >(null);
  const [stockDialog, setStockDialog] = useState<{
    kind: StockKind;
    item: InventoryItem;
  } | null>(null);
  const [detailsItem, setDetailsItem] = useState<InventoryItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setRefreshing(true);
    try {
      const [itemsRes, summaryRes] = await Promise.all([
        apiFetch<{ items: InventoryItem[] }>("/api/inventory/items?status=all"),
        apiFetch<{ summary: InventorySummary }>("/api/inventory/summary"),
      ]);
      setItems(itemsRes.items);
      setSummary(summaryRes.summary);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not refresh inventory.",
      );
    } finally {
      setRefreshing(false);
    }
  }, []);

  const categories = useMemo(() => {
    const set = new Set<string>(DEFAULT_CATEGORIES);
    for (const item of items) set.add(item.category);
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [items]);

  const filteredItems = useMemo(() => {
    const query = search.trim().toLowerCase();
    return items.filter((item) => {
      if (statusFilter !== "all" && item.isActive !== (statusFilter === "active"))
        return false;
      if (categoryFilter !== "all" && item.category !== categoryFilter)
        return false;
      if (stockFilter === "low" && !item.lowStock) return false;
      if (stockFilter === "out" && !item.outOfStock) return false;
      if (
        query &&
        !item.name.toLowerCase().includes(query) &&
        !(item.sku ?? "").toLowerCase().includes(query)
      )
        return false;
      return true;
    });
  }, [items, search, statusFilter, categoryFilter, stockFilter]);

  async function toggleStatus(item: InventoryItem) {
    setBusyId(item.id);
    try {
      await apiFetch(`/api/inventory/items/${item.id}/status`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ active: !item.isActive }),
      });
      toast.success(item.isActive ? "Item deactivated." : "Item reactivated.");
      await refresh();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not update the item.",
      );
    } finally {
      setBusyId(null);
    }
  }

  const alertTotal = summary.lowStockCount + summary.outOfStockCount;

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="font-display text-2xl tracking-tight sm:text-3xl">
            Inventory
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Track stock manually — purchases, usage, wastage and adjustments.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={refresh}
            disabled={refreshing}
          >
            {refreshing ? (
              <Loader2 className="size-4 animate-spin" aria-hidden />
            ) : (
              <RefreshCw className="size-4" aria-hidden />
            )}
            Refresh
          </Button>
          <Button
            className="bg-brand text-brand-foreground hover:bg-brand/90"
            onClick={() => setItemDialog({ mode: "create" })}
          >
            <Plus className="size-4" aria-hidden />
            Add item
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
        <StatCard
          label="Total items"
          value={String(summary.totalItems)}
          icon={Boxes}
        />
        <StatCard
          label="Stock value"
          value={
            summary.valuationIncomplete
              ? `${formatMoney(summary.totalStockValuePaise, currency)}+`
              : formatMoney(summary.totalStockValuePaise, currency)
          }
          hint={summary.valuationIncomplete ? "Incomplete valuation" : undefined}
          icon={Wallet}
        />
        <StatCard
          label="Low stock"
          value={String(summary.lowStockCount)}
          tone={summary.lowStockCount > 0 ? "warn" : undefined}
          icon={AlertTriangle}
        />
        <StatCard
          label="Out of stock"
          value={String(summary.outOfStockCount)}
          tone={summary.outOfStockCount > 0 ? "danger" : undefined}
          icon={PackageX}
        />
        <StatCard
          label="Stock in today"
          value={String(summary.todayStockInCount)}
          icon={ArrowDownRight}
        />
        <StatCard
          label="Stock out today"
          value={String(summary.todayStockOutCount)}
          icon={ArrowUpRight}
        />
      </div>

      {alertTotal > 0 && (
        <div className="flex flex-col gap-2 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-900 sm:flex-row sm:items-center sm:justify-between">
          <p className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" aria-hidden />
            {summary.outOfStockCount > 0 && (
              <span>
                {summary.outOfStockCount} out of stock
                {summary.lowStockCount > 0 ? " · " : ""}
              </span>
            )}
            {summary.lowStockCount > 0 && (
              <span>{summary.lowStockCount} low on stock</span>
            )}
          </p>
          <div className="flex gap-2">
            {summary.outOfStockCount > 0 && (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setTab("items");
                  setStatusFilter("active");
                  setStockFilter("out");
                }}
              >
                View out of stock
              </Button>
            )}
            {summary.lowStockCount > 0 && (
              <Button
                size="xs"
                variant="outline"
                onClick={() => {
                  setTab("items");
                  setStatusFilter("active");
                  setStockFilter("low");
                }}
              >
                View low stock
              </Button>
            )}
          </div>
        </div>
      )}

      <div className="flex gap-1 rounded-lg border bg-muted/30 p-1 text-sm">
        {(
          [
            ["items", "Items", Package],
            ["history", "Stock history", ClipboardList],
            ["reports", "Reports", SlidersHorizontal],
          ] as const
        ).map(([value, label, Icon]) => (
          <button
            key={value}
            type="button"
            onClick={() => setTab(value)}
            className={cn(
              "flex flex-1 items-center justify-center gap-2 rounded-md px-3 py-2 font-medium transition-colors",
              tab === value
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:text-foreground",
            )}
          >
            <Icon className="size-4" aria-hidden />
            <span className="hidden sm:inline">{label}</span>
            <span className="sm:hidden">
              {value === "items" ? "Items" : value === "history" ? "History" : "Reports"}
            </span>
          </button>
        ))}
      </div>

      {tab === "items" && (
        <div className="space-y-4">
          <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
            <div className="relative flex-1">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search by name or SKU"
                className="h-10 pl-9"
              />
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
              <Select value={categoryFilter} onValueChange={setCategoryFilter}>
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Category" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All categories</SelectItem>
                  {categories.map((category) => (
                    <SelectItem key={category} value={category}>
                      {category}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Select
                value={statusFilter}
                onValueChange={(v) =>
                  setStatusFilter(v as "all" | "active" | "inactive")
                }
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Status" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="active">Active</SelectItem>
                  <SelectItem value="inactive">Inactive</SelectItem>
                  <SelectItem value="all">All status</SelectItem>
                </SelectContent>
              </Select>
              <Select
                value={stockFilter}
                onValueChange={(v) => setStockFilter(v as "all" | "low" | "out")}
              >
                <SelectTrigger className="h-10">
                  <SelectValue placeholder="Stock" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All stock</SelectItem>
                  <SelectItem value="low">Low stock</SelectItem>
                  <SelectItem value="out">Out of stock</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          {filteredItems.length === 0 ? (
            <EmptyState
              title={items.length === 0 ? "No inventory items yet" : "No items match"}
              description={
                items.length === 0
                  ? "Add your first item to start tracking stock manually."
                  : "Try clearing the search or filters."
              }
              action={
                items.length === 0 ? (
                  <Button
                    className="bg-brand text-brand-foreground hover:bg-brand/90"
                    onClick={() => setItemDialog({ mode: "create" })}
                  >
                    <Plus className="size-4" aria-hidden />
                    Add item
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
              {filteredItems.map((item) => (
                <ItemCard
                  key={item.id}
                  item={item}
                  currency={currency}
                  busy={busyId === item.id}
                  onDetails={() => setDetailsItem(item)}
                  onEdit={() => setItemDialog({ mode: "edit", item })}
                  onToggleStatus={() => toggleStatus(item)}
                  onStock={(kind) => setStockDialog({ kind, item })}
                />
              ))}
            </div>
          )}
        </div>
      )}

      {tab === "history" && <HistoryTab items={items} />}

      {tab === "reports" && <ReportsTab items={items} currency={currency} />}

      {itemDialog && (
        <ItemDialog
          mode={itemDialog.mode}
          item={itemDialog.mode === "edit" ? itemDialog.item : undefined}
          currency={currency}
          categories={categories}
          onClose={() => setItemDialog(null)}
          onSaved={async () => {
            setItemDialog(null);
            await refresh();
          }}
        />
      )}

      {stockDialog && (
        <StockDialog
          kind={stockDialog.kind}
          item={stockDialog.item}
          onClose={() => setStockDialog(null)}
          onDone={async () => {
            setStockDialog(null);
            await refresh();
          }}
        />
      )}

      {detailsItem && (
        <ItemDetailsDialog
          item={detailsItem}
          currency={currency}
          onClose={() => setDetailsItem(null)}
          onStock={(kind) => {
            setDetailsItem(null);
            setStockDialog({ kind, item: detailsItem });
          }}
        />
      )}
    </div>
  );
}

function StatCard({
  label,
  value,
  icon: Icon,
  tone,
  hint,
}: {
  label: string;
  value: string;
  icon: React.ComponentType<{ className?: string }>;
  tone?: "warn" | "danger";
  hint?: string;
}) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground sm:text-sm">{label}</p>
        <Icon
          className={cn(
            "size-4",
            tone === "danger"
              ? "text-rose-500"
              : tone === "warn"
                ? "text-amber-500"
                : "text-muted-foreground",
          )}
          aria-hidden
        />
      </div>
      <p
        className={cn(
          "mt-2 text-xl font-semibold tabular-nums sm:text-2xl",
          tone === "danger"
            ? "text-rose-600"
            : tone === "warn"
              ? "text-amber-600"
              : undefined,
        )}
      >
        {value}
      </p>
      {hint && <p className="mt-0.5 text-[11px] text-amber-600">{hint}</p>}
    </div>
  );
}

function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-xl border bg-card px-5 py-12 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-sm text-sm text-muted-foreground">
        {description}
      </p>
      {action && <div className="mt-4 flex justify-center">{action}</div>}
    </div>
  );
}

function ItemCard({
  item,
  currency,
  busy,
  onDetails,
  onEdit,
  onToggleStatus,
  onStock,
}: {
  item: InventoryItem;
  currency: string;
  busy: boolean;
  onDetails: () => void;
  onEdit: () => void;
  onToggleStatus: () => void;
  onStock: (kind: StockKind) => void;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-3 rounded-xl border bg-card p-4",
        !item.isActive && "opacity-70",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <button
            type="button"
            onClick={onDetails}
            className="truncate text-left font-medium hover:underline"
          >
            {item.name}
          </button>
          <p className="mt-0.5 truncate text-xs text-muted-foreground">
            {item.category}
            {item.sku ? ` · ${item.sku}` : ""}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {!item.isActive ? (
            <Badge variant="outline" className="text-muted-foreground">
              Inactive
            </Badge>
          ) : item.outOfStock ? (
            <Badge className="border-rose-200 bg-rose-50 text-rose-700">
              Out of stock
            </Badge>
          ) : item.lowStock ? (
            <Badge className="border-amber-200 bg-amber-50 text-amber-800">
              Low stock
            </Badge>
          ) : (
            <Badge className="border-emerald-200 bg-emerald-50 text-emerald-700">
              In stock
            </Badge>
          )}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 rounded-lg bg-muted/40 px-3 py-2 text-sm">
        <div>
          <p className="text-xs text-muted-foreground">Current</p>
          <p className="font-semibold tabular-nums">
            {formatQty(item.currentQuantity, item.unit)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Reorder at</p>
          <p className="tabular-nums">
            {formatQty(item.reorderLevel, item.unit)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Cost / unit</p>
          <p className="tabular-nums">
            {item.unitCost === null ? "—" : formatMoney(item.unitCost, currency)}
          </p>
        </div>
        <div>
          <p className="text-xs text-muted-foreground">Value</p>
          <p className="tabular-nums">
            {item.valuePaise === null
              ? "—"
              : formatMoney(item.valuePaise, currency)}
          </p>
        </div>
      </div>

      {item.isActive ? (
        <div className="flex flex-wrap gap-1.5">
          <Button size="xs" variant="outline" onClick={() => onStock("in")}>
            <ArrowDownRight className="size-3.5" aria-hidden />
            Stock in
          </Button>
          <Button size="xs" variant="outline" onClick={() => onStock("out")}>
            <ArrowUpRight className="size-3.5" aria-hidden />
            Stock out
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onStock("adjust")}>
            Adjust
          </Button>
          <Button size="xs" variant="ghost" onClick={() => onStock("wastage")}>
            Wastage
          </Button>
        </div>
      ) : null}

      <div className="flex items-center justify-between border-t pt-2">
        <Button size="xs" variant="ghost" onClick={onEdit}>
          <Pencil className="size-3.5" aria-hidden />
          Edit
        </Button>
        <Button
          size="xs"
          variant="ghost"
          onClick={onToggleStatus}
          disabled={busy}
        >
          {busy && <Loader2 className="size-3.5 animate-spin" aria-hidden />}
          {item.isActive ? "Deactivate" : "Reactivate"}
        </Button>
      </div>
    </div>
  );
}

function ItemDialog({
  mode,
  item,
  currency,
  categories,
  onClose,
  onSaved,
}: {
  mode: "create" | "edit";
  item?: InventoryItem;
  currency: string;
  categories: string[];
  onClose: () => void;
  onSaved: () => void;
}) {
  const [name, setName] = useState(item?.name ?? "");
  const [sku, setSku] = useState(item?.sku ?? "");
  const [category, setCategory] = useState(item?.category ?? "");
  const [unit, setUnit] = useState<InventoryUnit>(
    (item?.unit as InventoryUnit) ?? "kg",
  );
  const [reorderLevel, setReorderLevel] = useState(item?.reorderLevel ?? "0");
  const [unitCost, setUnitCost] = useState(
    item?.unitCost != null ? String(item.unitCost / 100) : "",
  );
  const [opening, setOpening] = useState("");
  const [saving, setSaving] = useState(false);

  async function submit() {
    if (!name.trim()) return toast.error("Give the item a name.");
    if (!category.trim()) return toast.error("Choose or type a category.");

    let reorder = "0.000";
    try {
      const scaled = parseQuantity(reorderLevel || "0", "Reorder level");
      if (scaled < 0n) return toast.error("Reorder level cannot be negative.");
      reorder = (reorderLevel || "0").trim();
    } catch (error) {
      return toast.error(
        error instanceof Error ? error.message : "Invalid reorder level.",
      );
    }

    let unitCostPaise: number | null = null;
    if (unitCost.trim()) {
      const value = Number(unitCost);
      if (!Number.isFinite(value) || value < 0)
        return toast.error("Purchase cost must be zero or more.");
      unitCostPaise = Math.round(value * 100);
    }

    if (mode === "create" && opening.trim()) {
      try {
        const scaled = parseQuantity(opening, "Opening quantity");
        if (scaled < 0n)
          return toast.error("Opening quantity cannot be negative.");
      } catch (error) {
        return toast.error(
          error instanceof Error ? error.message : "Invalid opening quantity.",
        );
      }
    }

    setSaving(true);
    try {
      const payload = {
        name: name.trim(),
        sku: sku.trim() || null,
        category: category.trim(),
        unit,
        reorderLevel: reorder,
        unitCost: unitCostPaise,
      };

      if (mode === "create") {
        const { item: created } = await apiFetch<{ item: InventoryItem }>(
          "/api/inventory/items",
          {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify(payload),
          },
        );
        if (opening.trim()) {
          try {
            await apiFetch(`/api/inventory/stock/in`, {
              method: "POST",
              headers: {
                "content-type": "application/json",
                "idempotency-key": newIdempotencyKey(),
              },
              body: JSON.stringify({
                inventoryItemId: created.id,
                quantity: opening.trim(),
                unit,
                reason: "Opening stock",
              }),
            });
          } catch (error) {
            toast.error(
              `Item created, but opening stock failed: ${
                error instanceof Error ? error.message : "unknown error"
              }`,
            );
          }
        }
        toast.success("Item added.");
      } else if (item) {
        await apiFetch(`/api/inventory/items/${item.id}`, {
          method: "PATCH",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        toast.success("Item updated.");
      }
      onSaved();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not save the item.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{mode === "create" ? "Add item" : "Edit item"}</DialogTitle>
          <DialogDescription>
            {mode === "create"
              ? "Add a stock item. Stock is always managed manually."
              : "Update item details. Change stock through the stock actions."}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1">
          <div className="grid gap-1.5">
            <Label htmlFor="inv-name">Item name</Label>
            <Input
              id="inv-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Paneer"
              maxLength={120}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="inv-sku">SKU (optional)</Label>
              <Input
                id="inv-sku"
                value={sku}
                onChange={(e) => setSku(e.target.value)}
                placeholder="e.g. DAI-001"
                maxLength={64}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="inv-unit">Unit</Label>
              <Select
                value={unit}
                onValueChange={(v) => setUnit(v as InventoryUnit)}
              >
                <SelectTrigger id="inv-unit" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {INVENTORY_UNITS.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="inv-category">Category</Label>
            <Input
              id="inv-category"
              value={category}
              onChange={(e) => setCategory(e.target.value)}
              placeholder="Choose or type a category"
              list="inv-category-options"
              maxLength={80}
            />
            <datalist id="inv-category-options">
              {categories.map((c) => (
                <option key={c} value={c} />
              ))}
            </datalist>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="inv-reorder">Reorder level ({unit})</Label>
              <Input
                id="inv-reorder"
                value={reorderLevel}
                onChange={(e) => setReorderLevel(e.target.value)}
                inputMode="decimal"
                placeholder="0.000"
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="inv-cost">Purchase cost / unit ({currency})</Label>
              <Input
                id="inv-cost"
                value={unitCost}
                onChange={(e) => setUnitCost(e.target.value)}
                inputMode="decimal"
                placeholder="Optional"
              />
            </div>
          </div>

          {mode === "create" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="inv-opening">
                Opening quantity ({unit}, optional)
              </Label>
              <Input
                id="inv-opening"
                value={opening}
                onChange={(e) => setOpening(e.target.value)}
                inputMode="decimal"
                placeholder="0.000"
              />
              <p className="text-xs text-muted-foreground">
                Recorded as an initial Stock In. Leave blank to start at zero.
              </p>
            </div>
          ) : (
            item && (
              <div className="rounded-lg border bg-muted/40 px-3 py-2 text-sm">
                <span className="text-muted-foreground">Current quantity: </span>
                <span className="font-semibold tabular-nums">
                  {formatQty(item.currentQuantity, item.unit)}
                </span>
                <span className="text-muted-foreground">
                  {" "}
                  — change this with Stock In / Out / Adjustment.
                </span>
              </div>
            )
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            className="bg-brand text-brand-foreground hover:bg-brand/90"
            onClick={submit}
            disabled={saving}
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            {mode === "create" ? "Add item" : "Save changes"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function compatibleUnits(base: string): InventoryUnit[] {
  const unit = base as InventoryUnit;
  return INVENTORY_UNITS.filter(
    (u) => u === unit || isCompatibleUnit(u, unit),
  );
}

function StockDialog({
  kind,
  item,
  onClose,
  onDone,
}: {
  kind: StockKind;
  item: InventoryItem;
  onClose: () => void;
  onDone: () => void;
}) {
  const units = compatibleUnits(item.unit);
  const [quantity, setQuantity] = useState("");
  const [unit, setUnit] = useState<InventoryUnit>((item.unit as InventoryUnit) ?? "kg");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [purchaseDate, setPurchaseDate] = useState(istToday());
  const [saving, setSaving] = useState(false);
  const [idemKey] = useState(newIdempotencyKey);

  const title =
    kind === "in"
      ? "Stock in"
      : kind === "out"
        ? "Stock out"
        : kind === "adjust"
          ? "Adjustment"
          : "Wastage";

  async function submit() {
    let scaled;
    try {
      scaled = parseQuantity(quantity || "0", "Quantity");
    } catch (error) {
      return toast.error(
        error instanceof Error ? error.message : "Invalid quantity.",
      );
    }
    if (kind === "adjust") {
      if (scaled === 0n) return toast.error("Adjustment cannot be zero.");
      if (!reason.trim()) return toast.error("Enter a reason for the adjustment.");
    } else {
      if (scaled <= 0n) return toast.error("Quantity must be greater than zero.");
    }
    if (kind === "out" && !reason)
      return toast.error("Choose a reason for the stock out.");

    setSaving(true);
    try {
      const body: Record<string, unknown> = {
        inventoryItemId: item.id,
        quantity: quantity.trim(),
        unit,
        reason: reason.trim() || null,
        note: note.trim() || null,
      };
      if (kind === "in") body.purchaseDate = purchaseDate;

      const result = await apiFetch<{ duplicate: boolean }>(
        `/api/inventory/stock/${kind}`,
        {
          method: "POST",
          headers: {
            "content-type": "application/json",
            "idempotency-key": idemKey,
          },
          body: JSON.stringify(body),
        },
      );
      toast.success(
        result.duplicate ? "Already recorded — no duplicate added." : `${title} recorded.`,
      );
      onDone();
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not record the stock.",
      );
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            {item.name} · current {formatQty(item.currentQuantity, item.unit)}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4 py-1">
          <div className="grid grid-cols-[1fr_auto] gap-2">
            <div className="grid gap-1.5">
              <Label htmlFor="stock-qty">
                Quantity {kind === "adjust" ? "(signed)" : ""}
              </Label>
              <Input
                id="stock-qty"
                value={quantity}
                onChange={(e) => setQuantity(e.target.value)}
                inputMode="decimal"
                placeholder={kind === "adjust" ? "e.g. 5 or -5" : "0.000"}
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="stock-unit">Unit</Label>
              <Select
                value={unit}
                onValueChange={(v) => setUnit(v as InventoryUnit)}
              >
                <SelectTrigger id="stock-unit" className="w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {units.map((u) => (
                    <SelectItem key={u} value={u}>
                      {u}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {kind === "in" && (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-date">Purchase date</Label>
              <Input
                id="stock-date"
                type="date"
                value={purchaseDate}
                onChange={(e) => setPurchaseDate(e.target.value)}
              />
            </div>
          )}

          {kind === "out" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-reason">Reason</Label>
              <Select value={reason} onValueChange={setReason}>
                <SelectTrigger id="stock-reason" className="w-full">
                  <SelectValue placeholder="Choose a reason" />
                </SelectTrigger>
                <SelectContent>
                  {STOCK_OUT_REASONS.map((r) => (
                    <SelectItem key={r} value={r}>
                      {r}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          ) : kind === "adjust" ? (
            <div className="grid gap-1.5">
              <Label htmlFor="stock-reason">Reason</Label>
              <Input
                id="stock-reason"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                placeholder="Why is stock being adjusted?"
                maxLength={120}
              />
            </div>
          ) : null}

          <div className="grid gap-1.5">
            <Label htmlFor="stock-note">Note (optional)</Label>
            <Textarea
              id="stock-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add any details"
              maxLength={500}
              rows={2}
            />
          </div>

          {kind === "adjust" && (
            <p className="text-xs text-muted-foreground">
              Positive increases stock, negative reduces it. Stock can never go
              below zero.
            </p>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            className="bg-brand text-brand-foreground hover:bg-brand/90"
            onClick={submit}
            disabled={saving}
          >
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden />}
            Record
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ItemDetailsDialog({
  item,
  currency,
  onClose,
  onStock,
}: {
  item: InventoryItem;
  currency: string;
  onClose: () => void;
  onStock: (kind: StockKind) => void;
}) {
  const [movements, setMovements] = useState<Movement[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    apiFetch<{ movements: Movement[] }>(
      `/api/inventory/movements?itemId=${item.id}&pageSize=10`,
    )
      .then((res) => {
        if (!cancelled) setMovements(res.movements);
      })
      .catch(() => {
        if (!cancelled) setMovements([]);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [item.id]);

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{item.name}</DialogTitle>
          <DialogDescription>
            {item.category}
            {item.sku ? ` · ${item.sku}` : ""}
          </DialogDescription>
        </DialogHeader>

        <div className="grid grid-cols-2 gap-3 text-sm">
          <Detail label="Current quantity">
            {formatQty(item.currentQuantity, item.unit)}
          </Detail>
          <Detail label="Reorder level">
            {formatQty(item.reorderLevel, item.unit)}
          </Detail>
          <Detail label="Cost / unit">
            {item.unitCost === null ? "—" : formatMoney(item.unitCost, currency)}
          </Detail>
          <Detail label="Stock value">
            {item.valuePaise === null ? "—" : formatMoney(item.valuePaise, currency)}
          </Detail>
          <Detail label="Status">
            {item.isActive ? "Active" : "Inactive"}
          </Detail>
          <Detail label="Low / out">
            {item.outOfStock ? "Out of stock" : item.lowStock ? "Low" : "OK"}
          </Detail>
        </div>

        <div>
          <p className="mb-2 text-sm font-medium">Recent movements</p>
          {loading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" aria-hidden />
              Loading…
            </div>
          ) : movements.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No stock movements yet.
            </p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {movements.map((movement) => (
                <li
                  key={movement.id}
                  className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                >
                  <div className="min-w-0">
                    <Badge
                      variant="outline"
                      className={cn("mb-1", MOVEMENT_TONE[movement.type])}
                    >
                      {MOVEMENT_LABEL[movement.type]}
                    </Badge>
                    <p className="truncate text-xs text-muted-foreground">
                      {movement.reason}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium tabular-nums">
                      {formatQty(movement.quantity, movement.unit)}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(movement.createdAt).toLocaleString("en-IN", {
                        day: "2-digit",
                        month: "short",
                        hour: "2-digit",
                        minute: "2-digit",
                      })}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {item.isActive && (
          <DialogFooter className="flex-wrap gap-2">
            <Button size="sm" variant="outline" onClick={() => onStock("in")}>
              Stock in
            </Button>
            <Button size="sm" variant="outline" onClick={() => onStock("out")}>
              Stock out
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onStock("adjust")}>
              Adjust
            </Button>
            <Button size="sm" variant="ghost" onClick={() => onStock("wastage")}>
              Wastage
            </Button>
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border bg-muted/40 px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className="mt-0.5 font-medium tabular-nums">{children}</p>
    </div>
  );
}

function HistoryTab({ items }: { items: InventoryItem[] }) {
  const [itemId, setItemId] = useState("all");
  const [type, setType] = useState("all");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [page, setPage] = useState(1);
  const [data, setData] = useState<{
    movements: Movement[];
    total: number;
    totalPages: number;
  }>({ movements: [], total: 0, totalPages: 1 });
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (itemId !== "all") params.set("itemId", itemId);
      if (type !== "all") params.set("type", type);
      if (from) params.set("from", from);
      if (to) params.set("to", to);
      params.set("page", String(page));
      params.set("pageSize", "25");
      const res = await apiFetch<{
        movements: Movement[];
        total: number;
        totalPages: number;
      }>(`/api/inventory/movements?${params.toString()}`);
      setData(res);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Could not load history.",
      );
    } finally {
      setLoading(false);
    }
  }, [itemId, type, from, to, page]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="space-y-4">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
        <Select
          value={itemId}
          onValueChange={(v) => {
            setItemId(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="h-10">
            <SelectValue placeholder="All items" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All items</SelectItem>
            {items.map((item) => (
              <SelectItem key={item.id} value={item.id}>
                {item.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={type}
          onValueChange={(v) => {
            setType(v);
            setPage(1);
          }}
        >
          <SelectTrigger className="h-10">
            <SelectValue placeholder="All types" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All types</SelectItem>
            <SelectItem value="in">Stock In</SelectItem>
            <SelectItem value="out">Stock Out</SelectItem>
            <SelectItem value="adjust">Adjustment</SelectItem>
            <SelectItem value="waste">Wastage</SelectItem>
          </SelectContent>
        </Select>
        <Input
          type="date"
          value={from}
          onChange={(e) => {
            setFrom(e.target.value);
            setPage(1);
          }}
          className="h-10"
          aria-label="From date"
        />
        <Input
          type="date"
          value={to}
          onChange={(e) => {
            setTo(e.target.value);
            setPage(1);
          }}
          className="h-10"
          aria-label="To date"
        />
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Loading history…
        </div>
      ) : data.movements.length === 0 ? (
        <EmptyState
          title="No stock movements"
          description="Stock In, Stock Out, Adjustments and Wastage will appear here."
        />
      ) : (
        <>
          <MovementsTable movements={data.movements} />
          <div className="flex items-center justify-between text-sm">
            <p className="text-muted-foreground">
              {data.total} movement{data.total === 1 ? "" : "s"}
            </p>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                Previous
              </Button>
              <span className="tabular-nums text-muted-foreground">
                {page} / {data.totalPages}
              </span>
              <Button
                size="sm"
                variant="outline"
                disabled={page >= data.totalPages}
                onClick={() => setPage((p) => p + 1)}
              >
                Next
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MovementsTable({ movements }: { movements: Movement[] }) {
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">Quantity</TableHead>
            <TableHead>Date &amp; time</TableHead>
            <TableHead>Reason</TableHead>
            <TableHead>Note</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {movements.map((movement) => (
            <TableRow key={movement.id}>
              <TableCell className="font-medium">{movement.itemName}</TableCell>
              <TableCell>
                <Badge
                  variant="outline"
                  className={cn(MOVEMENT_TONE[movement.type])}
                >
                  {MOVEMENT_LABEL[movement.type]}
                </Badge>
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatQty(movement.quantity, movement.unit)}
              </TableCell>
              <TableCell className="whitespace-nowrap text-sm text-muted-foreground">
                {new Date(movement.createdAt).toLocaleString("en-IN", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                  hour: "2-digit",
                  minute: "2-digit",
                })}
              </TableCell>
              <TableCell className="text-sm">{movement.reason}</TableCell>
              <TableCell className="max-w-[200px] truncate text-sm text-muted-foreground">
                {movement.note ?? "—"}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

function ItemsTable({
  items,
  currency,
  showValue = true,
}: {
  items: InventoryItem[];
  currency: string;
  showValue?: boolean;
}) {
  if (items.length === 0) {
    return (
      <EmptyState
        title="Nothing to show"
        description="No items match this report right now."
      />
    );
  }
  return (
    <div className="overflow-x-auto rounded-xl border bg-card">
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Item</TableHead>
            <TableHead>Category</TableHead>
            <TableHead className="text-right">Current</TableHead>
            <TableHead className="text-right">Reorder</TableHead>
            <TableHead className="text-right">Cost / unit</TableHead>
            {showValue && <TableHead className="text-right">Value</TableHead>}
          </TableRow>
        </TableHeader>
        <TableBody>
          {items.map((item) => (
            <TableRow key={item.id}>
              <TableCell className="font-medium">{item.name}</TableCell>
              <TableCell className="text-sm text-muted-foreground">
                {item.category}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {formatQty(item.currentQuantity, item.unit)}
              </TableCell>
              <TableCell className="text-right tabular-nums text-muted-foreground">
                {formatQty(item.reorderLevel, item.unit)}
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {item.unitCost === null
                  ? "—"
                  : formatMoney(item.unitCost, currency)}
              </TableCell>
              {showValue && (
                <TableCell className="text-right tabular-nums">
                  {item.valuePaise === null
                    ? "—"
                    : formatMoney(item.valuePaise, currency)}
                </TableCell>
              )}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}

type ReportKey =
  | "current-stock"
  | "low-stock"
  | "out-of-stock"
  | "stock-in-out"
  | "wastage"
  | "valuation";

const REPORTS: { key: ReportKey; label: string; icon: typeof Package }[] = [
  { key: "current-stock", label: "Current stock", icon: Package },
  { key: "low-stock", label: "Low stock", icon: AlertTriangle },
  { key: "out-of-stock", label: "Out of stock", icon: PackageX },
  { key: "stock-in-out", label: "Stock In / Out", icon: ClipboardList },
  { key: "wastage", label: "Wastage", icon: PackageX },
  { key: "valuation", label: "Valuation", icon: Wallet },
];

function ReportsTab({
  items,
  currency,
}: {
  items: InventoryItem[];
  currency: string;
}) {
  const [report, setReport] = useState<ReportKey>("current-stock");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [itemsData, setItemsData] = useState<InventoryItem[]>([]);
  const [movementsData, setMovementsData] = useState<Movement[]>([]);
  const [valuation, setValuation] = useState<{
    totalPaise: number;
    itemsWithCost: number;
    itemsMissingCost: number;
    incomplete: boolean;
  } | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setItemsData([]);
    setMovementsData([]);
    setValuation(null);

    apiFetch<{
      items?: InventoryItem[];
      movements?: Movement[];
      valuation?: typeof valuation;
    }>(`/api/inventory/reports/${report}?pageSize=100`)
      .then((res) => {
        if (cancelled) return;
        if (res.items) setItemsData(res.items);
        if (res.movements) setMovementsData(res.movements);
        if (res.valuation) setValuation(res.valuation);
      })
      .catch((err) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : "Could not load report.");
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [report]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {REPORTS.map(({ key, label, icon: Icon }) => (
          <Button
            key={key}
            size="sm"
            variant={report === key ? "default" : "outline"}
            className={report === key ? "bg-brand text-brand-foreground hover:bg-brand/90" : ""}
            onClick={() => setReport(key)}
          >
            <Icon className="size-4" aria-hidden />
            {label}
          </Button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 py-8 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden />
          Building report…
        </div>
      ) : error ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-700">
          {error}
        </div>
      ) : report === "valuation" && valuation ? (
        <div className="rounded-xl border bg-card p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <p className="text-sm text-muted-foreground">Total stock value</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {formatMoney(valuation.totalPaise, currency)}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Items priced</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {valuation.itemsWithCost}
              </p>
            </div>
            <div>
              <p className="text-sm text-muted-foreground">Missing cost</p>
              <p className="mt-1 text-2xl font-semibold tabular-nums">
                {valuation.itemsMissingCost}
              </p>
            </div>
          </div>
          {valuation.incomplete && (
            <p className="mt-4 flex items-center gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <AlertTriangle className="size-4 shrink-0" aria-hidden />
              Valuation is incomplete — {valuation.itemsMissingCost} item
              {valuation.itemsMissingCost === 1 ? "" : "s"} have no purchase cost
              and are excluded from the total (not counted as ₹0).
            </p>
          )}
        </div>
      ) : report === "stock-in-out" || report === "wastage" ? (
        movementsData.length === 0 ? (
          <EmptyState
            title="Nothing to show"
            description="No movements recorded for this report yet."
          />
        ) : (
          <MovementsTable movements={movementsData} />
        )
      ) : (
        <ItemsTable
          items={
            report === "low-stock"
              ? itemsData.filter((i) => i.lowStock)
              : report === "out-of-stock"
                ? itemsData.filter((i) => i.outOfStock)
                : itemsData
          }
          currency={currency}
        />
      )}

      {report === "current-stock" && !loading && !error && (
        <p className="text-xs text-muted-foreground">
          {items.filter((i) => i.isActive).length} active item
          {items.filter((i) => i.isActive).length === 1 ? "" : "s"} in stock.
        </p>
      )}
    </div>
  );
}
