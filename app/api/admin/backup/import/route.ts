import { rm } from "node:fs/promises";
import { NextResponse } from "next/server";
import { z } from "zod";
import { logActivity, passwordRefusal } from "@/lib/server/auth";
import { publishCalendar, publishSite } from "@/lib/server/action";
import { ownerOnly, report } from "@/lib/server/backup/http";
import { applyBackup } from "@/lib/server/backup/restore";
import { backupPath, exclusive, importPath } from "@/lib/server/backup/store";

export const runtime = "nodejs";

const pick = z.enum(["keep", "replace"]);
const schema = z.object({
  password: z.string(),
  source: z.union([z.object({ upload: z.string() }), z.object({ backup: z.string() })]),
  choices: z.object({ groups: z.record(z.string(), pick), items: z.record(z.string(), pick), duplicates: z.enum(["skip", "both"]) }),
});

/** Puts a backup back, with the answers given for everything that was already here. */
export async function POST(request: Request) {
  const me = await ownerOnly(request);
  if (me instanceof NextResponse) return me;
  const body = schema.safeParse(await request.json().catch(() => null));
  if (!body.success) return NextResponse.json({ error: "Start the import again." }, { status: 400 });
  const { password, source, choices } = body.data;
  const refusal = await passwordRefusal(me, password);
  if (refusal) return NextResponse.json({ error: refusal, field: "password" }, { status: 403 });

  return report((onProgress) =>
    exclusive(async () => {
      const path = "upload" in source ? importPath(source.upload) : backupPath(source.backup);
      try {
        const done = await applyBackup(path, choices, me, onProgress);
        if ("upload" in source) await rm(path, { force: true });
        await logActivity(me, "backup.import", "Backup", done.safetyCopy, `${me.name} imported a backup: ${done.added} added, ${done.replaced} replaced`);
        return done;
      } finally {
        publishSite();
        publishCalendar();
      }
    }),
  );
}
