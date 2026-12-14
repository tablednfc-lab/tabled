export const ORDER_TYPES = [
  "dine-in",
  "takeaway",
  "delivery",
  "room-service",
] as const;

export type OrderType = (typeof ORDER_TYPES)[number];

export const ORDER_TYPE_META: Record<
  OrderType,
  { label: string; short: string; className: string }
> = {
  "dine-in": {
    label: "Dine-in",
    short: "DINE-IN",
    className: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  takeaway: {
    label: "Takeaway",
    short: "TAKEAWAY",
    className: "bg-amber-100 text-amber-900 border-amber-200",
  },
  delivery: {
    label: "Delivery",
    short: "DELIVERY",
    className: "bg-blue-100 text-blue-900 border-blue-200",
  },
  "room-service": {
    label: "Room service",
    short: "ROOM",
    className: "bg-violet-100 text-violet-900 border-violet-200",
  },
};

export function isOrderType(value: string | null): value is OrderType {
  return (
    value === "dine-in" ||
    value === "takeaway" ||
    value === "delivery" ||
    value === "room-service"
  );
}

export function orderTypeLabel(value: string | null): string {
  return isOrderType(value) ? ORDER_TYPE_META[value].label : "Dine-in";
}
