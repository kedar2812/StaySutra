"use client";

import Image from "next/image";
import { motion, useReducedMotion, useScroll, useTransform } from "motion/react";
import { useRef } from "react";
import type { StudioItem } from "@/lib/studio";

/**
 * The Studio's opening: the word set large, letter by letter, and three
 * prints dropped on the table beside it — fanned, a little crooked, the way
 * photographs land when you tip them out of an envelope. Hover straightens
 * them. Scrolling lifts the fan away, slower than the page.
 */
export function StudioHero({ photos, count, series }: { photos: StudioItem[]; count: number; series: number }) {
  const reduced = useReducedMotion();
  const ref = useRef<HTMLElement>(null);
  const { scrollYProgress } = useScroll({ target: ref, offset: ["start start", "end start"] });
  const lift = useTransform(scrollYProgress, [0, 1], [0, reduced ? 0 : -90]);
  const prints = pickPrints(photos);

  return (
    <section ref={ref} className="grain relative isolate overflow-hidden pt-[calc(var(--header-h)+3rem)] lg:pt-[calc(var(--header-h)+4.5rem)]">
      {/* A warm pool of light behind the prints. */}
      <div aria-hidden className="pointer-events-none absolute -right-40 top-10 -z-10 h-[38rem] w-[38rem] rounded-full bg-[radial-gradient(closest-side,rgb(233_185_60/0.13),transparent)] blur-2xl" />

      <div className="shell grid items-center gap-12 pb-14 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-8 lg:pb-24">
        <div>
          <motion.p
            initial={{ opacity: 0, y: 10 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.6, delay: 0.05 }}
            className="t-overline t-overline-gold"
          >
            Photography
          </motion.p>
          <h1 className="t-display-xl mt-4 flex overflow-hidden pb-[0.04em]" aria-label="Studio">
            {"STUDIO".split("").map((ch, i) => (
              <motion.span
                key={i}
                aria-hidden
                className="inline-block"
                initial={reduced ? { opacity: 0 } : { y: "105%", opacity: 0, filter: "blur(8px)" }}
                animate={{ y: "0%", opacity: 1, filter: "blur(0px)" }}
                transition={{ type: "spring", bounce: 0, duration: 0.9, delay: 0.12 + i * 0.055 }}
              >
                {ch}
              </motion.span>
            ))}
          </h1>
          <motion.p
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.8, delay: 0.5 }}
            className="t-lede mt-6 max-w-[44ch]"
          >
            The roads, the weather and the places in between — photographed on the way to every stay we list. Open any frame to see it at full size.
          </motion.p>
          <motion.dl
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.6, delay: 0.75 }}
            className="mt-9 flex gap-10"
          >
            <div>
              <dt className="t-caption">Photographs</dt>
              <dd className="t-num mt-1 text-[2rem] text-text-hi">{count}</dd>
            </div>
            {series > 1 && (
              <div>
                <dt className="t-caption">Series</dt>
                <dd className="t-num mt-1 text-[2rem] text-text-hi">{series}</dd>
              </div>
            )}
          </motion.dl>
        </div>

        {prints.length > 0 && (
          <motion.div style={{ y: lift }} className="relative mx-auto h-[19rem] w-full max-w-[34rem] sm:h-[25rem] lg:h-[30rem]">
            {prints.map((p, i) => {
              const pose = POSES[i]!;
              return (
                <motion.figure
                  key={p.id}
                  initial={reduced ? { opacity: 0 } : { opacity: 0, y: 120, rotate: pose.rotate * 2.5, scale: 0.9 }}
                  animate={{ opacity: 1, y: 0, rotate: pose.rotate, scale: 1 }}
                  whileHover={reduced ? undefined : { rotate: 0, scale: 1.04, zIndex: 10, transition: { type: "spring", bounce: 0.25, duration: 0.5 } }}
                  transition={{ type: "spring", bounce: 0.22, duration: 1.1, delay: 0.35 + i * 0.12 }}
                  className="absolute m-0 select-none overflow-hidden rounded-[6px] bg-[#f4efe4] p-2 pb-8 shadow-[0_30px_60px_-20px_rgb(0_0_0/0.75)] sm:p-2.5 sm:pb-10 [-webkit-touch-callout:none]"
                  style={{ left: pose.left, top: pose.top, width: pose.width, zIndex: pose.z }}
                  onContextMenu={(e) => e.preventDefault()}
                >
                  <div className="relative overflow-hidden rounded-[2px] bg-ink-800" style={{ aspectRatio: `${p.width} / ${p.height}` }}>
                    <Image src={p.src} alt={p.alt} fill sizes="(min-width:1024px) 22vw, 50vw" priority={i === 1} draggable={false} className="pointer-events-none object-cover" />
                  </div>
                  {p.title && <figcaption className="absolute inset-x-3 bottom-2 truncate font-mark text-[0.6875rem] tracking-[0.06em] text-[#5a4a2a] sm:bottom-3 sm:text-[0.75rem]">{p.title}</figcaption>}
                </motion.figure>
              );
            })}
          </motion.div>
        )}
      </div>
    </section>
  );
}

const POSES = [
  { left: "0%", top: "14%", width: "46%", rotate: -7, z: 1 },
  { left: "27%", top: "0%", width: "48%", rotate: 2.5, z: 3 },
  { left: "54%", top: "18%", width: "45%", rotate: 8, z: 2 },
];

/** A landscape between two portraits reads as a fan; three of the same shape reads as a stack. */
function pickPrints(photos: StudioItem[]) {
  const portrait = photos.filter((p) => p.height > p.width);
  const landscape = photos.filter((p) => p.width >= p.height);
  const out = [portrait[0], landscape[0], portrait[1] ?? landscape[1]].filter((p): p is StudioItem => Boolean(p));
  return out.length === 3 ? out : photos.slice(0, 3);
}
