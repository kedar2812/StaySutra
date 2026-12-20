/**
 * The real map, as Google's own embed.
 *
 * It loads only as the guest scrolls near it, so it costs the first screen
 * nothing. With NEXT_PUBLIC_GOOGLE_MAPS_KEY set it goes through the official
 * Maps Embed API (free, needs a key); without one it uses the plain share
 * embed, which shows the same map.
 */
export function PropertyMap({ query, label, zoom }: { query: string; label: string; zoom: number }) {
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_KEY?.trim();
  const q = encodeURIComponent(query);
  const src = key
    ? `https://www.google.com/maps/embed/v1/place?key=${encodeURIComponent(key)}&q=${q}&zoom=${zoom}&region=IN`
    : `https://www.google.com/maps?q=${q}&z=${zoom}&hl=en&output=embed`;
  return (
    <iframe
      src={src}
      title={`Map of ${label}`}
      loading="lazy"
      referrerPolicy="strict-origin-when-cross-origin"
      allowFullScreen
      className="block h-[20rem] w-full border-0 bg-ink-700 sm:h-[24rem] lg:h-[26rem]"
    />
  );
}
