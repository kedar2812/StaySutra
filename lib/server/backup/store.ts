import { createHash } from "node:crypto";
import { createReadStream } from "node:fs";
import { mkdir, readdir, rm, stat, statfs } from "node:fs/promises";
import { join, normalize, sep } from "node:path";
import { safePath, UPLOAD_DIR } from "../storage";
import { UserError } from "../action";

/** Backups and half-uploaded imports, beside the uploads but never servable: only media/ is. */
export const BACKUP_DIR = join(UPLOAD_DIR, "private", "backups");
export const IMPORT_DIR = join(UPLOAD_DIR, "private", "imports");

/** Left free whatever happens, for the database beside it. */
const KEEP_FREE = 5 * 1024 ** 3;
const KEEP_FULL = 3;
const KEEP_SAFETY = 5;

const NAME = /^staysutra-(backup|before-import)-\d{4}-\d{2}-\d{2}-\d{6}(?:-\d+)?\.zip$/;
const IMPORT_ID = /^[a-z0-9]{16,40}$/;

export interface BackupFile {
  name: string;
  kind: "full" | "safety";
  bytes: number;
  at: string;
}

export function backupPath(name: string): string {
  if (!NAME.test(name)) throw new UserError("That is not one of our backups.");
  return join(BACKUP_DIR, name);
}

export function importPath(id: string): string {
  if (!IMPORT_ID.test(id)) throw new UserError("That upload could not be found. Choose the file again.");
  return join(IMPORT_DIR, `${id}.zip`);
}

export async function listBackups(): Promise<BackupFile[]> {
  const names = (await readdir(BACKUP_DIR).catch(() => [])).filter((n) => NAME.test(n));
  const all = await Promise.all(
    names.map(async (name) => {
      const s = await stat(join(BACKUP_DIR, name));
      return { name, kind: name.includes("before-import") ? ("safety" as const) : ("full" as const), bytes: s.size, at: s.mtime.toISOString() };
    }),
  );
  return all.sort((a, b) => (a.at < b.at ? 1 : -1));
}

/** Keeps the newest few of each kind, and clears anything a crash left half-done. */
export async function tidy() {
  await mkdir(BACKUP_DIR, { recursive: true });
  await mkdir(IMPORT_DIR, { recursive: true });
  const all = await listBackups();
  const old = [...all.filter((b) => b.kind === "full").slice(KEEP_FULL), ...all.filter((b) => b.kind === "safety").slice(KEEP_SAFETY)];
  await Promise.all(old.map((b) => rm(join(BACKUP_DIR, b.name), { force: true })));
  const stale = Date.now() - 24 * 3_600_000;
  for (const dir of [BACKUP_DIR, IMPORT_DIR])
    for (const n of await readdir(dir)) {
      if (dir === BACKUP_DIR && !n.endsWith(".partial")) continue;
      const s = await stat(join(dir, n)).catch(() => null);
      if (s && s.mtimeMs < stale) await rm(join(dir, n), { force: true });
    }
}

export async function assertRoom(bytes: number) {
  await mkdir(BACKUP_DIR, { recursive: true });
  const d = await statfs(BACKUP_DIR);
  if (d.bavail * d.bsize - bytes < KEEP_FREE) throw new UserError("The server does not have enough free space for this. Delete old backups and try again.");
}

/** Where a photo's file is: uploaded ones on the disk, the original set inside the site itself. */
export function photoPath(storageKey: string): string | null {
  if (!storageKey.startsWith("/")) return safePath(storageKey);
  const root = join(process.cwd(), "public", "media") + sep;
  const full = normalize(join(process.cwd(), "public", storageKey));
  return full.startsWith(root) ? full : null;
}

export async function fileSize(path: string | null): Promise<number | null> {
  if (!path) return null;
  const s = await stat(path).catch(() => null);
  return s?.isFile() ? s.size : null;
}

export async function sha256File(path: string): Promise<string> {
  const h = createHash("sha256");
  for await (const chunk of createReadStream(path)) h.update(chunk as Buffer);
  return h.digest("hex");
}

/* One big job at a time: two at once would compete for the disk and the same records. */
const lock = globalThis as { staysutraBackupBusy?: boolean };
export async function exclusive<T>(fn: () => Promise<T>): Promise<T> {
  if (lock.staysutraBackupBusy) throw new UserError("A backup or import is already running. Let it finish first.");
  lock.staysutraBackupBusy = true;
  try {
    return await fn();
  } finally {
    lock.staysutraBackupBusy = false;
  }
}
