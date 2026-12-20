import { createHash, randomBytes } from "node:crypto";
import { createWriteStream } from "node:fs";
import { appendFile, mkdir, open as openFile, readFile, rename, rm } from "node:fs/promises";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { Transform, type Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { open, type Entry, type ZipFile } from "yauzl";
import { mediaUrl } from "@/lib/media";
import { ENQUIRY_LOG } from "../enquiry-log";
import { createId } from "../id";
import { safePath, UPLOAD_DIR } from "../storage";
import { UserError } from "../action";
import { createBackup, FORMAT, VERSION, type FileEntry, type Manifest, type Progress } from "./create";
import { assertRoom, fileSize, photoPath, sha256File } from "./store";
import { db, delegate, GROUPS, inLocalNames, MissingRef, read, readTable, sameRecord, TABLES, userNames, type Group, type Ids, type Names, type Row, type Table } from "./tables";

/**
 * Putting a backup back.
 *
 * Nothing is ever deleted. What is missing here is added; what is already here
 * and unchanged is left alone; what is here but different is the person's
 * decision, asked before anything is written. A safety copy of the dashboard
 * as it was is made first, and the records go in as one transaction: all of
 * them, or none.
 *
 * The zip is not trusted. It may be damaged, or made by someone else: every
 * path, size, checksum and link is checked, and only fields the database
 * knows are read.
 */

const MAX_ENTRIES = 100_000;
const MAX_DATA = 512 * 1024 * 1024;

/** Photos and videos only, named the way the dashboard names them. */
const MEDIA_KEY = /^(?:(?:media|\/media)(?:\/[\w-]+)+\.(?:jpe?g|png|webp|avif)|media\/videos\/[\w-]+\.mp4)$/i;
const SUBMISSION_KEY = /^submissions\/[\w-]+\/(?:photos|documents)\/[\w-]+\.(?:jpe?g|png|webp|pdf)$/i;

const DAMAGED = "This backup is damaged or incomplete, so nothing was imported. Try another copy of it.";

export type Pick = "keep" | "replace";
export interface Choices {
  groups: Partial<Record<Group, Pick>>;
  /** `table:name` → an answer for one record, over its group's. */
  items: Record<string, Pick>;
  duplicates: "skip" | "both";
}

export interface Plan {
  createdAt: string;
  createdBy: string;
  site: string;
  photosIncluded: boolean;
  groups: { id: Group; label: string; added: number; same: number; conflicts: { id: string; title: string; here: string | null; backup: string | null }[] }[];
  /** Photos that are not in the library under that name, but whose picture is. */
  duplicates: { title: string; src: string }[];
}

type Match = { rec: Row; key: string; state: "new" | "same" | "different"; id: string | null };
interface Analysis {
  manifest: Manifest;
  files: Map<string, FileEntry>;
  matches: Map<Table, Match[]>;
  /** photo name in the backup → the identical photo's id here. */
  twins: Map<string, { id: string; title: string; src: string }>;
  ids: Ids;
  submissions: string[];
}

/* — The zip ————————————————————————————————————————————————————— */

class Archive {
  private constructor(
    private zip: ZipFile,
    readonly entries: Map<string, Entry>,
  ) {}

  static open(path: string): Promise<Archive> {
    return new Promise((resolve, reject) => {
      const bad = () => reject(new UserError("That file is not a StaySutra backup. Choose the zip exactly as it was downloaded."));
      open(path, { lazyEntries: true, autoClose: false }, (err, zip) => {
        if (err || !zip) return bad();
        const entries = new Map<string, Entry>();
        zip.on("entry", (e: Entry) => {
          if (entries.has(e.fileName) || entries.size >= MAX_ENTRIES) {
            zip.close();
            return bad();
          }
          entries.set(e.fileName, e);
          zip.readEntry();
        });
        zip.on("end", () => resolve(new Archive(zip, entries)));
        zip.on("error", () => {
          zip.close();
          bad();
        });
        zip.readEntry();
      });
    });
  }

  close() {
    this.zip.close();
  }

  stream(name: string): Promise<Readable> {
    const entry = this.entries.get(name);
    if (!entry) return Promise.reject(new UserError(DAMAGED));
    return new Promise((resolve, reject) => this.zip.openReadStream(entry, (err, s) => (err || !s ? reject(new UserError(DAMAGED)) : resolve(s))));
  }

  async text(name: string): Promise<string> {
    if ((this.entries.get(name)?.uncompressedSize ?? 0) > MAX_DATA) throw new UserError(DAMAGED);
    const parts: Buffer[] = [];
    for await (const c of await this.stream(name)) parts.push(c as Buffer);
    return Buffer.concat(parts).toString("utf8");
  }

  async *rows(table: string): AsyncGenerator<Row> {
    const name = `data/${table}.ndjson`;
    if (!this.entries.has(name)) return;
    for await (const line of createInterface({ input: await this.stream(name), crlfDelay: Infinity })) {
      if (!line.trim()) continue;
      const row: unknown = JSON.parse(line);
      if (!row || typeof row !== "object" || Array.isArray(row)) throw new UserError(DAMAGED);
      yield row as Row;
    }
  }
}

async function readManifest(zip: Archive): Promise<Manifest> {
  if (!zip.entries.has("manifest.json")) throw new UserError("That zip is not a StaySutra backup. Choose the one you exported from this page.");
  const m = JSON.parse(await zip.text("manifest.json")) as Manifest;
  if (m.format !== FORMAT || !Array.isArray(m.files)) throw new UserError("That zip is not a StaySutra backup. Choose the one you exported from this page.");
  if (m.version > VERSION) throw new UserError("This backup was made by a newer version of the dashboard. Update this one first.");
  for (const f of m.files) {
    const okay = typeof f.key === "string" && (MEDIA_KEY.test(f.key) || SUBMISSION_KEY.test(f.key));
    if (!okay || zip.entries.get(f.path)?.uncompressedSize !== f.bytes) throw new UserError(DAMAGED);
  }
  return m;
}

/* — Comparing it with what is here ———————————————————————————————————— */

async function analyse(zip: Archive): Promise<Analysis> {
  const manifest = await readManifest(zip);
  const size = [...zip.entries.values()].filter((e) => e.fileName.startsWith("data/") && !TABLES.some((t) => t.log && e.fileName === `data/${t.name}.ndjson`)).reduce((n, e) => n + e.uncompressedSize, 0);
  if (size > MAX_DATA) throw new UserError(DAMAGED);

  const files = new Map(manifest.files.map((f) => [f.key, f]));
  const users = await userNames(db);
  const names: Names = new Map([["user", users]]);
  const ids: Ids = new Map([["user", new Map([...users].map(([id, email]) => [email, id]))]]);
  const matches = new Map<Table, Match[]>();

  for (const table of TABLES.filter((t) => !t.log)) {
    const here = await readTable(db, table, names);
    const byKey = new Map(here.map((h) => [table.key(h.rec), h]));
    const byId = new Map(here.map((h) => [h.id, h]));
    const own = new Map<string, string>();
    ids.set(table.name, own);
    const found: Match[] = [];
    const seen = new Set<string>();
    for await (const rec of zip.rows(table.name)) {
      const key = table.key(rec);
      if (!key || seen.has(key)) throw new UserError(DAMAGED);
      seen.add(key);
      // Same name, or the same record renamed since.
      const h = byKey.get(key) ?? byId.get(String(rec.id));
      if (h) own.set(key, h.id);
      found.push({ rec, key, id: h?.id ?? null, state: !h ? "new" : sameRecord(table, inLocalNames(table, rec, ids, names), h.rec) ? "same" : "different" });
    }
    matches.set(table, found);
  }

  const submissions: string[] = [];
  const known = new Set((await readFile(ENQUIRY_LOG, "utf8").catch(() => "")).split("\n").filter(Boolean));
  for await (const row of zip.rows("submissions")) {
    const line = JSON.stringify(row);
    if (!known.has(line)) submissions.push(line);
  }

  return { manifest, files, matches, twins: await findTwins(matches, files), ids, submissions };
}

/** New photos whose exact picture is already in the library under another name. */
async function findTwins(matches: Analysis["matches"], files: Analysis["files"]): Promise<Analysis["twins"]> {
  const twins: Analysis["twins"] = new Map();
  const fresh = [...matches].find(([t]) => t.name === "media")![1].filter((m) => m.state === "new" && files.has(m.key));
  if (!fresh.length) return twins;
  const sizes = new Set(fresh.map((m) => files.get(m.key)!.bytes));
  const here = new Map<string, { id: string; title: string; src: string }>();
  for (const m of await db.media.findMany({ select: { id: true, storageKey: true, originalName: true } })) {
    const path = photoPath(m.storageKey);
    const bytes = await fileSize(path);
    if (path && bytes !== null && sizes.has(bytes)) here.set(await sha256File(path), { id: m.id, title: m.originalName, src: mediaUrl(m.storageKey) });
  }
  for (const m of fresh) {
    const twin = here.get(files.get(m.key)!.sha256);
    if (twin) twins.set(m.key, twin);
  }
  return twins;
}

const iso = (v: unknown) => (typeof v === "string" && !Number.isNaN(Date.parse(v)) ? v : null);

export async function inspectBackup(path: string): Promise<Plan> {
  return withArchive(path, async (zip) => {
    const a = await analyse(zip);
    const here = new Map<string, Date>();
    for (const [table, ms] of a.matches) {
      const changed = ms.filter((m) => m.state === "different").map((m) => m.id!);
      if (!changed.length || table.name === "slugRedirect") continue;
      for (const r of await delegate(db, table.model).findMany({ where: { id: { in: changed } } })) if (r.updatedAt instanceof Date) here.set(r.id as string, r.updatedAt);
    }
    return {
      createdAt: a.manifest.createdAt,
      createdBy: String(a.manifest.createdBy ?? ""),
      site: String(a.manifest.site ?? ""),
      photosIncluded: a.manifest.photosIncluded === true,
      duplicates: [...a.twins.values()].map(({ title, src }) => ({ title, src })),
      groups: GROUPS.map(({ id, label }) => {
        const own = [...a.matches].filter(([t]) => t.group === id).flatMap(([t, ms]) => ms.map((m) => ({ t, m })));
        return {
          id,
          label,
          added: own.filter(({ m }) => m.state === "new" && !a.twins.has(m.key)).length + (id === "submissions" ? a.submissions.length : 0),
          same: own.filter(({ m }) => m.state === "same").length,
          conflicts: own
            .filter(({ m }) => m.state === "different")
            .map(({ t, m }) => ({ id: `${t.name}:${m.key}`, title: t.title(m.rec) || m.key, here: here.get(m.id!)?.toISOString() ?? null, backup: iso(m.rec.updatedAt) })),
        };
      }).filter((g) => g.added || g.same || g.conflicts.length),
    };
  });
}

/* — Writing it ——————————————————————————————————————————————————— */

export interface Outcome {
  added: number;
  replaced: number;
  kept: number;
  photos: number;
  /** Photos whose file was in neither the backup nor here. */
  missing: number;
  safetyCopy: string;
}

export async function applyBackup(path: string, choices: Choices, me: { id: string; email: string }, onProgress: Progress): Promise<Outcome> {
  return withArchive(path, async (zip) => {
    onProgress("Checking the backup", 0, 0);
    const a = await analyse(zip);
    const media = [...a.matches].find(([t]) => t.name === "media")![1];

    // Which files to bring in: ones new here or missing from the disk, and submissions.
    const wanted: { file: FileEntry; to: string; onDone?: () => void }[] = [];
    let missing = 0;
    const skip = new Set<string>();
    for (const m of media) {
      const file = a.files.get(m.key);
      if (m.state === "new" && a.twins.has(m.key) && choices.duplicates === "skip") {
        a.ids.get("media")!.set(m.key, a.twins.get(m.key)!.id);
        skip.add(`media:${m.key}`);
        continue;
      }
      if (!MEDIA_KEY.test(m.key)) throw new UserError(DAMAGED);
      if ((await fileSize(photoPath(m.key))) !== null) continue;
      if (!file) {
        if (m.state === "new") {
          missing++;
          skip.add(`media:${m.key}`);
        }
        continue;
      }
      // The site's own photo set cannot be written to, so a photo from there goes in as an upload.
      const key = m.key.startsWith("/") ? `media/restored/${createId()}.${m.key.split(".").pop()!.toLowerCase()}` : m.key;
      wanted.push({ file, to: key, onDone: () => (m.rec = { ...m.rec, storageKey: key }) });
    }
    for (const m of [...a.matches].find(([t]) => t.name === "propertyVideo")![1]) {
      const keys = [String(m.rec.storageKey), String(m.rec.posterKey)];
      if (!keys.every((k) => k.startsWith("media/") && MEDIA_KEY.test(k))) throw new UserError(DAMAGED);
      const lost: string[] = [];
      for (const k of keys) if ((await fileSize(safePath(k))) === null) lost.push(k);
      if (lost.every((k) => a.files.has(k))) wanted.push(...lost.map((k) => ({ file: a.files.get(k)!, to: k })));
      else if (m.state === "new") {
        missing++;
        skip.add(`propertyVideo:${m.key}`);
      }
    }
    for (const f of a.manifest.files) if (SUBMISSION_KEY.test(f.key) && (await fileSize(safePath(f.key))) === null) wanted.push({ file: f, to: f.key });

    const total = wanted.reduce((n, w) => n + w.file.bytes, 0);
    await assertRoom(total);

    onProgress("Saving a safety copy first", 0, 0);
    const safety = await createBackup({ kind: "safety", by: me.email });

    const written: string[] = [];
    try {
      let done = 0;
      for (const w of wanted) {
        onProgress("Copying photos and videos", done, total);
        written.push(await bringIn(zip, w.file, w.to));
        w.onDone?.();
        done += w.file.bytes;
      }

      const result = await db.$transaction((tx) => writeRecords(tx, a, choices, skip, me.id, onProgress), { timeout: 10 * 60_000, maxWait: 20_000 });

      onProgress("Adding analytics history", 0, 0);
      for (const table of TABLES.filter((t) => t.log)) result.added += await addHistory(zip, table, a.ids, me.id);
      if (a.submissions.length) {
        await mkdir(dirname(ENQUIRY_LOG), { recursive: true });
        await appendFile(ENQUIRY_LOG, `${a.submissions.join("\n")}\n`, "utf8");
        result.added += a.submissions.length;
      }
      return { ...result, photos: wanted.length, missing, safetyCopy: safety.name };
    } catch (e) {
      // The records were not changed, so the files they would have used go too.
      if (!(e instanceof HistoryFailed)) await Promise.all(written.map((p) => rm(p, { force: true })));
      throw e;
    }
  });
}

/** The records are in by then: a history that will not go in must not take the photos out again. */
class HistoryFailed extends UserError {}

async function writeRecords(tx: Parameters<typeof delegate>[0], a: Analysis, choices: Choices, skip: Set<string>, me: string, onProgress: Progress) {
  const total = [...a.matches.values()].reduce((n, ms) => n + ms.length, 0);
  const out = { added: 0, replaced: 0, kept: 0 };
  let done = 0;
  for (const [table, ms] of a.matches) {
    const own = a.ids.get(table.name)!;
    const model = delegate(tx, table.model);
    const taken = new Set(ms.some((m) => m.state === "new") ? (await model.findMany({ select: { id: true } })).map((r) => r.id as string) : []);
    for (const m of ms) {
      if (done++ % 25 === 0) onProgress("Writing records", done, total);
      if (skip.has(`${table.name}:${m.key}`)) continue;
      if (m.state === "same") continue;
      if (m.state === "different" && (choices.items[`${table.name}:${m.key}`] ?? choices.groups[table.group] ?? "keep") === "keep") {
        out.kept++;
        continue;
      }
      try {
        const { data, children } = read(table, m.rec, a.ids, me);
        const { id: backupId, ...fields } = data;
        // A photo or video keeps the file it already has here.
        if (m.state === "different") for (const f of table.files ?? []) delete fields[f];
        let id = m.id;
        if (id) {
          await model.update({ where: { id }, data: fields });
          out.replaced++;
        } else {
          id = typeof backupId === "string" && /^[\w-]{8,64}$/.test(backupId) && !taken.has(backupId) ? backupId : randomBytes(12).toString("hex");
          await model.create({ data: { ...fields, id } });
          taken.add(id);
          out.added++;
        }
        own.set(m.key, id);
        for (const { child, rows } of children) {
          const kids = delegate(tx, child.model);
          if (m.id) await kids.deleteMany({ where: { [child.parent]: id } });
          if (rows.length) await kids.createMany({ data: rows.map((r) => ({ ...r, [child.parent]: id })) });
        }
      } catch (e) {
        // It points at something neither here nor in the backup: there is nothing to attach it to.
        if (e instanceof MissingRef) continue;
        console.error("[restore] record refused", { table: table.name, key: m.key, error: e });
        throw new UserError(`The import stopped at “${table.title(m.rec) || m.key}” and nothing was changed. That record could not be saved.`);
      }
    }
  }
  return out;
}

async function addHistory(zip: Archive, table: Table, ids: Ids, me: string): Promise<number> {
  const model = delegate(db, table.model);
  let added = 0;
  let batch: Row[] = [];
  const flush = async () => {
    if (batch.length) added += (await model.createMany({ data: batch, skipDuplicates: true })).count;
    batch = [];
  };
  try {
    for await (const rec of zip.rows(table.name)) {
      batch.push(read(table, rec, ids, me).data);
      if (batch.length >= 1000) await flush();
    }
    await flush();
  } catch (e) {
    console.error("[restore] history refused", { table: table.name, error: e });
    throw new HistoryFailed("Your properties, photos and enquiries were imported, but the analytics history was not. Run the import again to retry it.");
  }
  return added;
}

/** Copies one file out of the zip, and keeps it only if it is exactly what was packed. */
async function bringIn(zip: Archive, file: FileEntry, key: string): Promise<string> {
  const to = safePath(key);
  if (!to) throw new UserError(DAMAGED);
  await mkdir(dirname(to), { recursive: true });
  const part = join(UPLOAD_DIR, "private", "imports", `${createId()}.part`);
  await mkdir(dirname(part), { recursive: true });
  const hash = createHash("sha256");
  try {
    await pipeline(
      await zip.stream(file.path),
      new Transform({
        transform(chunk: Buffer, _enc, cb) {
          hash.update(chunk);
          cb(null, chunk);
        },
      }),
      createWriteStream(part),
    );
    if (hash.digest("hex") !== file.sha256 || !(await isWhatItSays(part, key))) throw new UserError(DAMAGED);
    await rename(part, to);
    return to;
  } catch (e) {
    await rm(part, { force: true });
    throw e;
  }
}

/** A file's first bytes must match its name. */
async function isWhatItSays(path: string, key: string): Promise<boolean> {
  const f = await openFile(path, "r");
  const b = Buffer.alloc(12);
  await f.read(b, 0, 12, 0);
  await f.close();
  const text = b.toString("latin1");
  switch (key.split(".").pop()!.toLowerCase()) {
    case "jpg":
    case "jpeg":
      return text.startsWith("\xff\xd8\xff");
    case "png":
      return text.startsWith("\x89PNG\r\n\x1a\n");
    case "webp":
      return text.startsWith("RIFF") && text.slice(8) === "WEBP";
    case "avif":
    case "mp4":
      return text.slice(4, 8) === "ftyp";
    case "pdf":
      return text.startsWith("%PDF-");
    default:
      return false;
  }
}

async function withArchive<T>(path: string, fn: (zip: Archive) => Promise<T>): Promise<T> {
  const zip = await Archive.open(path);
  try {
    return await fn(zip);
  } catch (e) {
    // Bad JSON, a broken compressed stream, or sizes that do not add up.
    if (e instanceof SyntaxError || /^Z_/.test((e as NodeJS.ErrnoException)?.code ?? "") || /compressed size|too many bytes|not enough bytes/i.test(String(e))) throw new UserError(DAMAGED);
    throw e;
  } finally {
    zip.close();
  }
}
