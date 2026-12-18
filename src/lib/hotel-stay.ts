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
