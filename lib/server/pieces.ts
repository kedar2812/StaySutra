import { open } from "node:fs/promises";
import { NextResponse } from "next/server";
import { CHUNK_BYTES } from "@/lib/pieces";
import { fileSize } from "./backup/store";

/**
 * Adds one piece to a file that is arriving in pieces. They come in order, and
 * the answer always says how much is here, so an upload picks up where a
 * dropped connection left it instead of starting again.
 */
export async function addPiece(request: Request, path: string, max: number): Promise<NextResponse> {
  const have = await fileSize(path);
  if (have === null) return NextResponse.json({ error: "That upload has expired. Choose the file again." }, { status: 410 });
  if (Number(new URL(request.url).searchParams.get("offset")) !== have) return NextResponse.json({ have }, { status: 409 });

  const bytes = Buffer.from(await request.arrayBuffer());
  if (!bytes.length || bytes.length > CHUNK_BYTES || have + bytes.length > max) return NextResponse.json({ error: "That file is too large." }, { status: 413 });
  const f = await open(path, "r+");
  try {
    await f.write(bytes, 0, bytes.length, have);
  } finally {
    await f.close();
  }
  return NextResponse.json({ have: have + bytes.length });
}
