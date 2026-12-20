import type { MetadataRoute } from "next";
import { getContent } from "@/lib/content";

export const dynamic = "force-dynamic";
import { canonical } from "@/lib/site";

type Freq = MetadataRoute.Sitemap[number]["changeFrequency"];

/** Only when it is really known: a date that is always "today" teaches Google to ignore it. */
const changed = (at?: string) => (at ? { lastModified: new Date(at) } : {});

/**
 * Generated from content, so anything added in Phase 2 appears here with no
 * code change. Drafts and unpublished records are excluded upstream in
 * lib/content — nothing unpublished can reach this list. DPR §8.2
 */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const { destinations, properties, stories } = await getContent();
  const staticRoutes: { path: string; priority: number; freq: Freq }[] = [
    { path: "/", priority: 1, freq: "weekly" },
    { path: "/stays", priority: 0.9, freq: "daily" },
    { path: "/rider-friendly-stays", priority: 0.9, freq: "weekly" },
    { path: "/destinations", priority: 0.8, freq: "weekly" },
    { path: "/rider-passport", priority: 0.7, freq: "monthly" },
    // An empty page is nothing to send a searcher to.
    ...(stories.length ? [{ path: "/stories", priority: 0.7, freq: "weekly" as const }] : []),
    { path: "/studio", priority: 0.6, freq: "weekly" },
    { path: "/list-your-property", priority: 0.8, freq: "monthly" },
    { path: "/for-riders", priority: 0.6, freq: "monthly" },
    { path: "/about", priority: 0.5, freq: "monthly" },
    { path: "/contact", priority: 0.5, freq: "monthly" },
    { path: "/privacy", priority: 0.2, freq: "yearly" },
    { path: "/terms", priority: 0.2, freq: "yearly" },
  ];

  return [
    ...staticRoutes.map((r) => ({
      url: canonical(r.path),
      changeFrequency: r.freq,
      priority: r.priority,
    })),
    ...properties.map((p) => ({
      url: canonical(`/stays/${p.slug}`),
      ...changed(p.seo?.updatedAt),
      images: p.images.slice(0, 20).map((i) => canonical(i.src)),
      changeFrequency: "weekly" as const,
      priority: 0.8,
    })),
    ...destinations.map((d) => ({
      url: canonical(`/destinations/${d.slug}`),
      ...changed(d.seo?.updatedAt),
      changeFrequency: "weekly" as const,
      priority: 0.7,
    })),
    ...stories.map((s) => ({
      url: canonical(`/stories/${s.slug}`),
      ...changed(s.seo?.updatedAt ?? s.publishedAt),
      changeFrequency: "monthly" as const,
      priority: 0.6,
    })),
  ];
}
