const DAY_MS = 24 * 60 * 60 * 1000;

/** Maximum nights a single check-in or extension may cover. */
export const MAX_STAY_NIGHTS = 365;

/**
 * Number of billable nights between two instants, rounded up to whole nights.
 * A same-day or sub-24-hour stay still counts as one night. Returns 0 for
 * invalid or non-positive ranges so callers can reject them.
 */
export function nightsBetween(
  checkIn: Date | string | number,
  checkOut: Date | string | number,
): number {
  const start = new Date(checkIn).getTime();
  const end = new Date(checkOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return 0;
  return Math.max(1, Math.ceil((end - start) / DAY_MS));
}

/** Whole-rupee-safe paise total for a stay's room rent. */
export function roomRentTotal(ratePerNight: number, nights: number): number {
  const rate = Number.isFinite(ratePerNight)
    ? Math.max(0, Math.round(ratePerNight))
    : 0;
  const count = Number.isFinite(nights) ? Math.max(0, Math.floor(nights)) : 0;
  return rate * count;
}

export type AdvanceSplit = {
  paid: number;
  due: number;
};

/**
 * Split a room-rent total into the advance-paid part and the part still due.
 * The advance is clamped to the total; callers should validate before saving.
 */
export function splitAdvance(rentTotal: number, advance: number): AdvanceSplit {
  const total = Number.isFinite(rentTotal) ? Math.max(0, Math.round(rentTotal)) : 0;
  const paid = Number.isFinite(advance)
    ? Math.min(total, Math.max(0, Math.round(advance)))
    : 0;
  return { paid, due: total - paid };
}

/**
 * Additional billable nights when moving an expected checkout later. Returns 0
 * when the new checkout is not actually later than the current one.
 */
export function additionalNightsForExtension(
  currentCheckOut: Date | string | number,
  newCheckOut: Date | string | number,
): number {
  return nightsBetween(currentCheckOut, newCheckOut);
}

/** Human-readable rent line used on the folio and invoice. */
export function roomRentLabel(
  nights: number,
  ratePerNight: number,
  suffix?: string,
): string {
  const nightLabel = `${nights} ${nights === 1 ? "night" : "nights"}`;
  const rate = (ratePerNight / 100).toFixed(ratePerNight % 100 === 0 ? 0 : 2);
  return `Room rent · ${nightLabel} @ ₹${rate}${suffix ? ` ${suffix}` : ""}`;
}

export type StayWindowLike = {
  checkInAt: Date | string;
  expectedCheckOutAt: Date | string | null;
  closedAt: Date | string | null;
};

/**
 * End of the interval a stay occupies: the actual checkout once closed,
 * otherwise the expected checkout while still in-house, or open-ended (never
 * free) when no checkout was ever recorded.
 */
export function stayWindowEnd(stay: StayWindowLike): number {
  const source = stay.closedAt ?? stay.expectedCheckOutAt;
  const end = source ? new Date(source).getTime() : Number.POSITIVE_INFINITY;
  return Number.isFinite(end) ? end : Number.POSITIVE_INFINITY;
}

/**
 * Half-open interval overlap check used for room allotment. Two stays conflict
 * when one starts before the other ends. A stay without an expected checkout is
 * treated as occupying the room indefinitely.
 */
export function staysOverlap(
  firstStart: Date | string | number,
  firstEnd: Date | string | number,
  secondStart: Date | string | number,
  secondEnd: Date | string | number,
): boolean {
  const aStart = new Date(firstStart).getTime();
  const aEnd =
    firstEnd === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : new Date(firstEnd).getTime();
  const bStart = new Date(secondStart).getTime();
  const bEnd =
    secondEnd === Number.POSITIVE_INFINITY
      ? Number.POSITIVE_INFINITY
      : new Date(secondEnd).getTime();
  if (!Number.isFinite(aStart) || Number.isNaN(aEnd)) return false;
  if (!Number.isFinite(bStart) || Number.isNaN(bEnd)) return false;
  return aStart < bEnd && bStart < aEnd;
}

/**
 * Whether a set of stays leaves a room free for the requested window. Rooms are
 * only blocked by stays that actually overlap it, so a completed past stay does
 * not make the room unavailable forever.
 */
export function isRoomFreeForWindow(
  stays: StayWindowLike[],
  checkIn: Date | string | number,
  checkOut: Date | string | number,
): boolean {
  const start = new Date(checkIn).getTime();
  const end = new Date(checkOut).getTime();
  if (!Number.isFinite(start) || !Number.isFinite(end) || end <= start) return false;
  return stays.every(
    (stay) => !staysOverlap(new Date(stay.checkInAt), stayWindowEnd(stay), start, end),
  );
}

/**
 * Formats an instant for an `<input type="datetime-local">` value using the
 * browser's local timezone. Kept pure and client-safe so forms and previews
 * agree with what the owner sees.
 */
export function toDateTimeLocal(value: Date | string | number): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  const pad = (part: number) => String(part).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(
    date.getDate(),
  )}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Parses a datetime-local value, returning null when it is incomplete. */
export function fromDateTimeLocal(value: string): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}


