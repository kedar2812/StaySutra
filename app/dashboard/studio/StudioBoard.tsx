"use client";

import Image from "next/image";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, TouchSensor, closestCenter, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { SortableContext, arrayMove, rectSortingStrategy, sortableKeyboardCoordinates, useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { Badge, Button, ButtonLink, Card, EmptyState, FadeImage, Field, Input, PageHeader, PhotoBadge, SaveButton, Switch, Textarea } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { Sheet } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { DropZone, MediaPicker, UploadTiles, useUploader } from "@/components/admin/media-picker";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";

const addStudioPhotos = safe(server.addStudioPhotos);
const removeStudioPhoto = safe(server.removeStudioPhoto);
const reorderStudio = safe(server.reorderStudio);
const restoreStudioPhoto = safe(server.restoreStudioPhoto);
const updateStudioPhoto = safe(server.updateStudioPhoto);

export interface StudioRow {
  id: string;
  mediaId: string;
  src: string;
  alt: string;
  width: number;
  height: number;
  title: string;
  caption: string;
  location: string;
  series: string;
  isPublished: boolean;
}

/**
 * The Studio, managed: the owner's photographs for the portfolio page.
 * Drop them in (they are kept at 4096px for full-screen zoom), drag them into
 * order, give each a title, a place and a series. Hidden ones stay here and
 * off the website.
 */
export function StudioBoard({ initial }: { initial: StudioRow[] }) {
  const router = useRouter();
  const toast = useToast();
  const [photos, setPhotos] = useState(initial);
  const [open, setOpen] = useState<StudioRow | null>(null);
  const [picker, setPicker] = useState(false);
  const [dragging, setDragging] = useState<string | null>(null);
  useEffect(() => setPhotos(initial), [initial]);

  const add = useCallback(
    async (ids: string[]) => {
      const res = await addStudioPhotos(ids);
      if (!res.ok) return toast({ kind: "error", title: res.error });
      router.refresh();
    },
    [router, toast],
  );
  const { uploads, start, dismiss, retry, cancel } = useUploader("Studio", useCallback((item) => add([item.id]), [add]), "studio");

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = async (e: DragEndEvent) => {
    setDragging(null);
    if (!e.over || e.active.id === e.over.id) return;
    const before = photos;
    const next = arrayMove(photos, photos.findIndex((p) => p.id === e.active.id), photos.findIndex((p) => p.id === e.over!.id));
    setPhotos(next);
    const res = await reorderStudio(next.map((p) => p.id));
    if (!res.ok) {
      setPhotos(before);
      toast({ kind: "error", title: "The new order was not saved", body: res.error });
    }
  };

  const series = useMemo(() => [...new Set(photos.map((p) => p.series).filter(Boolean))].sort(), [photos]);
  const live = photos.filter((p) => p.isPublished).length;
  const active = photos.find((p) => p.id === dragging);

  return (
    <>
      <PageHeader
        title="Studio"
        description="The owner’s photography, shown as a portfolio on the website. Photographs here keep their full resolution, so visitors can zoom right in."
        actions={
          <>
            <ButtonLink href="/studio" external variant="plain" icon="globe">
              View page
            </ButtonLink>
            <Button variant="secondary" icon="media" onClick={() => setPicker(true)}>
              From library
            </Button>
          </>
        }
      />

      {!photos.length && (
        <div className="mb-5 flex items-start gap-3 rounded-[18px] bg-note/10 p-4">
          <AdminIcon name="info" size={18} className="mt-0.5 shrink-0 text-note-text" />
          <p className="text-callout leading-relaxed text-fg-2">
            Until the first photograph is added here, the Studio page shows a placeholder set drawn from the website’s own photography. Add yours and it shows only yours.
          </p>
        </div>
      )}

      <DropZone onFiles={start} compact={photos.length > 0} label="Drop photographs here, or choose them" />

      {photos.length > 0 && (
        <div className="mb-3 mt-6 flex flex-wrap items-center gap-2 px-1 text-subhead text-fg-3">
          <span>
            <span className="font-semibold text-fg">{live}</span> on the website{photos.length - live ? ` · ${photos.length - live} hidden` : ""}
          </span>
          {series.length > 0 && <span className="text-fg-4">—</span>}
          {series.map((s) => (
            <Badge key={s}>{s}</Badge>
          ))}
          <span className="ml-auto hidden sm:inline">Drag to reorder</span>
        </div>
      )}

      {photos.length || uploads.length ? (
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={(e) => setDragging(String(e.active.id))} onDragEnd={onDragEnd} onDragCancel={() => setDragging(null)}>
          <SortableContext items={photos.map((p) => p.id)} strategy={rectSortingStrategy}>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 2xl:grid-cols-5">
              <UploadTiles uploads={uploads} onDismiss={dismiss} onRetry={retry} onCancel={cancel} aspect="aspect-square" />
              {photos.map((p, i) => (
                <SortableTile key={p.id} photo={p} index={i} onOpen={() => setOpen(p)} />
              ))}
            </div>
          </SortableContext>
          <DragOverlay dropAnimation={{ duration: 260, easing: "cubic-bezier(0.2, 0.9, 0.1, 1)" }}>
            {active ? (
              <div className="relative aspect-square scale-[1.04] overflow-hidden rounded-[16px] shadow-lift ring-2 ring-accent">
                <Image src={active.src} alt="" fill sizes="300px" className="object-cover" />
              </div>
            ) : null}
          </DragOverlay>
        </DndContext>
      ) : (
        <Card className="mt-6">
          <EmptyState icon="image" title="No photographs yet" body="Drop the first ones above. Each keeps its full resolution for the zoomable viewer on the website." />
        </Card>
      )}

      <Sheet open={Boolean(open)} onClose={() => setOpen(null)} title={open?.title || "Photograph"} subtitle={open ? `${open.width} × ${open.height}` : ""} width={560}>
        {open && (
          <PhotoForm
            key={open.id}
            photo={open}
            series={series}
            onSaved={(next) => {
              setPhotos((all) => all.map((x) => (x.id === next.id ? next : x)));
              setOpen(next);
            }}
            onRemoved={async (id) => {
              setOpen(null);
              setPhotos((all) => all.filter((x) => x.id !== id));
              const res = await removeStudioPhoto(id);
              if (!res.ok) {
                router.refresh();
                return toast({ kind: "error", title: res.error });
              }
              toast({
                title: "Taken off the Studio",
                body: "It is still in the media library.",
                undo: async () => {
                  if (!(await restoreStudioPhoto(res.data)).ok) return toast({ kind: "error", title: "Could not undo that", body: "Check your internet and try again." });
                  router.refresh();
                },
              });
            }}
          />
        )}
      </Sheet>

      <MediaPicker open={picker} onClose={() => setPicker(false)} onPick={(items) => items.length && add(items.map((m) => m.id))} multiple title="Add to the Studio" folder="Studio" />
    </>
  );
}

function SortableTile({ photo: p, index, onOpen }: { photo: StudioRow; index: number; onOpen: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: p.id });
  return (
    <div ref={setNodeRef} style={{ transform: CSS.Transform.toString(transform), transition }} className={cn(isDragging && "opacity-30")}>
      <button
        type="button"
        onClick={onOpen}
        {...attributes}
        {...listeners}
        className="group relative block aspect-square w-full touch-none overflow-hidden rounded-[16px] bg-fill-2 text-left active:cursor-grabbing"
      >
        <FadeImage src={p.src} alt={p.alt} fill sizes="(min-width:1024px) 22vw, 45vw" className={cn("pointer-events-none object-cover transition-transform duration-500 group-hover:scale-[1.04]", !p.isPublished && "opacity-40 grayscale")} draggable={false} />
        <span className="absolute left-2 top-2 grid h-6 min-w-6 place-items-center rounded-full bg-black/55 px-1.5 text-caption font-bold text-white backdrop-blur">{index + 1}</span>
        <span className="absolute right-2 top-2 flex gap-1">{!p.isPublished && <PhotoBadge tone="neutral">Hidden</PhotoBadge>}</span>
        <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-3 pb-2.5 pt-8 text-white">
          <span className="block truncate text-subhead font-semibold">{p.title || <span className="text-white/60">No title</span>}</span>
          {(p.location || p.series) && <span className="block truncate text-caption text-white/75">{[p.location, p.series].filter(Boolean).join(" · ")}</span>}
        </span>
      </button>
    </div>
  );
}

