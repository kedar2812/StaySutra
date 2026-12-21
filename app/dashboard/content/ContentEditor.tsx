"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Badge, Button, ButtonLink, FadeImage, Field, Input, PageHeader, SaveButton, Segmented, Textarea } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { useToast } from "@/components/admin/toast";
import { guarded, useUnsaved } from "@/components/admin/unsaved";
import { MediaPicker } from "@/components/admin/media-picker";
import { getAt, setAt, type FieldDef, type SectionDef } from "@/lib/cms/sections";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";
import { FeaturedPicker, type FeaturedStay } from "./FeaturedPicker";

const resetSection = safe(server.resetSection);
const saveSection = safe(server.saveSection);
const saveSlot = safe(server.saveSlot);

type Slot = { key: string; label: string; page: string; ratio: string; media: { id: string; src: string; alt: string } | null };

/**
 * The website, edited in place: the words on each page, the photograph in
 * every slot. Contact details live in Settings. Each section saves on its
 * own, so a typo fix never waits on a half-finished rewrite.
 */
export function ContentEditor({
  sections,
  slots,
  website,
  stays,
}: {
  website: string;
  stays: FeaturedStay[];
  sections: { def: SectionDef; values: Record<string, unknown>; editedAt: string | null }[];
  slots: Slot[];
}) {
  const [tab, setTab] = useState<"words" | "photos" | "featured">("words");
  const pages = [...new Set(sections.map((s) => s.def.page))];
  return (
    <>
      <PageHeader
        title="Site content"
        description="Changes go live the moment you save — no developer, no waiting."
        actions={
          <ButtonLink href={website} external variant="plain" icon="globe">
            Open website
          </ButtonLink>
        }
      />
      <Segmented
        id="content-tabs"
        value={tab}
        onChange={(t) => t !== tab && guarded(() => setTab(t))}
        options={[
          { value: "words", label: "Words", icon: "edit" },
          { value: "photos", label: "Page photos", icon: "image" },
          { value: "featured", label: "Featured stays", icon: "star" },
        ]}
        className="mb-6"
      />
      <AnimatePresence mode="wait" initial={false}>
        <motion.div key={tab} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, transition: { duration: 0.08 } }} transition={{ type: "spring", bounce: 0, duration: 0.3 }} className="max-w-[52rem]">
          {tab === "featured" && <FeaturedPicker stays={stays} />}
          {tab === "words" && (
            <div className="space-y-7">
              {pages.map((page) => (
                <section key={page}>
                  <h2 className="mb-2.5 px-1 text-headline text-fg">{page}</h2>
                  <div className="overflow-hidden rounded-[20px] bg-panel shadow-tile">
                    {sections
                      .filter((s) => s.def.page === page)
                      .map((s, i) => (
                        <SectionRow key={s.def.key} def={s.def} initial={s.values} editedAt={s.editedAt} first={i === 0} />
                      ))}
                  </div>
                </section>
              ))}
            </div>
          )}
          {tab === "photos" && <PhotoSlots slots={slots} />}
        </motion.div>
      </AnimatePresence>
    </>
  );
}

