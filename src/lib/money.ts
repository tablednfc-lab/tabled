export function formatMoney(minorUnits: number, currency = "INR") {
  const amount = minorUnits / 100;
  try {
    return new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency,
      minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
      maximumFractionDigits: 2,
    }).format(amount);
  } catch {
    return `${currency} ${amount.toFixed(2)}`;
  }
}

export function formatMoneyPlain(minorUnits: number) {
  return (minorUnits / 100).toFixed(2);
}

export function parseMoneyToMinor(value: string | number) {
  const numeric =
    typeof value === "number" ? value : Number.parseFloat(value.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(numeric) || numeric < 0) return null;
  return Math.round(numeric * 100);
}
