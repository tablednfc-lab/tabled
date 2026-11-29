export const PAYMENT_METHODS = ["cash", "online"] as const;

export type PaymentMethod = (typeof PAYMENT_METHODS)[number];

export const PAYMENT_META: Record<
  PaymentMethod,
  { label: string; short: string; description: string; className: string }
> = {
  cash: {
    label: "Cash",
    short: "Cash",
    description: "Paid in cash at the table",
    className: "bg-emerald-100 text-emerald-900 border-emerald-200",
  },
  online: {
    label: "Online",
    short: "Online",
    description: "Paid online (UPI / card)",
    className: "bg-blue-100 text-blue-900 border-blue-200",
  },
};

export function isPaymentMethod(value: string | null): value is PaymentMethod {
  return value === "cash" || value === "online";
}
