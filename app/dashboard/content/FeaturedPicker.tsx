"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { closestCenter, DndContext, KeyboardSensor, PointerSensor, TouchSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { arrayMove, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { ButtonLink, Card, CardHeader, EmptyState, FadeImage, IconButton, SaveButton } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { MAX_FEATURED } from "@/lib/cms/sections";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";

const saveFeatured = safe(server.saveFeatured);

export interface FeaturedStay {
  id: string;
  name: string;
  place: string;
  cover: string | null;
  featured: boolean;
}

/** Which stays lead the homepage, dragged into order, with the row as guests will see it. DPR §10.8 */
export function FeaturedPicker({ stays }: { stays: FeaturedStay[] }) {
  const toast = useToast();
  const router = useRouter();
  const saved = stays.filter((s) => s.featured).map((s) => s.id);
  const key = saved.join();
  const [ids, setIds] = useState(saved);
  const [busy, setBusy] = useState(false);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => setIds(saved), [key]);
  const dirty = ids.join() !== key;
  useUnsaved(dirty && !busy);
  const byId = new Map(stays.map((s) => [s.id, s]));
  const chosen = ids.flatMap((id) => byId.get(id) ?? []);
  const rest = stays.filter((s) => !ids.includes(s.id));
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 180, tolerance: 8 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (over && active.id !== over.id) setIds((all) => arrayMove(all, all.indexOf(String(active.id)), all.indexOf(String(over.id))));
  };

  if (!stays.length)
    return (
      <Card>
        <EmptyState icon="properties" title="No live stays yet" body="Publish a property and it can be featured here." action={<ButtonLink href="/dashboard/properties" variant="primary">Properties</ButtonLink>} />
      </Card>
    );

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader
          title="On the homepage"
          description={`Drag to reorder. The first is shown largest. Up to ${MAX_FEATURED}.`}
          action={
            <SaveButton
              saving={busy}
              dirty={dirty}
              onClick={async () => {
                setBusy(true);
                const res = await saveFeatured(ids);
                setBusy(false);
                if (!res.ok) return toast({ kind: "error", title: "Not saved", body: res.error });
                toast({ title: "Featured stays updated", body: "Live on the homepage now." });
                router.refresh();
              }}
            />
          }
        />
        {chosen.length ? (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
            <SortableContext items={ids} strategy={verticalListSortingStrategy}>
              <ol className="space-y-2">
                {chosen.map((s, i) => (
                  <ChosenRow key={s.id} stay={s} place={i + 1} onRemove={() => setIds((all) => all.filter((x) => x !== s.id))} />
                ))}
              </ol>
            </SortableContext>
          </DndContext>
        ) : (
          <p className="rounded-[14px] bg-fill p-4 text-subhead text-fg-3">None chosen. The homepage leaves this part out until you add one.</p>
        )}
      </Card>

      {rest.length > 0 && (
        <Card>
          <CardHeader title="Other live stays" />
          <ul className="space-y-2">
            {rest.map((s) => (
              <li key={s.id} className="flex items-center gap-3 rounded-[14px] bg-fill p-2">
                <Thumb stay={s} />
                <Name stay={s} />
                <IconButton icon="plus" label={`Feature ${s.name}`} disabled={ids.length >= MAX_FEATURED} onClick={() => setIds((all) => [...all, s.id])} />
              </li>
            ))}
          </ul>
        </Card>
      )}

      {chosen.length > 0 && (
        <div>
          <p className="mb-2 px-1 text-subhead font-semibold text-fg-2">How it will look</p>
          <div className={cn("grid gap-3 rounded-[20px] bg-[#070e1a] p-4", chosen.length > 2 && "sm:grid-cols-3")}>
            {chosen.map((s, i) => (
              <div key={s.id} className={cn(i === 0 && chosen.length > 2 && "sm:col-span-3")}>
                <div className={cn("relative overflow-hidden rounded-[12px] bg-white/5", i === 0 || chosen.length < 3 ? "aspect-[21/9]" : "aspect-[4/3]")}>
                  {s.cover && <FadeImage src={s.cover} alt="" fill sizes="(min-width: 640px) 50vw, 100vw" className="object-cover" />}
                </div>
                <p className="mt-2 truncate font-display text-[0.9375rem] font-bold text-white">{s.name}</p>
                <p className="truncate text-[0.75rem] text-white/60">{s.place}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Thumb({ stay }: { stay: FeaturedStay }) {
  return <span className="relative h-11 w-16 shrink-0 overflow-hidden rounded-[9px] bg-fill-2">{stay.cover && <FadeImage src={stay.cover} alt="" fill sizes="64px" className="pointer-events-none object-cover" draggable={false} />}</span>;
}

function Name({ stay }: { stay: FeaturedStay }) {
  return (
    <span className="min-w-0 flex-1">
      <span className="block truncate text-callout font-semibold text-fg">{stay.name}</span>
      <span className="block truncate text-footnote text-fg-3">{stay.place}</span>
    </span>
  );
}

function ChosenRow({ stay, place, onRemove }: { stay: FeaturedStay; place: number; onRemove: () => void }) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({ id: stay.id });
  return (
    <li ref={setNodeRef} style={{ transform: CSS.Translate.toString(transform), transition }} className={cn("flex items-center gap-1 rounded-[14px] bg-fill p-2", isDragging && "relative z-10 shadow-lift")}>
      <button type="button" {...attributes} {...listeners} aria-label={`Move ${stay.name}, now ${place}`} className="flex min-w-0 flex-1 cursor-grab touch-none items-center gap-3 text-left active:cursor-grabbing">
        <AdminIcon name="grip" size={16} className="ml-1 shrink-0 text-fg-4" />
        <Thumb stay={stay} />
        <Name stay={stay} />
      </button>
      <IconButton icon="minus" label={`Stop featuring ${stay.name}`} onClick={onRemove} />
    </li>
  );
}
