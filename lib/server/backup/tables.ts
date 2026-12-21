import { Prisma } from "@prisma/client";
import { db } from "../db";

/**
 * What a backup holds, and how a record is written down in one.
 *
 * Records refer to each other by name, not by database id: a property in a
 * backup says it belongs to "farmhouses", not "cmxvwnx4…". That is what lets a
 * backup go back into a different server, or one that has moved on since, and
 * still line up. It also makes "has this changed?" a plain comparison.
 *
 * Sign-in accounts, sessions and password links are never written to a backup
 * and never read from one. A zip must not be a way to hand out access.
 */

export type Row = Record<string, unknown>;
export type Client = Prisma.TransactionClient;

interface Child {
  relation: string;
  model: string;
  parent: string;
  refs?: Record<string, string>;
}

export interface Table {
  name: string;
  model: string;
  group: Group;
  /** Unique name of a record, read from its written-down form. */
  key: (r: Row) => string;
  title: (r: Row) => string;
  /** Field → table it points at. */
  refs?: Record<string, string>;
  children?: Child[];
  /** Fields that change on their own and say nothing about an edit. */
  ignore?: string[];
  /** A running history: rows are added when missing and never questioned. */
  log?: boolean;
  /** Fields that name a file on disk, which goes in the backup too. */
  files?: string[];
}

export type Group = "properties" | "photos" | "enquiries" | "calendar" | "reviews" | "website" | "destinations" | "stories" | "studio" | "lists" | "submissions" | "history";

export const GROUPS: { id: Group; label: string }[] = [
  { id: "properties", label: "Properties" },
  { id: "photos", label: "Photos and videos" },
  { id: "enquiries", label: "Enquiries" },
  { id: "calendar", label: "Calendar" },
  { id: "reviews", label: "Reviews" },
  { id: "website", label: "Website words and settings" },
  { id: "destinations", label: "Destinations" },
  { id: "stories", label: "Stories" },
  { id: "studio", label: "Studio" },
  { id: "lists", label: "Amenities and other lists" },
  { id: "submissions", label: "Property submissions" },
  { id: "history", label: "Visitor analytics and activity" },
];

const str = (v: unknown) => (v === null || v === undefined ? "" : String(v));
const by = (field: string) => (r: Row) => str(r[field]);
const day = (v: unknown) => str(v).slice(0, 10);
const list = (name: string, model: string): Table => ({ name, model, group: "lists", key: by("slug"), title: by("name") });

