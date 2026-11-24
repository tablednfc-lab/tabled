export const ORDER_STATUSES = [
  "pending",
  "preparing",
  "served",
  "completed",
  "cancelled",
] as const;

export type OrderStatus = (typeof ORDER_STATUSES)[number];

export const STATUS_META: Record<
  OrderStatus,
  { label: string; description: string; className: string; dot: string }
> = {
  pending: {
    label: "New",
    description: "Waiting for the kitchen to accept",
    className: "bg-amber-100 text-amber-900 border-amber-200",
    dot: "bg-amber-500",
  },
  preparing: {
    label: "Preparing",
    description: "The kitchen is working on it",
    className: "bg-blue-100 text-blue-900 border-blue-200",
    dot: "bg-blue-500",
  },
  served: {
    label: "Served",
    description: "Delivered to the table",
    className: "bg-emerald-100 text-emerald-900 border-emerald-200",
    dot: "bg-emerald-500",
  },
  completed: {
    label: "Completed",
    description: "Paid and closed",
    className: "bg-zinc-100 text-zinc-700 border-zinc-200",
    dot: "bg-zinc-400",
  },
  cancelled: {
    label: "Cancelled",
    description: "Order was cancelled",
    className: "bg-rose-100 text-rose-900 border-rose-200",
    dot: "bg-rose-500",
  },
};

export const NEXT_STATUS: Partial<Record<OrderStatus, OrderStatus>> = {
  pending: "preparing",
  preparing: "served",
  served: "completed",
};

export const NEXT_STATUS_LABEL: Partial<Record<OrderStatus, string>> = {
  pending: "Accept order",
  preparing: "Mark served",
  served: "Complete",
};

export function isOrderStatus(value: string): value is OrderStatus {
  return (ORDER_STATUSES as readonly string[]).includes(value);
}
