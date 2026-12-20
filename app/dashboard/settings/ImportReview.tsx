"use client";

import { useState } from "react";
import Image from "next/image";
import { Button, Segmented } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import type { Choices, Pick, Plan } from "@/lib/server/backup/restore";
import { cn, plural } from "@/lib/utils";

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const PICKS = [
  { value: "keep" as Pick, label: "Keep current" },
  { value: "replace" as Pick, label: "Use backup" },
];
const SHOWN = 100;

/** What an import would do, and a decision for everything that is already here but different. */
export function ImportReview({ plan, onImport, onCancel }: { plan: Plan; onImport: (c: Choices) => void; onCancel: () => void }) {
  const [groups, setGroups] = useState<Choices["groups"]>({});
  const [items, setItems] = useState<Choices["items"]>({});
  const [duplicates, setDuplicates] = useState<Choices["duplicates"]>("skip");
  const [open, setOpen] = useState<string | null>(null);

  const clashes = plan.groups.filter((g) => g.conflicts.length);
  const added = plan.groups.filter((g) => g.added);
  const same = plan.groups.reduce((n, g) => n + g.same, 0);
  const nothing = !clashes.length && !added.length && !plan.duplicates.length;

  const setGroup = (id: Plan["groups"][number]["id"], pick: Pick) => {
    setGroups((g) => ({ ...g, [id]: pick }));
    // A choice for the whole group replaces the ones made inside it.
    const own = new Set(plan.groups.find((g) => g.id === id)!.conflicts.map((c) => c.id));
    setItems((all) => Object.fromEntries(Object.entries(all).filter(([k]) => !own.has(k))));
  };

  return (
    <div className="space-y-6">
      <div className="rounded-[16px] bg-fill p-4">
        <p className="text-callout font-semibold text-fg">Backup from {when.format(new Date(plan.createdAt))}</p>
        <p className="mt-0.5 text-subhead text-fg-3">
          {plan.createdBy && `Made by ${plan.createdBy}. `}
          {plan.photosIncluded ? "Photos included." : "Records only, no photo files."}
        </p>
      </div>

      {nothing && (
        <p className="flex items-center gap-2 text-callout text-fg-2">
          <AdminIcon name="checkCircle" size={18} className="shrink-0 text-pos-text" />
          Everything in this backup is already here. There is nothing to import.
        </p>
      )}

      {added.length > 0 && (
        <section>
          <h3 className="text-callout font-semibold text-fg">Will be added</h3>
          <p className="mt-1 text-subhead text-fg-2">{added.map((g) => `${g.label}: ${g.added}`).join("  ·  ")}</p>
        </section>
      )}

      {clashes.length > 0 && (
        <section>
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h3 className="text-callout font-semibold text-fg">Already here, but different</h3>
              <p className="mt-1 text-subhead text-fg-3">Keep what you have now, or replace it with the version in the backup.</p>
            </div>
            {clashes.length > 1 && (
              <span className="flex gap-1.5">
                {PICKS.map((p) => (
                  <Button key={p.value} size="sm" variant="ghost" onClick={() => clashes.forEach((g) => setGroup(g.id, p.value))}>
                    {p.value === "keep" ? "Keep all" : "Replace all"}
                  </Button>
                ))}
              </span>
            )}
          </div>
          <ul className="mt-3 overflow-hidden rounded-[16px] shadow-[inset_0_0_0_1px_var(--d-line-2)]">
            {clashes.map((g) => {
              const pick = groups[g.id] ?? "keep";
              const mixed = g.conflicts.some((c) => items[c.id] && items[c.id] !== pick);
              return (
                <li key={g.id} className="border-t border-line first:border-t-0">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
                    <button type="button" aria-expanded={open === g.id} onClick={() => setOpen(open === g.id ? null : g.id)} className="flex min-w-0 flex-1 basis-44 items-center gap-2 text-left">
                      <AdminIcon name="chevronRight" size={14} className={cn("shrink-0 text-fg-3 transition-transform", open === g.id && "rotate-90")} />
                      <span className="min-w-0">
                        <span className="block text-callout font-medium text-fg">{g.label}</span>
                        <span className="block text-footnote text-fg-3">
                          {g.conflicts.length} {g.conflicts.length === 1 ? "differs" : "differ"}
                          {mixed && ", chosen one by one"}
                        </span>
                      </span>
                    </button>
                    <Segmented id={`pick-${g.id}`} size="sm" value={pick} onChange={(v) => setGroup(g.id, v)} options={PICKS} />
                  </div>
                  {open === g.id && (
                    <ul className="bg-fill/50 px-4 pb-2">
                      {g.conflicts.slice(0, SHOWN).map((c, i) => (
                        <li key={c.id} className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-line py-2.5">
                          <span className="min-w-0 flex-1 basis-44">
                            <span className="block truncate text-subhead font-medium text-fg">{c.title}</span>
                            <span className="block text-footnote text-fg-3">
                              {[c.here && `Here: ${when.format(new Date(c.here))}`, c.backup && `Backup: ${when.format(new Date(c.backup))}`].filter(Boolean).join("  ·  ")}
                            </span>
                          </span>
                          <Segmented id={`pick-${g.id}-${i}`} size="sm" value={items[c.id] ?? pick} onChange={(v) => setItems((all) => ({ ...all, [c.id]: v }))} options={PICKS} />
                        </li>
                      ))}
                      {g.conflicts.length > SHOWN && <li className="border-t border-line py-2.5 text-footnote text-fg-3">And {g.conflicts.length - SHOWN} more, which follow the choice above.</li>}
                    </ul>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      {plan.duplicates.length > 0 && (
        <section>
          <h3 className="text-callout font-semibold text-fg">{plural(plan.duplicates.length, "duplicate photo")}</h3>
          <p className="mt-1 text-subhead text-fg-3">The exact same pictures are already in your library. Keep one of each, or add the copies too.</p>
          <div className="no-scrollbar mt-3 flex gap-2 overflow-x-auto">
            {plan.duplicates.slice(0, 12).map((d, i) => (
              <Image key={i} src={d.src} alt={d.title} width={96} height={72} className="h-[72px] w-24 shrink-0 rounded-[10px] object-cover" />
            ))}
          </div>
          <Segmented
            id="duplicates"
            size="sm"
            className="mt-3"
            value={duplicates}
            onChange={setDuplicates}
            options={[
              { value: "skip", label: "Keep one of each" },
              { value: "both", label: "Keep both" },
            ]}
          />
        </section>
      )}

      {same > 0 && !nothing && <p className="text-subhead text-fg-3">{plural(same, "record")} already the same. Nothing here is deleted.</p>}

      <div className="flex gap-2">
        <Button variant="ghost" onClick={onCancel}>
          {nothing ? "Close" : "Cancel"}
        </Button>
        {!nothing && (
          <Button variant="primary" icon="upload" onClick={() => onImport({ groups, items, duplicates })}>
            Import
          </Button>
        )}
      </div>
    </div>
  );
}