function PhotoForm({ photo, series, onSaved, onRemoved }: { photo: StudioRow; series: string[]; onSaved: (p: StudioRow) => void; onRemoved: (id: string) => void }) {
  const toast = useToast();
  const [d, setD] = useState(photo);
  const [busy, setBusy] = useState(false);
  const dirty = JSON.stringify(d) !== JSON.stringify(photo);
  useUnsaved(dirty && !busy);
  const set = <K extends keyof StudioRow>(k: K, v: StudioRow[K]) => setD((cur) => ({ ...cur, [k]: v }));

  const save = async () => {
    setBusy(true);
    const res = await updateStudioPhoto({ id: d.id, title: d.title, caption: d.caption, location: d.location, series: d.series, isPublished: d.isPublished });
    setBusy(false);
    if (!res.ok) return toast({ kind: "error", title: res.error });
    onSaved(d);
    toast({ title: "Saved", body: d.isPublished ? "Live on the Studio page." : "Hidden from the website." });
  };

  return (
    <div className="space-y-5">
      <div className="relative overflow-hidden rounded-[18px] bg-black" style={{ aspectRatio: `${photo.width} / ${photo.height}`, maxHeight: "22rem" }}>
        <Image src={photo.src} alt={photo.alt} fill sizes="520px" className="object-contain" />
      </div>
      <Field label="Title" count={d.title.length} max={80}>
        <Input value={d.title} onChange={(e) => set("title", e.target.value)} placeholder="Above the valley" />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Where">
          <Input value={d.location} onChange={(e) => set("location", e.target.value)} placeholder="Tamhini Ghat" leading={<AdminIcon name="pin" size={15} />} />
        </Field>
        <Field label="Series" hint={series.length ? `Existing: ${series.join(", ")}` : "Groups photographs on the page"}>
          <Input value={d.series} onChange={(e) => set("series", e.target.value)} list="studio-series" placeholder="Roads" />
          <datalist id="studio-series">
            {series.map((s) => (
              <option key={s} value={s} />
            ))}
          </datalist>
        </Field>
      </div>
      <Field label="Caption" hint="Optional. Shown under the photograph when it is opened." count={d.caption.length} max={600}>
        <Textarea value={d.caption} onChange={(e) => set("caption", e.target.value)} className="min-h-[5rem]" />
      </Field>
      <div className="rounded-[16px] bg-fill p-4">
        <Switch checked={d.isPublished} onChange={(v) => set("isPublished", v)} label="Show on the website" description="Hidden photographs stay here, in order, and off the Studio page." />
      </div>
      <AnimatePresence>
        {!photo.alt && (
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex items-start gap-2 rounded-[14px] bg-caution/12 px-3.5 py-2.5 text-subhead text-caution-text">
            <AdminIcon name="alert" size={15} className="mt-0.5 shrink-0" />
            This photograph has no description in the media library. Add one there — it is what Google and screen readers use.
          </motion.p>
        )}
      </AnimatePresence>
      <div className="flex gap-2 border-t border-line pt-5">
        <Button variant="danger" icon="trash" onClick={() => onRemoved(photo.id)}>
          Remove
        </Button>
        <SaveButton saving={busy} dirty={dirty} onClick={save} className="flex-1" />
      </div>
    </div>
  );
}
