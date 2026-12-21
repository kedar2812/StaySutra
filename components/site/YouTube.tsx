"use client";

import { useState } from "react";

/** Nothing comes from YouTube until someone presses play, and then from its no-cookie address. */
export function YouTube({ id }: { id: string }) {
  const [playing, setPlaying] = useState(false);
  return (
    <div className="my-10 aspect-video overflow-hidden rounded-card bg-ink-800">
      {playing ? (
        <iframe
          src={`https://www.youtube-nocookie.com/embed/${id}?autoplay=1&rel=0`}
          title="YouTube video"
          allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
          allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin"
          className="size-full border-0"
        />
      ) : (
        <button type="button" onClick={() => setPlaying(true)} className="group grid size-full place-items-center">
          <span className="flex flex-col items-center gap-4">
            <span className="grid size-16 place-items-center rounded-full bg-gold-500 text-gold-ink transition-transform group-hover:scale-105 group-active:scale-95">
              <svg width="28" height="28" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                <path d="M8 5.5v13l11-6.5z" />
              </svg>
            </span>
            <span className="text-[0.875rem] text-text-mid">Play the video from YouTube</span>
          </span>
        </button>
      )}
    </div>
  );
}
