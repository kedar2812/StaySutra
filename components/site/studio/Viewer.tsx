"use client";

import Image from "next/image";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { animate, motion, useMotionValue, useReducedMotion, useTransform, type MotionValue } from "motion/react";
import { Icon } from "@/components/primitives/Icon";
import { project } from "@/lib/motion";
import { cn } from "@/lib/utils";
import type { StudioItem } from "@/lib/studio";

const MAX = 5;
const SPRING = { type: "spring", bounce: 0, duration: 0.45 } as const;
const MOMENTUM = { type: "spring", bounce: 0.15, duration: 0.5 } as const;

/**
 * The photograph, full screen.
 *
 * It grows out of its tile (a shared layout transition) and goes back the
 * same way. The fast rendition from the grid shows at once; the full-quality
 * original loads behind it and fades in when it arrives.
 *
 * Zoom by pinching, by scrolling, by double-tapping or with + and −. Every
 * change of scale is a spring anchored at the point under your fingers or
 * pointer, so the spot you are looking at stays put. Zoomed in, drag to look
 * around; let go with momentum and it glides, then settles inside the edges
 * (rubber-banding past them). At normal size, swipe sideways for the next
 * photograph and flick down to close. ← → move, + − 0 zoom, Esc closes.
 */
export function Viewer({ items, index, entryId, onIndex, onClose }: { items: StudioItem[]; index: number; entryId: string; onIndex: (i: number) => void; onClose: () => void }) {
  const reduced = useReducedMotion();
  const item = items[index]!;
  const stage = useRef<HTMLDivElement>(null);
  const [view, setView] = useState({ w: 0, h: 0 });
  const [full, setFull] = useState<Record<string, boolean>>({});
  const [zoomPct, setZoomPct] = useState(100);
  const [chrome, setChrome] = useState(true);

  // Pan/zoom state lives in motion values: no re-render per frame.
  const scale = useMotionValue(1);
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const slide = useMotionValue(0); // sideways swipe between photographs
  const drop = useMotionValue(0); // downward flick to close
  const backdrop = useTransform(drop, [0, 260], [1, 0.25]);
  const dropScale = useTransform(drop, [0, 400], [1, 0.82]);

  useEffect(() => scale.on("change", (s) => setZoomPct(Math.round(s * 100))), [scale]);

  useLayoutEffect(() => {
    const measure = () => setView({ w: window.innerWidth, h: window.innerHeight });
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  // The photograph's size at 100%: as large as fits, leaving room for the chrome.
  const pad = view.w < 640 ? 0 : 48;
  const availW = view.w - pad * 2;
  const availH = view.h - (view.w < 640 ? 140 : 224);
  const fit = Math.min(availW / item.width, availH / item.height);
  const base = { w: Math.max(1, item.width * fit), h: Math.max(1, item.height * fit) };

  const bounds = useCallback(
    (s: number) => ({ x: Math.max(0, (base.w * s - view.w) / 2), y: Math.max(0, (base.h * s - view.h) / 2) }),
    [base.w, base.h, view.w, view.h],
  );
  const clamp = (v: number, m: number) => Math.max(-m, Math.min(m, v));

  /** Zoom to `next`, keeping the screen point (px, py) — relative to centre — still. */
  const zoomTo = useCallback(
    (next: number, px = 0, py = 0, instant = false) => {
      const s = scale.get();
      const target = Math.max(1, Math.min(MAX, next));
      const b = bounds(target);
      const tx = clamp(px - ((px - x.get()) * target) / s, b.x);
      const ty = clamp(py - ((py - y.get()) * target) / s, b.y);
      if (instant || reduced) {
        scale.set(target);
        x.set(target === 1 ? 0 : tx);
        y.set(target === 1 ? 0 : ty);
        return;
      }
      animate(scale, target, SPRING);
      animate(x, target === 1 ? 0 : tx, SPRING);
      animate(y, target === 1 ? 0 : ty, SPRING);
    },
    [bounds, reduced, scale, x, y],
  );

  const go = useCallback(
    (step: number) => {
      const next = index + step;
      if (next < 0 || next >= items.length) {
        animate(slide, 0, MOMENTUM);
        return;
      }
      scale.set(1);
      x.set(0);
      y.set(0);
      slide.set(step * 80); // the next one arrives from the side it lies on
      onIndex(next);
      animate(slide, 0, SPRING);
    },
    [index, items.length, onIndex, scale, slide, x, y],
  );

  const close = useCallback(() => {
    // Settle the zoom first, so the photograph returns to its tile whole.
    scale.set(1);
    x.set(0);
    y.set(0);
    onClose();
  }, [onClose, scale, x, y]);

  // Keyboard.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") close();
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
      else if (e.key === "+" || e.key === "=") zoomTo(scale.get() * 1.6);
      else if (e.key === "-" || e.key === "_") zoomTo(scale.get() / 1.6);
      else if (e.key === "0") zoomTo(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, go, scale, zoomTo]);

  // Warm the neighbours' originals, so the next one opens at full quality.
  useEffect(() => {
    for (const n of [items[index + 1], items[index - 1]]) {
      if (!n || full[n.id]) continue;
      const img = new window.Image();
      img.src = n.src;
    }
  }, [index, items, full]);

  /* — Gestures ——————————————————————————————————————————————————— */

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{
    mode: "none" | "pan" | "pinch" | "swipe" | "drop";
    startX: number;
    startY: number;
    ox: number;
    oy: number;
    os: number;
    dist: number;
    mid: { x: number; y: number };
    hist: { t: number; x: number; y: number }[];
    lastTap: number;
  }>({ mode: "none", startX: 0, startY: 0, ox: 0, oy: 0, os: 1, dist: 0, mid: { x: 0, y: 0 }, hist: [], lastTap: 0 });

  const rel = (e: { clientX: number; clientY: number }) => ({ x: e.clientX - view.w / 2, y: e.clientY - view.h / 2 });
  const rubber = (over: number, dim: number) => (over * dim * 0.55) / (dim + 0.55 * Math.abs(over));

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;
    for (const mv of [scale, x, y, slide, drop]) mv.stop();
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      g.mode = "pinch";
      g.dist = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      g.os = scale.get();
      g.ox = x.get();
      g.oy = y.get();
      g.mid = rel({ clientX: (a!.x + b!.x) / 2, clientY: (a!.y + b!.y) / 2 });
      return;
    }
    g.mode = "none";
    g.startX = e.clientX;
    g.startY = e.clientY;
    g.ox = x.get();
    g.oy = y.get();
    g.hist = [{ t: performance.now(), x: e.clientX, y: e.clientY }];
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId)) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const g = gesture.current;

    if (g.mode === "pinch" && pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()];
      const d = Math.hypot(a!.x - b!.x, a!.y - b!.y);
      const next = Math.max(0.6, Math.min(MAX * 1.2, (g.os * d) / g.dist));
      const tx = g.mid.x - ((g.mid.x - g.ox) * next) / g.os;
      const ty = g.mid.y - ((g.mid.y - g.oy) * next) / g.os;
      scale.set(next);
      x.set(tx);
      y.set(ty);
      return;
    }

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    g.hist.push({ t: performance.now(), x: e.clientX, y: e.clientY });
    if (g.hist.length > 6) g.hist.shift();

    if (g.mode === "none") {
      if (Math.hypot(dx, dy) < 8) return; // hysteresis before committing to a direction
      g.mode = scale.get() > 1.01 ? "pan" : Math.abs(dx) > Math.abs(dy) ? "swipe" : dy > 0 ? "drop" : "none";
      if (g.mode === "none") return;
    }

    if (g.mode === "pan") {
      const s = scale.get();
      const b = bounds(s);
      const nx = g.ox + dx;
      const ny = g.oy + dy;
      x.set(Math.abs(nx) > b.x ? Math.sign(nx) * (b.x + rubber(Math.abs(nx) - b.x, view.w)) : nx);
      y.set(Math.abs(ny) > b.y ? Math.sign(ny) * (b.y + rubber(Math.abs(ny) - b.y, view.h)) : ny);
    } else if (g.mode === "swipe") {
      const atEdge = (dx > 0 && index === 0) || (dx < 0 && index === items.length - 1);
      slide.set(atEdge ? rubber(dx, view.w) : dx);
    } else if (g.mode === "drop") {
      drop.set(Math.max(0, dy));
    }
  };

  const velocity = () => {
    const h = gesture.current.hist;
    if (h.length < 2) return { x: 0, y: 0 };
    const a = h[0]!;
    const b = h[h.length - 1]!;
    const dt = Math.max(1, b.t - a.t) / 1000;
    return { x: (b.x - a.x) / dt, y: (b.y - a.y) / dt };
  };

  const onPointerUp = (e: React.PointerEvent) => {
    const g = gesture.current;
    const wasPinch = g.mode === "pinch";
    pointers.current.delete(e.pointerId);

    if (wasPinch) {
      if (pointers.current.size === 1) {
        // One finger left on the glass: carry on as a pan from here.
        const [p] = [...pointers.current.values()];
        g.mode = "pan";
        g.startX = p!.x;
        g.startY = p!.y;
        g.ox = x.get();
        g.oy = y.get();
        g.hist = [{ t: performance.now(), x: p!.x, y: p!.y }];
        return;
      }
      // Settle inside the allowed range.
      const s = scale.get();
      if (s < 1) zoomTo(1);
      else if (s > MAX) zoomTo(MAX, g.mid.x, g.mid.y);
      else {
        const b = bounds(s);
        animate(x, clamp(x.get(), b.x), SPRING);
        animate(y, clamp(y.get(), b.y), SPRING);
      }
      g.mode = "none";
      return;
    }
    if (pointers.current.size) return;

    const v = velocity();
    const moved = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.mode === "pan") {
      const s = scale.get();
      const b = bounds(s);
      // Throw: land where the flick was going, then inside the edges.
      animate(x, clamp(x.get() + project(v.x), b.x), { ...MOMENTUM, velocity: v.x });
      animate(y, clamp(y.get() + project(v.y), b.y), { ...MOMENTUM, velocity: v.y });
    } else if (g.mode === "swipe") {
      const projected = slide.get() + project(v.x, 0.99);
      if (projected < -view.w * 0.22) go(1);
      else if (projected > view.w * 0.22) go(-1);
      else animate(slide, 0, { ...MOMENTUM, velocity: v.x });
    } else if (g.mode === "drop") {
      if (drop.get() + project(v.y, 0.99) > 180) close();
      else animate(drop, 0, { ...MOMENTUM, velocity: v.y });
    } else if (moved < 8) {
      // A tap. Two quick ones zoom in on that spot (or back out); one toggles the chrome.
      const now = performance.now();
      if (now - g.lastTap < 300) {
        const p = rel(e);
        zoomTo(scale.get() > 1.05 ? 1 : 2.5, p.x, p.y);
        g.lastTap = 0;
      } else {
        g.lastTap = now;
        const t = now;
        setTimeout(() => {
          if (gesture.current.lastTap === t) setChrome((c) => !c);
        }, 300);
      }
    }
    g.mode = "none";
  };

  // Wheel and trackpad: zoom where the pointer is.
  useEffect(() => {
    const el = stage.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = rel(e);
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.012 : 0.0028));
      const s = scale.get();
      const next = Math.max(1, Math.min(MAX, s * factor));
      const b = bounds(next);
      scale.set(next);
      x.set(next === 1 ? 0 : clamp(p.x - ((p.x - x.get()) * next) / s, b.x));
      y.set(next === 1 ? 0 : clamp(p.y - ((p.y - y.get()) * next) / s, b.y));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bounds, scale, x, y, view.w, view.h]);

  const ready = full[item.id];

  return (
    <motion.div
      role="dialog"
      aria-modal
      aria-label={item.title ?? item.alt}
      className="fixed inset-0 z-[120] select-none overscroll-none [-webkit-touch-callout:none]"
      onContextMenu={(e) => e.preventDefault()}
      data-lenis-prevent
    >
      <motion.div
        className="absolute inset-0 bg-[rgb(3_7_14/0.94)] backdrop-blur-xl"
        style={{ opacity: backdrop }}
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        exit={{ opacity: 0, transition: { duration: 0.3 } }}
      />

      {/* The stage receives every gesture; the photograph itself ignores the pointer. */}
      <div
        ref={stage}
        className={cn("absolute inset-0 touch-none", zoomPct > 101 ? "cursor-grab active:cursor-grabbing" : "cursor-zoom-in")}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
      >
        <motion.div className="absolute inset-0 grid place-items-center" style={{ x: slide, y: drop, scale: dropScale }}>
          {/* Only the photograph that was opened grows out of (and back into) its tile;
              the others slide in from the side, as photographs in a row should. */}
          <motion.div
            key={item.id}
            layoutId={item.id === entryId ? `studio-${item.id}` : undefined}
            initial={item.id === entryId ? undefined : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={item.id === entryId ? undefined : { opacity: 0 }}
            className="relative"
            style={{ width: base.w, height: base.h, borderRadius: 4 }}
            transition={{ type: "spring", bounce: 0, duration: 0.5 }}
          >
            <Zoomable scale={scale} x={x} y={y}>
              {/* The rendition already in the browser's cache, at once… */}
              <Image src={item.src} alt="" fill sizes="(min-width:1024px) 31vw, (min-width:640px) 47vw, 48vw" draggable={false} className="pointer-events-none object-contain" />
              {/* …then the original, at full quality. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                key={item.src}
                src={item.src}
                alt={item.alt}
                draggable={false}
                decoding="async"
                onLoad={() => setFull((f) => ({ ...f, [item.id]: true }))}
                className={cn("pointer-events-none absolute inset-0 size-full object-contain transition-opacity duration-500", ready ? "opacity-100" : "opacity-0")}
              />
              {/* A transparent sheet over the pixels: nothing to right-click or drag. */}
              <span className="absolute inset-0" aria-hidden />
            </Zoomable>
          </motion.div>
        </motion.div>
      </div>

      {/* Chrome */}
      <motion.div
        className="pointer-events-none absolute inset-0"
        initial={{ opacity: 0 }}
        animate={{ opacity: chrome ? 1 : 0 }}
        exit={{ opacity: 0, transition: { duration: 0.15 } }}
        transition={{ duration: 0.25 }}
      >
        <div className="flex items-center justify-between gap-3 px-4 pt-[calc(env(safe-area-inset-top)+0.75rem)] sm:px-6">
          <p className="text-[0.8125rem] tabular-nums text-text-low">
            <span className="text-text-hi">{index + 1}</span> / {items.length}
          </p>
          <div className={cn("flex items-center gap-1.5", chrome && "pointer-events-auto")}>
            <div className="flex items-center rounded-pill bg-[rgb(255_255_255/0.08)] p-1 backdrop-blur-md">
              <RoundButton label="Zoom out" onClick={() => zoomTo(scale.get() / 1.6)} disabled={zoomPct <= 100}>
                <Icon name="minus" size={17} />
              </RoundButton>
              <button type="button" onClick={() => zoomTo(1)} className="h-9 min-w-[3.75rem] rounded-pill text-[0.8125rem] font-medium tabular-nums text-text-hi hover:bg-[rgb(255_255_255/0.08)]" aria-label="Reset zoom">
                {zoomPct}%
              </button>
              <RoundButton label="Zoom in" onClick={() => zoomTo(scale.get() * 1.6)} disabled={zoomPct >= MAX * 100}>
                <Icon name="plus" size={17} />
              </RoundButton>
            </div>
            <RoundButton label="Close" onClick={close} solid>
              <Icon name="close" size={18} />
            </RoundButton>
          </div>
        </div>

        {/* Previous / next, on screens with room for them. Only as tall as the button: a full-height strip lies over Close. */}
        <div className={cn("absolute left-3 top-1/2 hidden -translate-y-1/2 sm:block", chrome && "pointer-events-auto")}>
          {index > 0 && (
            <RoundButton label="Previous photograph" onClick={() => go(-1)} solid large>
              <Icon name="arrowLeft" size={20} />
            </RoundButton>
          )}
        </div>
        <div className={cn("absolute right-3 top-1/2 hidden -translate-y-1/2 sm:block", chrome && "pointer-events-auto")}>
          {index < items.length - 1 && (
            <RoundButton label="Next photograph" onClick={() => go(1)} solid large>
              <Icon name="arrowRight" size={20} />
            </RoundButton>
          )}
        </div>

        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[rgb(3_7_14/0.85)] to-transparent px-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] pt-16 sm:px-8">
          <motion.div key={item.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.4, delay: 0.1 }} className="mx-auto max-w-3xl text-center">
            {item.title && (
              <p className="font-display text-[1.125rem] leading-tight text-text-hi sm:text-[1.375rem]" style={{ fontWeight: 700 }}>
                {item.title}
              </p>
            )}
            {(item.location || item.series) && (
              <p className="mt-1 flex items-center justify-center gap-1.5 text-[0.8125rem] text-text-mid">
                {item.location && <Icon name="pin" size={13} />}
                {[item.location, item.series].filter(Boolean).join("  ·  ")}
              </p>
            )}
            {item.caption && <p className="mx-auto mt-2 max-w-[60ch] text-[0.875rem] leading-relaxed text-text-low">{item.caption}</p>}
            <p className="mt-3 flex items-center justify-center gap-2 text-[0.75rem] text-text-low">
              {!ready ? (
                <>
                  <span className="size-3 animate-spin rounded-full border-[1.5px] border-text-low border-t-transparent" /> Loading full quality
                </>
              ) : (
                <span className="hidden sm:inline">Scroll or pinch to zoom · drag to look around · ← → to move</span>
              )}
            </p>
          </motion.div>
        </div>
      </motion.div>
    </motion.div>
  );
}

function Zoomable({ scale, x, y, children }: { scale: MotionValue<number>; x: MotionValue<number>; y: MotionValue<number>; children: React.ReactNode }) {
  return (
    <motion.div className="absolute inset-0 will-change-transform" style={{ scale, x, y }}>
      {children}
    </motion.div>
  );
}

function RoundButton({ label, onClick, children, disabled, solid, large }: { label: string; onClick: () => void; children: React.ReactNode; disabled?: boolean; solid?: boolean; large?: boolean }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      className={cn(
        "press grid place-items-center rounded-pill text-text-hi transition-[background-color,opacity] disabled:opacity-30",
        large ? "size-12" : "size-9",
        solid ? "bg-[rgb(255_255_255/0.1)] backdrop-blur-md hover:bg-[rgb(255_255_255/0.18)]" : "hover:bg-[rgb(255_255_255/0.08)]",
      )}
    >
      {children}
    </button>
  );
}