/** In an order where everything a record points at comes before it. */
export const TABLES: Table[] = [
  { name: "media", model: "Media", group: "photos", key: by("storageKey"), title: (r) => str(r.originalName) || str(r.alt), refs: { uploadedById: "user" }, files: ["storageKey"] },
  list("category", "Category"),
  list("amenity", "Amenity"),
  list("facility", "Facility"),
  list("experience", "Experience"),
  { name: "destination", model: "Destination", group: "destinations", key: by("slug"), title: by("name"), refs: { heroMediaId: "media", tileMediaId: "media" } },
  { name: "storyCategory", model: "StoryCategory", group: "stories", key: by("slug"), title: by("name") },
  { name: "story", model: "Story", group: "stories", key: by("slug"), title: by("title"), refs: { coverMediaId: "media", categoryId: "storyCategory" } },
  {
    name: "property",
    model: "Property",
    group: "properties",
    key: by("slug"),
    title: by("name"),
    refs: { categoryId: "category", destinationId: "destination", ogImageId: "media" },
    ignore: ["viewCount"],
    children: [
      { relation: "images", model: "PropertyImage", parent: "propertyId", refs: { mediaId: "media" } },
      { relation: "amenities", model: "PropertyAmenity", parent: "propertyId", refs: { amenityId: "amenity" } },
      { relation: "facilities", model: "PropertyFacility", parent: "propertyId", refs: { facilityId: "facility" } },
      { relation: "experiences", model: "PropertyExperience", parent: "propertyId", refs: { experienceId: "experience" } },
      { relation: "nearbyRoutes", model: "NearbyRoute", parent: "propertyId" },
      { relation: "nearbyPlaces", model: "NearbyPlace", parent: "propertyId" },
    ],
  },
  { name: "propertyVideo", model: "PropertyVideo", group: "photos", key: by("storageKey"), title: (r) => str(r.title) || str(r.originalName), refs: { propertyId: "property" }, files: ["storageKey", "posterKey"] },
  { name: "slugRedirect", model: "SlugRedirect", group: "website", key: (r) => `${str(r.entity)}|${str(r.fromSlug)}`, title: (r) => `Old address: ${str(r.fromSlug)}` },
  { name: "studioPhoto", model: "StudioPhoto", group: "studio", key: by("id"), title: (r) => str(r.title) || "Untitled photo", refs: { mediaId: "media" } },
  { name: "siteSection", model: "SiteSection", group: "website", key: by("key"), title: by("label"), refs: { updatedById: "user" } },
  { name: "siteSetting", model: "SiteSetting", group: "website", key: by("key"), title: (r) => SETTING_NAMES[str(r.key)] ?? str(r.key) },
  {
    name: "enquiry",
    model: "Enquiry",
    group: "enquiries",
    key: by("refCode"),
    title: (r) => `${str(r.name)} (${str(r.refCode)})`,
    refs: { propertyId: "property", destinationId: "destination", assignedToId: "user" },
    children: [{ relation: "notes", model: "EnquiryNote", parent: "enquiryId", refs: { authorId: "user" } }],
  },
  {
    name: "calendarFeed",
    model: "CalendarFeed",
    group: "calendar",
    key: by("exportToken"),
    title: (r) => `${str(r.label)} calendar link`,
    refs: { propertyId: "property" },
    ignore: ["lastSyncedAt", "lastOkAt", "lastStatus", "lastError", "lastEventCount", "lastExportedAt"],
  },
  {
    name: "calendarBlock",
    model: "CalendarBlock",
    group: "calendar",
    // A platform's own booking keeps its identity across syncs; its row does not.
    key: (r) => (r.feedId && r.uid ? `${str(r.feedId)}|${str(r.uid)}` : str(r.id)),
    title: (r) => `${str(r.summary) || "Blocked"}, ${day(r.startDate)} to ${day(r.endDate)}`,
    refs: { propertyId: "property", feedId: "calendarFeed", enquiryId: "enquiry", createdById: "user" },
  },
  { name: "review", model: "Review", group: "reviews", key: by("id"), title: (r) => `${str(r.authorName)}, ${str(r.rating)} stars`, refs: { propertyId: "property", enquiryId: "enquiry" } },
  { name: "reviewInvite", model: "ReviewInvite", group: "reviews", key: by("tokenHash"), title: (r) => `Review link for ${str(r.guestName)}`, refs: { propertyId: "property", enquiryId: "enquiry", reviewId: "review" } },
  {
    name: "ownerSubmission",
    model: "OwnerSubmission",
    group: "submissions",
    key: by("refCode"),
    title: (r) => `${str(r.propertyName)} (${str(r.refCode)})`,
    refs: { reviewedById: "user", convertedPropertyId: "property" },
    children: [{ relation: "assets", model: "SubmissionAsset", parent: "submissionId", refs: { mediaId: "media" } }],
  },
  { name: "siteHit", model: "SiteHit", group: "history", key: by("id"), title: by("path"), refs: { propertyId: "property" }, log: true },
  { name: "activityLog", model: "ActivityLog", group: "history", key: by("id"), title: by("summary"), refs: { userId: "user" }, log: true },
];

const SETTING_NAMES: Record<string, string> = {
  whatsappNumber: "WhatsApp number",
  phone: "Phone number",
  email: "Email address",
  instagram: "Instagram link",
  instagramHandle: "Instagram handle",
  officeLocality: "Based in",
  responseTime: "Reply promise",
  announcement: "Announcement bar",
  policies: "Cancellation policy",
  googleAnalyticsId: "Google Analytics",
  googleVerification: "Google Search Console",
  mailProblem: "Last email problem",
  emailEachEnquiry: "Email for each enquiry",
  emailSummary: "Morning summary email",
  summarySentOn: "Last morning summary",
  imageSlots: "Page photos",
};

/** Every other model, and why it is not in a backup. A test keeps the two lists complete. */
export const NOT_BACKED_UP: Record<string, string> = {
  User: "sign-in accounts",
  Session: "sign-in accounts",
  UserToken: "sign-in accounts",
  RateLimit: "temporary counters",
  StoryRevision: "earlier versions of stories, not the stories themselves",
  RoomType: "no screen uses it yet",
  RatePlan: "no screen uses it yet",
  AvailabilityDay: "no screen uses it yet",
  Booking: "no screen uses it yet",
  BookingGuest: "no screen uses it yet",
  Payment: "no screen uses it yet",
  Coupon: "no screen uses it yet",
  Route: "no screen uses it yet",
  Trip: "no screen uses it yet",
  RiderProfile: "no screen uses it yet",
};

