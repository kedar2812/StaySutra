export const MIN_PASSWORD = 12;

const COMMON = /^(?:password|passw0rd|qwerty|letmein|welcome|iloveyou|admin|staysutra|india|1234|abcd)[\W\d_]*(?:password|admin|staysutra|1234)?[\W\d_]*$/i;

/** Why a password would be among a guesser's first tries, or null if it would not. */
export function passwordProblem(password: string, personal: string[]): string | null {
  if (password.length > 200) return "That is longer than we can store.";
  if (COMMON.test(password) || new Set(password).size < 5) return "That one is too easy to guess. Try three or four unrelated words.";
  const lower = password.toLowerCase();
  const own = personal.flatMap((p) => p.toLowerCase().split(/[^a-z0-9]+/)).filter((w) => w.length >= 5);
  if (own.some((w) => lower.startsWith(w) && password.length - w.length < 6)) return "Leave your name and email out of it.";
  return null;
}
