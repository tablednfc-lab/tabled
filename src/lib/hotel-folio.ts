export type FolioChargeLike = {
  amount: number;
  isPaid: boolean;
  kind?: string;
};

export type FolioSummary = {
  total: number;
  paid: number;
  balance: number;
  foodTotal: number;
  serviceTotal: number;
  chargeCount: number;
};

/**
 * Pure folio maths over a stay's charges. All amounts are minor units (paise).
 * Free services never reach the folio, so `serviceTotal` only reflects paid
 * services. `balance` is what the guest still owes.
 */
export function summarizeFolio(charges: FolioChargeLike[]): FolioSummary {
  let total = 0;
  let paid = 0;
  let foodTotal = 0;
  let serviceTotal = 0;

  for (const charge of charges) {
    const amount = Number.isFinite(charge.amount) ? charge.amount : 0;
    total += amount;
    if (charge.isPaid) paid += amount;
    if (charge.kind === "food") foodTotal += amount;
    else if (charge.kind === "service") serviceTotal += amount;
  }

  return {
    total,
    paid,
    balance: total - paid,
    foodTotal,
    serviceTotal,
    chargeCount: charges.length,
  };
}

/**
 * Line total for a quantity-priced charge. Guards against negative/NaN inputs.
 */
export function folioLineAmount(unitAmount: number, quantity: number): number {
  const unit = Number.isFinite(unitAmount) ? Math.max(0, Math.round(unitAmount)) : 0;
  const qty = Number.isFinite(quantity) ? Math.max(1, Math.floor(quantity)) : 1;
  return unit * qty;
}

/**
 * Whether a folio can be settled/checked out: nothing outstanding. A stay with
 * no charges (balance 0) is trivially settleable.
 */
export function isFolioSettled(charges: FolioChargeLike[]): boolean {
  return summarizeFolio(charges).balance === 0;
}