/* — The database, by table name ———————————————————————————————————— */

interface Delegate {
  findMany(args?: object): Promise<Row[]>;
  create(args: object): Promise<Row>;
  update(args: object): Promise<Row>;
  createMany(args: object): Promise<{ count: number }>;
  deleteMany(args: object): Promise<{ count: number }>;
  count(args?: object): Promise<number>;
}
export const delegate = (client: Client, model: string) =>
  (client as unknown as Record<string, Delegate>)[model[0]!.toLowerCase() + model.slice(1)]!;

const FIELDS = new Map(Prisma.dmmf.datamodel.models.map((m) => [m.name, m.fields.filter((f) => f.kind !== "object")]));
const fieldsOf = (model: string) => FIELDS.get(model)!;

/* — Writing down ———————————————————————————————————————————————— */

/** table → id → name, for everything a record can point at. */
export type Names = Map<string, Map<string, string>>;

const plain = (v: unknown): unknown => (v instanceof Date ? v.toISOString() : Prisma.Decimal.isDecimal(v) ? v.toString() : v);

function writeRow(model: string, row: Row, refs: Record<string, string> | undefined, names: Names, skip: string[] = []): Row {
  const out: Row = {};
  for (const f of fieldsOf(model)) {
    if (skip.includes(f.name)) continue;
    const v = row[f.name];
    out[f.name] = refs?.[f.name] && v ? (names.get(refs[f.name]!)?.get(String(v)) ?? null) : plain(v);
  }
  return out;
}

export function write(table: Table, row: Row, names: Names): Row {
  const out = writeRow(table.model, row, table.refs, names);
  for (const c of table.children ?? [])
    out[c.relation] = (row[c.relation] as Row[]).map((r) => writeRow(c.model, r, c.refs, names, ["id", c.parent]));
  if (table.name === "siteSetting" && out.key === "imageSlots") {
    const media = names.get("media");
    out.value = mapValues(out.value, (id) => media?.get(id));
  }
  return out;
}

export function mapValues(value: unknown, to: (v: string) => string | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries((value as Record<string, unknown>) ?? {})) {
    const next = typeof v === "string" ? to(v) : undefined;
    if (next) out[k] = next;
  }
  return out;
}

const childOrder: Record<string, object[]> = {
  EnquiryNote: [{ createdAt: "asc" }],
  PropertyAmenity: [{ sortOrder: "asc" }, { amenityId: "asc" }],
  PropertyFacility: [{ sortOrder: "asc" }, { facilityId: "asc" }],
  PropertyExperience: [{ sortOrder: "asc" }, { experienceId: "asc" }],
};

export const include = (table: Table) =>
  table.children ? Object.fromEntries(table.children.map((c) => [c.relation, { orderBy: childOrder[c.model] ?? [{ sortOrder: "asc" }, { id: "asc" }] }])) : undefined;

/** Reads a table whole, written down, remembering each record's name for the tables after it. */
export async function readTable(client: Client, table: Table, names: Names): Promise<{ id: string; rec: Row }[]> {
  const rows = await delegate(client, table.model).findMany({ orderBy: { id: "asc" }, include: include(table) });
  const own = new Map<string, string>();
  names.set(table.name, own);
  return rows.map((row) => {
    const rec = write(table, row, names);
    own.set(row.id as string, table.key(rec));
    return { id: row.id as string, rec };
  });
}

export async function userNames(client: Client): Promise<Map<string, string>> {
  const users = await client.user.findMany({ select: { id: true, email: true } });
  return new Map(users.map((u) => [u.id, u.email]));
}

/* — Comparing ——————————————————————————————————————————————————— */

function canonical(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(canonical);
  if (v && typeof v === "object")
    return Object.fromEntries(
      Object.entries(v)
        .filter(([, x]) => x !== undefined)
        .sort(([a], [b]) => (a < b ? -1 : 1))
        .map(([k, x]) => [k, canonical(x)]),
    );
  return v;
}

/**
 * Whether two records say the same thing. Only what the backup mentions is
 * compared, so one made before a field existed does not call everything changed.
 */
