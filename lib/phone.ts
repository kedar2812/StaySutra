/**
 * Phone numbers as people type them: "98765 43210", "098765-43210",
 * "+91 98765 43210", or a guest's number from abroad starting with +.
 */

/** Ten digits for an Indian mobile, "+44…" for anywhere else, null when it is neither. */
export function cleanPhone(typed: string): string | null {
  const s = typed.replace(/[\s().\-\u2011\u2013]/g, "").replace(/^00/, "+");
  const indian = /^(?:\+?91|0)?([6-9]\d{9})$/.exec(s);
  if (indian) return indian[1]!;
  return /^\+(?!91)[1-9]\d{7,14}$/.test(s) ? s : null;
}

export const PHONE_HINT = "Enter a 10-digit mobile number, or start with + for another country";

/** What wa.me wants: the full international number, digits only. */
export function waDigits(phone: string): string {
  const digits = phone.replace(/\D/g, "");
  return digits.length === 10 ? `91${digits}` : digits.replace(/^0+/, "");
}
