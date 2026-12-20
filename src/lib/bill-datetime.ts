/**
 * Business timezone used on printed bills and KOTs. India does not observe DST,
 * so a fixed IANA zone is safe and keeps server-rendered receipts identical to
 * the owner's wall clock regardless of where the server runs.
 */
export const BUSINESS_TIME_ZONE = "Asia/Kolkata";

/**
 * Formats a stored timestamp as "20 Dec, 06:04 PM" in the business timezone.
 * Input must be the original timestamp (bill creation or payment recording),
 * never the time of printing. Returns an empty string for missing/invalid
 * values so a receipt degrades cleanly instead of printing "Invalid Date".
 */
export function formatBillDateTime(
  value: string | Date | null | undefined,
  timeZone: string = BUSINESS_TIME_ZONE,
): string {
  if (!value) return "";
  const when = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(when.getTime())) return "";

  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(when);
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";

  const day = part("day");
  const month = part("month");
  const minute = part("minute");
  let hour = Number.parseInt(part("hour"), 10);
  if (!Number.isFinite(hour)) hour = 0;
  const period = hour >= 12 ? "PM" : "AM";
  hour = hour % 12;
  if (hour === 0) hour = 12;

  return `${day} ${month}, ${String(hour).padStart(2, "0")}:${minute} ${period}`;
}
