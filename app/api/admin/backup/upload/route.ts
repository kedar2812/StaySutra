import { NextResponse } from "next/server";
import { explain, ownerOnly } from "@/lib/server/backup/http";
import { importPath } from "@/lib/server/backup/store";
import { addPiece } from "@/lib/server/pieces";
import { MAX_BACKUP_BYTES } from "@/lib/backup";

export const runtime = "nodejs";

/** One piece of a backup being imported. */
export async function POST(request: Request) {
  const me = await ownerOnly(request);
  if (me instanceof NextResponse) return me;
  try {
    return await addPiece(request, importPath(new URL(request.url).searchParams.get("id") ?? ""), MAX_BACKUP_BYTES);
  } catch (e) {
    return NextResponse.json({ error: explain(e) }, { status: 500 });
  }
}
