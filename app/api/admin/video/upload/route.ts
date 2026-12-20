import { NextResponse } from "next/server";
import { explain, signedIn } from "@/lib/server/backup/http";
import { addPiece } from "@/lib/server/pieces";
import { videoPartPath } from "@/lib/server/video";
import { MAX_VIDEO_BYTES } from "@/lib/video";

export const runtime = "nodejs";

/** One piece of a property video. */
export async function POST(request: Request) {
  const me = await signedIn(request, "property.edit");
  if (me instanceof NextResponse) return me;
  try {
    return await addPiece(request, videoPartPath(new URL(request.url).searchParams.get("id") ?? ""), MAX_VIDEO_BYTES);
  } catch (e) {
    return NextResponse.json({ error: explain(e) }, { status: 500 });
  }
}
