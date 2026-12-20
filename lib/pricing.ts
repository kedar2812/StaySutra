import { inr } from "./utils";

/**
 * How a stay's price is said, everywhere it is said.
 *
 * Groups decide per head. "₹24,999 a night" stops a group of ten scrolling;
 * "about ₹2,500 each" is the same number put the way they will split it —
 * plain arithmetic on the published price, never a discount or an invention.
 */
export interface PriceLine {
  /** "From", or something narrower such as "Weekends". */
  label: string;
  amount: string;
  /** "≈ ₹2,500 per guest for 10", or null when no group size is set. */
  perHead: string | null;
  /** "≈ ₹2,500 each" — for tight spaces like the mobile bar. */
  perHeadShort: string | null;
}

export function priceLine(p: {
  startingPrice: number | null;
  priceLabel?: string | null;
  priceGroupSize?: number | null;
}): PriceLine | null {
  if (p.startingPrice === null) return null;
  const group = p.priceGroupSize && p.priceGroupSize > 1 ? p.priceGroupSize : null;
  const each = group ? inr(Math.round(p.startingPrice / group / 50) * 50) : null;
  return {
    label: p.priceLabel?.trim() || "From",
    amount: inr(p.startingPrice),
    perHead: each ? `≈ ${each} per guest for ${group}` : null,
    perHeadShort: each ? `≈ ${each} each, for ${group}` : null,
  };
}

/**
 * The price of each kind of night, for a stay that charges by the day of the
 * week. Empty when every night costs the same. Nights are named by the evening
 * you arrive, so "Sunday" is Sunday night.
 */
export function nightRates(p: {
  startingPrice: number | null;
  sundayPrice?: number | null;
  weekendPrice?: number | null;
}): { nights: string; amount: string }[] {
  const { startingPrice: base, sundayPrice: sunday, weekendPrice: weekend } = p;
  if (base === null || (!sunday && !weekend)) return [];
  const rows = [{ nights: !sunday ? "Sunday to Thursday" : !weekend ? "Monday to Saturday" : "Monday to Thursday", amount: inr(base) }];
  if (weekend) rows.push({ nights: "Friday and Saturday", amount: inr(weekend) });
  if (sunday) rows.push({ nights: "Sunday", amount: inr(sunday) });
  return rows;
}

/** What sits on top of the nightly price. */
export function priceExtras(p: {
  startingPrice: number | null;
  priceGroupSize?: number | null;
  extraGuestFee?: number | null;
  securityDeposit?: number | null;
}): { label: string; amount: string }[] {
  if (p.startingPrice === null) return [];
  const rows: { label: string; amount: string }[] = [];
  if (p.extraGuestFee)
    rows.push({ label: p.priceGroupSize ? `Each guest after ${p.priceGroupSize}` : "Each extra guest", amount: inr(p.extraGuestFee) });
  if (p.securityDeposit) rows.push({ label: "Security deposit", amount: inr(p.securityDeposit) });
  return rows;
}
