"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, EmptyState, Field, IconButton, Input, PageHeader, SaveButton, Segmented, Switch } from "@/components/admin/ui";
import { ConfirmDialog, Sheet } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { Icon, iconFor, LIST_ICONS } from "@/components/primitives/Icon";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";
import { LIST_KINDS, type ListKind } from "./kinds";

const deleteListItem = safe(server.deleteListItem);
const reorderList = safe(server.reorderList);
const saveListItem = safe(server.saveListItem);
const setListItemActive = safe(server.setListItemActive);

export interface Item {
  id: string;
  name: string;
  iconKey: string;
  isActive: boolean;
  group: string;
  plural: string;
  description: string;
  uses: number;
}
export type Lists = Record<ListKind, Item[]>;

/** The choices behind every form and filter: amenities, rider facilities, things to do, kinds of stay and story topics. DPR §10.6 */
export function ListBoard({ lists }: { lists: Lists }) {
  const router = useRouter();
  const toast = useToast();
  const [kind, setKind] = useState<ListKind>("amenities");
  const [editing, setEditing] = useState<Item | "new" | null>(null);
  const [items, setItems] = useState(lists[kind]);
  useEffect(() => setItems(lists[kind]), [lists, kind]);
  const def = LIST_KINDS[kind];
  const icons = def.fields.includes("icon");

  const move = async (i: number, step: number) => {
    const next = [...items];
    const [row] = next.splice(i, 1);
    next.splice(i + step, 0, row!);
    setItems(next);
    const res = await reorderList(kind, next.map((r) => r.id));
    if (!res.ok) {
      setItems(items);
      return toast({ kind: "error", title: "The new order was not saved", body: res.error });
    }
    router.refresh();
  };

  const toggle = async (row: Item, on: boolean) => {
    setItems((all) => all.map((x) => (x.id === row.id ? { ...x, isActive: on } : x)));
    const res = await setListItemActive(kind, row.id, on);
    if (!res.ok) {
      setItems((all) => all.map((x) => (x.id === row.id ? { ...x, isActive: !on } : x)));
      return toast({ kind: "error", title: "Not changed", body: res.error });
    }
    router.refresh();
  };

  return (
    <>
      <PageHeader
        title="Lists"
        description="The choices you tick on a property, and the filters guests use on the website."
        actions={
          <Button variant="primary" icon="plus" onClick={() => setEditing("new")}>
            Add {def.one}
          </Button>
        }
      />
      <Segmented
        id="list-kind"
        value={kind}
        onChange={(k) => {
          setKind(k);
          setItems(lists[k]);
        }}
        options={(Object.keys(LIST_KINDS) as ListKind[]).map((k) => ({ value: k, label: LIST_KINDS[k].label, count: lists[k].length }))}
        className="mb-3"
      />
      <p className="mb-4 px-1 text-subhead text-fg-3">{def.body}</p>
      {items.length ? (
        <Card padded={false} className="max-w-[52rem] overflow-hidden">
          <ul className="divide-y divide-line">
            {items.map((r, i) => (
              <li key={r.id} className="flex items-center gap-1 pr-2 sm:gap-2 sm:pr-4">
                <button type="button" onClick={() => setEditing(r)} className={cn("flex min-w-0 flex-1 items-center gap-3 py-3 pl-4 text-left transition-colors hover:bg-fill sm:pl-5", !r.isActive && "opacity-50")}>
                  {icons && (
                    <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-fill-2 text-fg-2">
                      <Icon name={iconFor(r.iconKey)} size={18} />
                    </span>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-callout font-semibold text-fg">{r.name}</span>
                    <span className="block truncate text-footnote text-fg-3">
                      {[r.group, r.uses ? `on ${r.uses} ${def.usedBy(r.uses)}` : "not used yet"].filter(Boolean).join(", ").replace(/^o|^n/, (c) => c.toUpperCase())}
                    </span>
                  </span>
                  {!r.isActive && <Badge>Off</Badge>}
                </button>
                <IconButton icon="chevronDown" label={`Move ${r.name} up`} size={32} className="rotate-180" disabled={i === 0} onClick={() => move(i, -1)} />
                <IconButton icon="chevronDown" label={`Move ${r.name} down`} size={32} disabled={i === items.length - 1} onClick={() => move(i, 1)} />
                {def.canHide && <Switch checked={r.isActive} onChange={(v) => toggle(r, v)} label={`Offer ${r.name}`} bare />}
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <EmptyState icon="lists" title="Nothing here yet" body={def.body} action={<Button variant="primary" icon="plus" onClick={() => setEditing("new")}>Add {def.one}</Button>} />
        </Card>
      )}
      <Sheet open={Boolean(editing)} onClose={() => setEditing(null)} title={editing === "new" ? `Add ${def.one}` : editing?.name} subtitle={editing && editing !== "new" ? (editing.uses ? `On ${editing.uses} ${def.usedBy(editing.uses)}` : "Not used yet") : def.label} width={460}>
        {editing && (
          <ItemForm key={editing === "new" ? "new" : editing.id} kind={kind} item={editing === "new" ? null : editing} groups={[...new Set(lists[kind].map((r) => r.group).filter(Boolean))]} onDone={() => setEditing(null)} />
        )}
      </Sheet>
    </>
  );
}

const BLANK: Item = { id: "", name: "", iconKey: "check", isActive: true, group: "", plural: "", description: "", uses: 0 };

function ItemForm({ kind, item, groups, onDone }: { kind: ListKind; item: Item | null; groups: string[]; onDone: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const def = LIST_KINDS[kind];
  const has = (f: (typeof def.fields)[number]) => def.fields.includes(f);
  const [v, setV] = useState<Item>(item ?? { ...BLANK, group: groups[0] ?? "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const dirty = JSON.stringify(v) !== JSON.stringify(item ?? { ...BLANK, group: groups[0] ?? "" });
  useUnsaved(dirty && !busy);

  const save = async () => {
    setBusy(true);
    const res = await saveListItem(kind, { id: item?.id, name: v.name, plural: v.plural, group: v.group, description: v.description, iconKey: v.iconKey });
    if (!res.ok) {
      setBusy(false);
      setErrors(res.fields ?? {});
      return toast({ kind: "error", title: res.error });
    }
    toast({ title: item ? "Saved" : `${v.name} added` });
    router.refresh();
    onDone();
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(e) => {
        e.preventDefault();
        if (dirty && !busy) save();
      }}
    >
      <Field label="Name" count={v.name.length} max={40} error={errors.name}>
        <Input value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} autoFocus={!item} />
      </Field>
      {has("plural") && (
        <Field label="Name for more than one" hint={`Used in headings. Empty = “${v.name || "Villa"}s”.`} count={v.plural.length} max={40} error={errors.plural}>
          <Input value={v.plural} onChange={(e) => setV({ ...v, plural: e.target.value })} />
        </Field>
      )}
      {has("group") && (
        <Field label="Heading it goes under" hint={groups.length ? `In use: ${groups.join(", ")}` : undefined} error={errors.group}>
          <Input value={v.group} onChange={(e) => setV({ ...v, group: e.target.value })} list="list-groups" />
          <datalist id="list-groups">
            {groups.map((g) => (
              <option key={g} value={g} />
            ))}
          </datalist>
        </Field>
      )}
      {has("description") && (
        <Field label="In a few words" count={v.description.length} max={160} error={errors.description}>
          <Input value={v.description} onChange={(e) => setV({ ...v, description: e.target.value })} />
        </Field>
      )}
      {has("icon") && (
        <div>
          <p className="mb-2 px-0.5 text-subhead font-medium text-fg-2">Icon</p>
          <div role="radiogroup" aria-label="Icon" className="grid grid-cols-7 gap-1.5 sm:grid-cols-9">
            {LIST_ICONS.map((name) => {
              const on = iconFor(v.iconKey) === name;
              return (
                <button
                  key={name}
                  type="button"
                  role="radio"
                  aria-checked={on}
                  aria-label={name}
                  onClick={() => setV({ ...v, iconKey: name })}
                  className={cn("grid aspect-square place-items-center rounded-[11px] transition active:scale-90", on ? "bg-accent/18 text-accent-text shadow-[inset_0_0_0_1.5px_var(--d-accent)]" : "bg-fill text-fg-2 hover:bg-fill-2")}
                >
                  <Icon name={name} size={19} />
                </button>
              );
            })}
          </div>
        </div>
      )}
      <div className="flex gap-2 border-t border-line pt-5">
        {item && (
          <Button variant="danger" icon="trash" onClick={() => setConfirm(true)}>
            Remove
          </Button>
        )}
        <SaveButton saving={busy} dirty={dirty} onClick={save} label={item ? "Save" : "Add"} className="flex-1" />
      </div>
      <ConfirmDialog
        open={confirm}
        title={`Remove ${item?.name}?`}
        body="It leaves this list for good."
        confirmLabel="Remove"
        onCancel={() => setConfirm(false)}
        onConfirm={async () => {
          const res = await deleteListItem(kind, item!.id);
          setConfirm(false);
          if (!res.ok) return toast({ kind: "error", title: "Not removed", body: res.error });
          toast({ title: `${item!.name} removed` });
          router.refresh();
          onDone();
        }}
      />
    </form>
  );
}
