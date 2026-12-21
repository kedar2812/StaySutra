import { rm } from "node:fs/promises";
import { safePath } from "./storage";

/** The only shape a file an owner sent can have. Records can come from an imported backup, so this is checked every time. */
const KEY = /^submissions\/SP-[\d-]{4,20}\/(photos|documents)\/[a-f0-9]{16,64}(\.[a-z0-9]{1,5})?$/;

export function submissionFile(key: string): string | null {
  return KEY.test(key) ? safePath(key) : null;
}

export async function removeSubmissionFiles(refCode: string) {
  const dir = /^SP-[\d-]{4,20}$/.test(refCode) ? safePath(`submissions/${refCode}`) : null;
  if (dir) await rm(dir, { recursive: true, force: true });
}
