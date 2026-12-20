"use client";

import Image from "next/image";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion } from "motion/react";
import { Icon } from "@/components/primitives/Icon";
import { lockScroll } from "@/lib/scroll-lock";
import { cn } from "@/lib/utils";
import type { StudioItem } from "@/lib/studio";
import { Viewer } from "./Viewer";

/**
 * The Studio wall. A masonry of photographs at their own proportions — no
 * crop decides what the photographer meant — filtered by series, each rising
 * into place as it scrolls into view.
 *
 * The grid shows modern, compressed renditions (AVIF where the browser takes
 * it, WebP otherwise) at the size they are shown. Opening one grows it out of
 * its tile into the viewer, which then loads the full-quality original.
 *
 * Photographs are not offered for download: no right-click menu, no drag,
 * no long-press save on a phone. (Nothing on the web can stop a screenshot;
 * this removes the easy ways.)
 */
export function StudioGallery({ photos }: { photos: StudioItem[] }) {
  const reduced = useReducedMotion();
  const series = useMemo(() => [...new Set(photos.map((p) => p.series).filter((s): s is string => Boolean(s)))], [photos]);
  const [filter, setFilter] = useState<string | null>(null);
  const [open, setOpen] = useState<number | null>(null);
  const [entry, setEntry] = useState<string | null>(null);
  const shown = useMemo(() => (filter ? photos.filter((p) => p.series === filter) : photos), [photos, filter]);
  const [box, cols] = useColumns();

  // Shortest column first, so the wall ends level.
  const columns = useMemo(() => {
    const out: { item: StudioItem; index: number }[][] = Array.from({ length: cols }, () => []);
    const heights = Array(cols).fill(0) as number[];
    shown.forEach((item, index) => {
      const c = heights.indexOf(Math.min(...heights));
      out[c]!.push({ item, index });
      heights[c]! += item.height / item.width;
    });
    return out;
  }, [shown, cols]);

  useEffect(() => {
    if (open === null) return;
    return lockScroll();
  }, [open]);

  return (
    <LayoutGroup>
      {series.length > 1 && (
        <nav aria-label="Series" className="mb-8 flex flex-wrap gap-2 lg:mb-12">
          {[null, ...series].map((s) => {
            const on = filter === s;
            return (
              <button
                key={s ?? "all"}
                type="button"
                onClick={() => setFilter(s)}
                aria-pressed={on}
                className={cn(
                  "press relative inline-flex min-h-11 items-center rounded-pill px-5 text-[0.875rem] font-medium transition-colors",
                  on ? "text-gold-ink" : "text-text-mid hover:text-text-hi",
                )}
              >
                {on && <motion.span layoutId="studio-filter" className="absolute inset-0 rounded-pill bg-gold-500" transition={{ type: "spring", bounce: 0.15, duration: 0.45 }} />}
                {!on && <span className="absolute inset-0 rounded-pill border border-[color:var(--hairline-str)]" />}
                <span className="relative">{s ?? "All"}</span>
                <span className={cn("relative ml-2 tabular-nums", on ? "text-gold-ink/70" : "text-text-low")}>
                  {s ? photos.filter((p) => p.series === s).length : photos.length}
                </span>
              </button>
            );
          })}
        </nav>
      )}

      <div
        ref={box}
        className="flex select-none gap-3 sm:gap-4 lg:gap-5 [-webkit-touch-callout:none]"
        onContextMenu={(e) => e.preventDefault()}
      >
        {columns.map((col, ci) => (
          <div key={ci} className="flex min-w-0 flex-1 flex-col gap-3 sm:gap-4 lg:gap-5">
            <AnimatePresence mode="popLayout" initial={false}>
              {col.map(({ item, index }, ri) => (
                <motion.figure
                  key={item.id}
                  layout={reduced ? false : "position"}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 40, scale: 0.97 }}
                  whileInView={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.96, transition: { duration: 0.2 } }}
                  viewport={{ once: true, amount: 0.12 }}
                  transition={{ type: "spring", bounce: 0, duration: 0.8, delay: reduced ? 0 : Math.min(ri, 3) * 0.04 + ci * 0.07 }}
                  className="m-0"
                >
                  <Tile
                    item={item}
                    hidden={open !== null && shown[open]?.id === item.id && item.id === entry}
                    onOpen={() => {
                      setEntry(item.id);
                      setOpen(index);
                    }}
                    priority={index < 3}
                  />
                </motion.figure>
              ))}
            </AnimatePresence>
          </div>
        ))}
      </div>

      <AnimatePresence>
        {open !== null && shown[open] && (
          <Viewer
            key="viewer"
            items={shown}
            index={open}
            entryId={entry ?? ""}
            onIndex={setOpen}
            onClose={() => setOpen(null)}
          />
        )}
      </AnimatePresence>
    </LayoutGroup>
  );
}

