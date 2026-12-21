"use server";

import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { publishSite, run, UserError } from "@/lib/server/action";
import { LIST_KINDS, type ListKind } from "./kinds";

const kind = z.enum(Object.keys(LIST_KINDS) as [ListKind, ...ListKind[]]);

const itemSchema = z.object({
  id: z.string().optional(),
  name: z.string().trim().min(2, "Give it a name").max(40, "Keep it under 40 characters"),
  plural: z.string().trim().max(40),
  group: z.string().trim().max(40),
  description: z.string().trim().max(160),
  iconKey: z.string().trim().max(40),
});

interface Row {
  id: string;
  name: string;
  slug: string;
}
/** The five lists have the same shape as far as these actions care. */
interface Table {
  findUnique(a: object): Promise<Row | null>;
  findUniqueOrThrow(a: object): Promise<Row>;
  findMany(a: object): Promise<Row[]>;
  aggregate(a: object): Promise<{ _max: { sortOrder: number | null } }>;
  create(a: object): Promise<Row>;
  update(a: object): Promise<Row>;
  delete(a: object): Promise<Row>;
}
const table = (k: ListKind) => db[LIST_KINDS[k].model] as unknown as Table;

export async function saveListItem(k: ListKind, input: z.input<typeof itemSchema>) {
  return run(async () => {
    const user = await authorize("taxonomy.edit");
    const def = LIST_KINDS[kind.parse(k)];
    const v = itemSchema.parse(input);
    if (def.fields.includes("group") && !v.group) throw new z.ZodError([{ code: "custom", path: ["group"], message: "Which heading does it go under?" }]);
    const data = {
      name: v.name,
      ...(def.fields.includes("plural") ? { plural: v.plural || `${v.name}s` } : {}),
      ...(def.fields.includes("group") ? { group: v.group } : {}),
      ...(def.fields.includes("description") ? { description: v.description || null } : {}),
      ...(def.fields.includes("icon") ? { iconKey: v.iconKey || "check" } : {}),
    };
    const twin = (await table(k).findMany({ where: { name: { equals: v.name, mode: "insensitive" } } })).find((r) => r.id !== v.id);
    if (twin) throw new z.ZodError([{ code: "custom", path: ["name"], message: `${twin.name} is already in this list` }]);
    let row: Row;
    // The slug stays put on a rename: it is in the address of every filtered page.
    if (v.id) row = await table(k).update({ where: { id: v.id }, data });
    else {
      const base = v.name.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "item";
      const slug = (await table(k).findUnique({ where: { slug: base } })) ? `${base}-${Date.now().toString(36).slice(-4)}` : base;
      const last = await table(k).aggregate({ _max: { sortOrder: true } });
      row = await table(k).create({ data: { ...data, slug, sortOrder: (last._max.sortOrder ?? 0) + 1 } });
    }
    await logActivity(user, v.id ? "list.update" : "list.create", "List", row.id, `${user.name} ${v.id ? "edited" : "added"} ${row.name} in ${def.label.toLowerCase()}`);
    publishSite();
    return { id: row.id };
  });
}

/** Off hides it from new choices; stays that already have it keep it. */
export async function setListItemActive(k: ListKind, id: string, isActive: boolean) {
  return run(async () => {
    const user = await authorize("taxonomy.edit");
    if (!LIST_KINDS[kind.parse(k)].canHide) throw new UserError("This list has no switch.");
    const row = await table(k).update({ where: { id }, data: { isActive: z.boolean().parse(isActive) } });
    await logActivity(user, "list.toggle", "List", id, `${user.name} switched ${row.name} ${isActive ? "on" : "off"}`);
    publishSite();
  });
}

export async function reorderList(k: ListKind, ids: string[]) {
  return run(async () => {
    await authorize("taxonomy.edit");
    kind.parse(k);
    const list = z.array(z.string()).max(500).parse(ids);
    for (const [i, id] of list.entries()) await table(k).update({ where: { id }, data: { sortOrder: i + 1 } });
    publishSite();
  });
}

export async function deleteListItem(k: ListKind, id: string) {
  return run(async () => {
    const user = await authorize("taxonomy.edit");
    const def = LIST_KINDS[kind.parse(k)];
    const row = (await table(k).findUniqueOrThrow({ where: { id }, include: { _count: true } })) as Row & { _count: Record<string, number> };
    const uses = Object.values(row._count).reduce((a, b) => a + b, 0);
    if (uses) throw new UserError(`${row.name} is used by ${uses} ${def.usedBy(uses)}. ${def.canHide ? "Switch it off instead, or take it off them first." : "Move them to another one first."}`);
    await table(k).delete({ where: { id } });
    await logActivity(user, "list.delete", "List", id, `${user.name} removed ${row.name} from ${def.label.toLowerCase()}`);
    publishSite();
  });
}
