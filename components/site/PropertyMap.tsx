"use client";

import { useEffect, useRef, useState } from "react";

/**
 * The real map, as Google's own embed.
 *
 * It loads only as the guest scrolls near it: Google's map is heavier than the
 * rest of the page together, and the browser's own lazy loading starts some
 * 2,500 pixels early on a slow phone, which is while the page is still opening. With NEXT_PUBLIC_GOOGLE_MAPS_KEY set it goes through the official
 * Maps Embed API (free, needs a key); without one it uses the plain share
 * embed, which shows the same map.
 */
export function PropertyMap({ query, label, zoom }: { query: string; label: string; zoom: number }) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY?.trim();
  const q = encodeURIComponent(query);
  const src = key
    ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${q}&zoom=${zoom}&region=IN`
    : `https://www.google.com/maps?q=${q}&z=${zoom}&hl=en&output=embed`;
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: "600px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={box} className="h-[20rem] w-full bg-ink-700 sm:h-[24rem] lg:h-[26rem]">
      {near && <iframe src={src} title={`Map of ${label}`} referrerPolicy="strict-origin-when-cross-origin" allowFullScreen className="block size-full border-0" />}
    </div>
  );
}