function Tile({ item, onOpen, hidden, priority }: { item: StudioItem; onOpen: () => void; hidden: boolean; priority: boolean }) {
  const [loaded, setLoaded] = useState(false);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${item.title ?? item.alt}`}
      className="group relative block w-full cursor-zoom-in rounded-card bg-ink-800 text-left outline-offset-4"
      style={{ aspectRatio: `${item.width} / ${item.height}` }}
    >
      <motion.div
        layoutId={`studio-${item.id}`}
        className={cn("absolute inset-0 overflow-hidden rounded-card", hidden && "opacity-0")}
        style={{ borderRadius: 12 }}
        transition={{ type: "spring", bounce: 0, duration: 0.5 }}
      >
        <Image
          src={item.src}
          alt={item.alt}
          fill
          sizes="(min-width:1024px) 31vw, (min-width:640px) 47vw, 48vw"
          priority={priority}
          draggable={false}
          onLoad={() => setLoaded(true)}
          className={cn(
            "pointer-events-none object-cover transition-[opacity,transform,filter] duration-[900ms] ease-out-quint group-hover:scale-[1.035]",
            loaded ? "opacity-100 blur-0" : "opacity-0 blur-md",
          )}
        />
      </motion.div>
      {/* Title and place, rising in on hover — the photograph speaks first. */}
      <span className="pointer-events-none absolute inset-x-0 bottom-0 overflow-hidden rounded-b-card bg-gradient-to-t from-[rgb(7_14_26/0.85)] via-[rgb(7_14_26/0.25)] to-transparent px-4 pb-4 pt-16 opacity-0 transition-opacity duration-300 group-hover:opacity-100 group-focus-visible:opacity-100">
        <span className="block translate-y-2 transition-transform duration-500 ease-out-quint group-hover:translate-y-0">
          {item.title && <span className="block font-display text-[1.0625rem] leading-tight text-text-hi" style={{ fontWeight: 700 }}>{item.title}</span>}
          {(item.location || item.series) && (
            <span className="mt-1 flex items-center gap-1.5 text-[0.8125rem] text-text-mid">
              {item.location && <Icon name="pin" size={13} />}
              {item.location ?? item.series}
            </span>
          )}
        </span>
      </span>
      <span className="pointer-events-none absolute right-3 top-3 grid size-9 scale-90 place-items-center rounded-pill bg-[rgb(7_14_26/0.55)] text-text-hi opacity-0 backdrop-blur-md transition-[opacity,transform] duration-300 group-hover:scale-100 group-hover:opacity-100">
        <Icon name="search" size={16} />
      </span>
    </button>
  );
}

/** Two columns on a phone, three on a laptop, four on a very wide screen. */
function useColumns() {
  const ref = useRef<HTMLDivElement>(null);
  const [cols, setCols] = useState(2);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const measure = (w: number) => setCols(w >= 1500 ? 4 : w >= 900 ? 3 : 2);
    measure(el.clientWidth);
    const ro = new ResizeObserver(([e]) => measure(e!.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, cols] as const;
}

