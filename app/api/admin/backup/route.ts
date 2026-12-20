import { createReadStream } from "node:fs";
import { Readable } from "node:stream";
import { NextResponse } from "next/server";
import { z } from "zod";
import { logActivity, passwordRefusal } from "@/lib/server/auth";
import { createBackup } from "@/lib/server/backup/create";
import { issueTicket, ownerOnly, redeemTicket, report } from "@/lib/server/backup/http";
import { backupPath, exclusive, fileSize } from "@/lib/server/backup/store";

export const runtime = "nodejs";

/** Makes a backup on the server, reporting progress, then hands over a link to download it. */
export async function POST(request: Request) {
  const me = await ownerOnly(request);
  if (me instanceof NextResponse) return me;
  const body = z.object({ password: z.string() }).safeParse(await request.json().catch(() => null));
  const refusal = await passwordRefusal(me, body.data?.password ?? "");
  if (refusal) return NextResponse.json({ error: refusal, field: "password" }, { status: 403 });

  return report((onProgress) =>
    exclusive(async () => {
      const made = await createBackup({ kind: "full", by: me.email, onProgress });
      await logActivity(me, "backup.create", "Backup", made.name, `${me.name} exported a backup of the dashboard`);
      return { ...made, href: issueTicket(made.name, me.id) };
    }),
  );
}

export async function GET(request: Request) {
  const me = await ownerOnly(request);
  if (me instanceof NextResponse) return me;
  const name = redeemTicket(new URL(request.url).searchParams.get("ticket") ?? "", me.id);
  const path = name && backupPath(name);
  const size = path ? await fileSize(path) : null;
  if (!path || size === null) return new Response("This download link has expired. Go back to Settings, Backups and press Download again.", { status: 410, headers: { "content-type": "text/plain; charset=utf-8" } });
  return new Response(Readable.toWeb(createReadStream(path)) as ReadableStream, {
    headers: {
      "content-type": "application/zip",
      "content-length": String(size),
      "content-disposition": `attachment; filename="${name}"`,
      "cache-control": "no-store, no-transform",
    },
  });
}
