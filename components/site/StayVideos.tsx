"use client";

import { useState } from "react";
import Image from "next/image";
import { clock } from "@/lib/video";
import { cn } from "@/lib/utils";
import type { StayVideo } from "@/lib/types";

/**
 * A stay's videos. Nothing but the cover picture is fetched until someone
 * presses play, so a page with four videos is as quick as a page with none.
 */
export function StayVideos({ videos, stay }: { videos: StayVideo[]; stay: string }) {
  const wide = videos.filter((v) => v.width >= v.height).length;
  return (
    <ul className="flex flex-wrap gap-x-4 gap-y-6">
      {videos.map((v) => (
        <li key={v.src} className={cn("w-full", v.width < v.height ? "max-w-[17rem]" : wide > 1 && "sm:w-[calc(50%-0.5rem)]")}>
          <Player video={v} label={v.title || `Video of ${stay}`} />
        </li>
      ))}
    </ul>
  );
}

function Player({ video: v, label }: { video: StayVideo; label: string }) {
  const [playing, setPlaying] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <figure>
      <div className="relative overflow-hidden rounded-card bg-ink-800" style={{ aspectRatio: `${v.width} / ${v.height}` }}>
        {playing ? (
          <video src={v.src} poster={v.poster} controls autoPlay playsInline aria-label={label} onError={() => setFailed(true)} className="size-full object-contain" />
        ) : (
          <button type="button" onClick={() => setPlaying(true)} aria-label={`Play: ${label}`} className="group block size-full">
            <Image src={v.poster} alt="" fill sizes="(min-width: 1024px) 50vw, 100vw" className="object-cover" />
            <span className="absolute inset-0 bg-black/20 transition-colors group-hover:bg-black/5" />
            <span className="absolute left-1/2 top-1/2 grid size-16 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-gold-500 text-gold-ink transition-transform group-hover:scale-105 group-active:scale-95">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
            </span>
            <span className="t-num absolute bottom-3 right-3 rounded-chip bg-black/65 px-2 py-1 text-xs text-white">{clock(v.seconds)}</span>
          </button>
        )}
      </div>
      {v.title && <figcaption className="mt-3 text-[0.9375rem] leading-relaxed text-text-mid">{v.title}</figcaption>}
      {failed && (
        <p role="alert" className="mt-2 text-[0.8125rem] text-[color:var(--color-err)]">
          The video did not load. Check your connection, then{" "}
          <button
            type="button"
            className="underline underline-offset-4"
            onClick={() => {
              setFailed(false);
              setPlaying(false);
            }}
          >
            try again
          </button>
          .
        </p>
      )}
    </figure>
  );
}