export function sameRecord(table: Table, backup: Row, here: Row): boolean {
  const people = (refs?: Record<string, string>) => Object.entries(refs ?? {}).filter(([, t]) => t === "user").map(([f]) => f);
  const skip = new Set(["id", "createdAt", "updatedAt", ...(table.ignore ?? []), ...people(table.refs)]);
  const childSkip = new Map((table.children ?? []).map((c) => [c.relation, new Set(people(c.refs))]));
  const pick = (r: Row) => {
    const out: Row = {};
    for (const k of Object.keys(backup)) {
      if (skip.has(k)) continue;
      const hide = childSkip.get(k);
      out[k] = hide?.size ? (r[k] as Row[] | undefined)?.map((c) => Object.fromEntries(Object.entries(c).filter(([f]) => !hide.has(f)))) : r[k];
    }
    return JSON.stringify(canonical(out));
  };
  return pick(backup) === pick(here);
}

/* — Reading back ————————————————————————————————————————————————— */

/** Written-down name → id here, per table. */
export type Ids = Map<string, Map<string, string>>;

/**
 * A backup's record with every pointer spelled the way it is spelled here now.
 * Without this, renaming one property would make each of its enquiries,
 * bookings and reviews look edited.
 */
export function inLocalNames(table: Table, rec: Row, ids: Ids, names: Names): Row {
  const now = (target: string, v: unknown) => {
    const id = ids.get(target)?.get(String(v));
    return (id && names.get(target)?.get(id)) ?? v;
  };
  const fix = (r: Row, refs?: Record<string, string>) => {
    const out = { ...r };
    for (const [f, target] of Object.entries(refs ?? {})) if (out[f]) out[f] = now(target, out[f]);
    return out;
  };
  const out = fix(rec, table.refs);
  for (const c of table.children ?? []) if (Array.isArray(rec[c.relation])) out[c.relation] = (rec[c.relation] as Row[]).map((r) => fix(r, c.refs));
  if (table.name === "siteSetting" && rec.key === "imageSlots") out.value = mapValues(rec.value, (key) => String(now("media", key)));
  return out;
}

export class MissingRef extends Error {}

const LINK = /(?:url|href|link)$|^instagram$/i;

/** A link from a backup may go to a page or a website, and nowhere else. */
export function cleanLinks(v: unknown, field = ""): unknown {
  if (typeof v === "string") return LINK.test(field) && v && !/^(?:https?:\/\/|\/(?!\/)|#)/i.test(v.trim()) ? "" : v;
  if (Array.isArray(v)) return v.map((x) => cleanLinks(x, field));
  if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, cleanLinks(x, k)]));
  return v;
}

function readRow(model: string, rec: Row, refs: Record<string, string> | undefined, ids: Ids, me: string): Row {
  const out: Row = {};
  for (const f of fieldsOf(model)) {
    if (!(f.name in rec)) continue;
    let v = rec[f.name];
    const target = refs?.[f.name];
    if (target && v) {
      const id = ids.get(target)?.get(String(v)) ?? null;
      // A note must have an author. Someone with no account here becomes whoever is importing.
      v = id ?? (target === "user" && f.isRequired ? me : null);
      if (v === null && f.isRequired) throw new MissingRef(`${model}.${f.name}`);
    } else if (v !== null && v !== undefined) {
      if (f.type === "DateTime") v = new Date(String(v));
      else if (f.type === "Json" || f.type === "String") v = cleanLinks(v, f.name);
    } else if (f.type === "Json") v = Prisma.DbNull;
    out[f.name] = v;
  }
  return out;
}

export function read(table: Table, rec: Row, ids: Ids, me: string): { data: Row; children: { child: Child; rows: Row[] }[] } {
  const data = readRow(table.model, rec, table.refs, ids, me);
  if (table.name === "siteSetting") {
    // A setting's name is its field name: "instagram" is a link though its column is "value".
    data.value = rec.key === "imageSlots" ? mapValues(rec.value, (key) => ids.get("media")?.get(key)) : cleanLinks(rec.value, String(rec.key));
  }
  const children = (table.children ?? [])
    .filter((c) => Array.isArray(rec[c.relation]))
    .map((child) => ({
      child,
      rows: (rec[child.relation] as Row[]).flatMap((r) => {
        try {
          return [readRow(child.model, r, child.refs, ids, me)];
        } catch (e) {
          if (e instanceof MissingRef) return [];
          throw e;
        }
      }),
    }));
  return { data, children };
}

export { db };