function SectionRow({ def, initial, editedAt, first }: { def: SectionDef; initial: Record<string, unknown>; editedAt: string | null; first: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState(initial);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(values) !== JSON.stringify(initial);
  useUnsaved(dirty && !busy);
  // After a save or a restore, show exactly what the website now has.
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) return;
    settled.current = false;
    setValues(initial);
  }, [initial]);

  const save = async () => {
    setBusy(true);
    const res = await saveSection(def.key, values);
    setBusy(false);
    if (!res.ok) return toast({ kind: "error", title: res.error });
    if (res.data.errors) {
      setErrors(res.data.errors);
      return toast({ kind: "error", title: "Some lines are too long or empty" });
    }
    setErrors({});
    settled.current = true;
    toast({ title: `${def.title} updated`, body: "Live on the website now." });
    router.refresh();
  };

  return (
    <div className={cn(!first && "border-t border-line")}>
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full items-center gap-4 px-5 py-4 text-left transition-colors hover:bg-fill sm:px-6" aria-expanded={open}>
        <div className="min-w-0 flex-1">
          <p className="text-callout font-semibold text-fg">{def.title}</p>
          <p className="mt-0.5 truncate text-subhead text-fg-3">{def.description}</p>
        </div>
        {dirty && (
          <Badge tone="warn" dot>
            Unsaved
          </Badge>
        )}
        {editedAt && !dirty && <Badge tone="gold">Edited</Badge>}
        <motion.span animate={{ rotate: open ? 90 : 0 }} transition={{ type: "spring", bounce: 0, duration: 0.3 }} className="text-fg-4">
          <AdminIcon name="chevronRight" size={18} />
        </motion.span>
      </button>
      <AnimatePresence initial={false}>
        {open && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.38 }} className="overflow-hidden">
            <div className="space-y-5 bg-fill/40 px-5 pb-5 pt-4 sm:px-6">
              {def.fields.map((f) => (
                <FieldEditor key={f.path} field={f} values={values} errors={errors} onChange={(path, v) => setValues((cur) => setAt(cur, path, v))} />
              ))}
              <div className="flex items-center justify-between gap-2 pt-1">
                {editedAt ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    icon="refresh"
                    onClick={async () => {
                      const res = await resetSection(def.key);
                      if (!res.ok) return toast({ kind: "error", title: res.error });
                      setErrors({});
                      settled.current = true;
                      toast({ title: "Original words restored" });
                      router.refresh();
                    }}
                  >
                    Restore original
                  </Button>
                ) : (
                  <span />
                )}
                <div className="flex gap-2">
                  {dirty && (
                    <Button
                      variant="ghost"
                      onClick={() => {
                        setValues(initial);
                        setErrors({});
                      }}
                    >
                      Discard
                    </Button>
                  )}
                  <SaveButton saving={busy} dirty={dirty} onClick={save} />
                </div>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function FieldEditor({ field: f, values, errors, onChange }: { field: FieldDef; values: Record<string, unknown>; errors: Record<string, string>; onChange: (path: string, v: unknown) => void }) {
  if (f.kind === "text") {
    const v = String(getAt(values, f.path) ?? "");
    return (
      <Field label={f.label} hint={f.hint} count={v.length} max={f.max} error={errors[f.path]}>
        {f.multiline ? (
          <Textarea value={v} onChange={(e) => onChange(f.path, e.target.value)} className="min-h-[5.5rem]" />
        ) : (
          <Input value={v} onChange={(e) => onChange(f.path, e.target.value)} />
        )}
      </Field>
    );
  }
  if (f.kind === "lines") {
    const lines = (getAt(values, f.path) as string[]) ?? [];
    return (
      <Field label={f.label} hint={f.hint}>
        <div className="space-y-2">
          {Array.from({ length: f.count }, (_, i) => (
            <Input
              key={i}
              value={lines[i] ?? ""}
              onChange={(e) => onChange(f.path, Object.assign([...lines], { [i]: e.target.value }))}
              invalid={Boolean(errors[`${f.path}.${i}`])}
              trailing={<span className={cn("pr-1.5 text-footnote tabular-nums", (lines[i]?.length ?? 0) > f.max ? "font-semibold text-neg-text" : "text-fg-4")}>{lines[i]?.length ?? 0}/{f.max}</span>}
              className="pr-16"
            />
          ))}
        </div>
      </Field>
    );
  }
  const rows = (getAt(values, f.path) as Record<string, string>[]) ?? [];
  return (
    <div>
      <p className="mb-2 px-0.5 text-subhead font-medium text-fg-2">{f.label}</p>
      <div className="space-y-2.5">
        {rows.map((row, i) => (
          <div key={i} className="rounded-[16px] bg-panel p-4 shadow-tile">
            <p className="mb-3 text-footnote font-semibold text-fg-3">
              {f.itemLabel} {i + 1}
            </p>
            <div className="space-y-3">
              {f.fields.map((sub) => {
                const v = row[sub.key] ?? "";
                const set = (val: string) => onChange(f.path, rows.map((r, j) => (j === i ? { ...r, [sub.key]: val } : r)));
                return (
                  <Field key={sub.key} label={sub.label} count={v.length} max={sub.max} error={errors[`${f.path}.${i}.${sub.key}`]}>
                    {sub.multiline ? <Textarea value={v} onChange={(e) => set(e.target.value)} className="min-h-[4.5rem]" /> : <Input value={v} onChange={(e) => set(e.target.value)} />}
                  </Field>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PhotoSlots({ slots }: { slots: Slot[] }) {
  const toast = useToast();
  const router = useRouter();
  const [picking, setPicking] = useState<Slot | null>(null);
  const pages = [...new Set(slots.map((s) => s.page))];

  const change = async (slot: Slot, mediaId: string | null) => {
    const res = await saveSlot(slot.key, mediaId);
    if (!res.ok) return toast({ kind: "error", title: res.error });
    router.refresh();
    toast({
      title: `${slot.label} updated`,
      undo: async () => {
        if (!(await saveSlot(slot.key, res.data.previous)).ok) return toast({ kind: "error", title: "Could not undo that", body: "Check your internet and try again." });
        router.refresh();
      },
    });
  };

  return (
    <div className="space-y-7">
      {pages.map((page) => (
        <section key={page}>
          <h2 className="mb-2.5 px-1 text-headline text-fg">{page}</h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {slots
              .filter((s) => s.page === page)
              .map((s) => (
                <div key={s.key} className="overflow-hidden rounded-[20px] bg-panel shadow-tile">
                  <button type="button" onClick={() => setPicking(s)} className="group relative block aspect-[16/9] w-full overflow-hidden bg-fill-2">
                    {s.media ? (
                      <FadeImage src={s.media.src} alt={s.media.alt} fill sizes="(min-width:1024px) 20vw, 45vw" className="object-cover transition-transform duration-[700ms] ease-[var(--ease-emph)] group-hover:scale-[1.05]" />
                    ) : (
                      <span className="grid size-full place-items-center bg-[repeating-linear-gradient(135deg,var(--d-fill)_0_8px,transparent_8px_16px)] text-subhead font-medium text-fg-3">Brand pattern</span>
                    )}
                    <span className="absolute inset-0 grid place-items-center bg-black/0 opacity-0 transition-[background-color,opacity] duration-200 group-hover:bg-black/35 group-hover:opacity-100">
                      <span className="flex items-center gap-1.5 rounded-full bg-white/95 px-3.5 py-1.5 text-subhead font-semibold text-black">
                        <AdminIcon name="image" size={15} />
                        Change
                      </span>
                    </span>
                  </button>
                  <div className="flex items-center justify-between gap-2 px-4 py-3">
                    <p className="truncate text-callout font-medium text-fg">{s.label}</p>
                    {s.media && (
                      <button type="button" onClick={() => change(s, null)} className="shrink-0 text-footnote font-semibold text-accent-text hover:opacity-80">
                        Use pattern
                      </button>
                    )}
                  </div>
                </div>
              ))}
          </div>
        </section>
      ))}
      <MediaPicker open={Boolean(picking)} onClose={() => setPicking(null)} onPick={([m]) => m && picking && change(picking, m.id)} title={picking ? `Photo for: ${picking.label}` : ""} folder="Website" />
    </div>
  );
}
