import { open } from "node:fs/promises";
import { NextResponse } from "next/server";
import { explain, ownerOnly } from "@/lib/server/backup/http";
import { fileSize, importPath } from "@/lib/server/backup/store";
import { CHUNK_BYTES, MAX_BACKUP_BYTES } from "@/lib/backup";

export const runtime = "nodejs";

/**
 * One piece of a backup being imported. Pieces arrive in order, and the answer
 * always says how much is here, so an upload picks up where a dropped
 * connection left it instead of starting again.
 */
export async function POST(request: Request) {
  const me = await ownerOnly(request);
  if (me instanceof NextResponse) return me;
  try {
    const q = new URL(request.url).searchParams;
    const path = importPath(q.get("id") ?? "");
    const have = await fileSize(path);
    if (have === null) return NextResponse.json({ error: "That upload has expired. Choose the file again." }, { status: 410 });
    if (Number(q.get("offset")) !== have) return NextResponse.json({ have }, { status: 409 });

    const bytes = Buffer.from(await request.arrayBuffer());
    if (!bytes.length || bytes.length > CHUNK_BYTES || have + bytes.length > MAX_BACKUP_BYTES) return NextResponse.json({ error: "That file is too large." }, { status: 413 });
    const f = await open(path, "r+");
    try {
      await f.write(bytes, 0, bytes.length, have);
    } finally {
      await f.close();
    }
    return NextResponse.json({ have: have + bytes.length });
  } catch (e) {
    return NextResponse.json({ error: explain(e) }, { status: 500 });
  }
}
