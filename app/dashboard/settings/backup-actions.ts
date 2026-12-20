"use server";

import { rm, writeFile } from "node:fs/promises";
import { authorize, logActivity, passwordRefusal } from "@/lib/server/auth";
import { run, UserError } from "@/lib/server/action";
import { issueTicket } from "@/lib/server/backup/http";
import { createId } from "@/lib/server/id";
import { inspectBackup } from "@/lib/server/backup/restore";
import { assertRoom, backupPath, fileSize, importPath, tidy } from "@/lib/server/backup/store";
import { MAX_BACKUP_BYTES } from "@/lib/backup";

export type Source = { upload: string } | { backup: string };
const pathOf = (s: Source) => ("upload" in s ? importPath(s.upload) : backupPath(s.backup));

export async function startUpload(bytes: number) {
  return run(async () => {
    await authorize("backup.manage");
    if (!Number.isSafeInteger(bytes) || bytes < 22) throw new UserError("That file is empty.");
    if (bytes > MAX_BACKUP_BYTES) throw new UserError("That file is over the 10 GB limit.");
    await tidy();
    // Once for the zip itself, and once for the photos that come out of it.
    await assertRoom(bytes * 2);
    const id = createId(18);
    await writeFile(importPath(id), "", { flag: "wx", mode: 0o600 });
    return { id };
  });
}

export async function discardUpload(id: string) {
  return run(async () => {
    await authorize("backup.manage");
    await rm(importPath(id), { force: true });
  });
}

/** What importing this would do. Reads only. */
export async function inspect(source: Source) {
  return run(async () => {
    await authorize("backup.manage");
    const path = pathOf(source);
    if ((await fileSize(path)) === null) throw new UserError("That backup is no longer on the server. Choose the file again.");
    return inspectBackup(path);
  });
}

export async function downloadLink(name: string, password: string) {
  return run(async () => {
    const me = await authorize("backup.manage");
    const refusal = await passwordRefusal(me, password);
    if (refusal) throw new UserError(refusal);
    if ((await fileSize(backupPath(name))) === null) throw new UserError("That backup is no longer on the server.");
    await logActivity(me, "backup.download", "Backup", name, `${me.name} downloaded a backup`);
    return { href: issueTicket(name, me.id) };
  });
}

export async function deleteBackup(name: string) {
  return run(async () => {
    const me = await authorize("backup.manage");
    await rm(backupPath(name), { force: true });
    await logActivity(me, "backup.delete", "Backup", name, `${me.name} deleted a backup from the server`);
  });
}
