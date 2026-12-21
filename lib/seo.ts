import { parseProse, toPlainText } from "@/lib/prose";
import type { Metadata } from "next";
import { canonical, brand, SITE_URL } from "./site";
import type { SiteCopy } from "./content";
import type { Destination, PropertyView, StayVideo, Story } from "./types";

/**
 * Metadata templates per page type. Phase 2 layers per-page overrides from the
 * dashboard on top of these — the shape does not change. DPR §8.1
 */

const TITLE_SUFFIX = `${brand.name}`;

export function pageMeta({
  title,
  description,
  path,
  noindex = false,
  image,
}: {
  title: string;
  description: string;
  path: string;
  noindex?: boolean;
  /** The share picture. Without one, the site's own. */
  image?: { url: string; alt: string };
}): Metadata {
  const url = canonical(path);
  const picture = { url: canonical(image?.url ?? "/og/page/home.jpg"), alt: image?.alt ?? `${brand.name}: stays across Maharashtra and Goa`, width: 1200, height: 630, type: "image/jpeg" };
  return {
    title,
    description,
    alternates: { canonical: url },
    robots: noindex ? { index: false, follow: false } : undefined,
    openGraph: {
      type: "website",
      url,
      title: `${title} · ${TITLE_SUFFIX}`,
      description,
      siteName: brand.name,
      locale: "en_IN",
      images: [picture],
    },
    twitter: {
      card: "summary_large_image",
      images: [picture],
      title: `${title} · ${TITLE_SUFFIX}`,
      description,
    },
  };
}

/** Cuts on a whole word, to what Google shows before it adds its own dots. */
const fit = (s: string, max = 155) => (s.length <= max ? s : `${s.slice(0, s.lastIndexOf(" ", max - 1)).replace(/[\s,;:.–—-]+$/, "")}…`);

/** A version for a picture's address, so a changed card is not shown from an old cache. */
const version = (...parts: unknown[]) => {
  let h = 5381;
  for (const ch of JSON.stringify(parts)) h = ((h * 33) ^ ch.charCodeAt(0)) >>> 0;
  return h.toString(36);
};

/** What the editor wrote in the dashboard wins; otherwise it is put together from the stay's own facts. */
export function stayMeta(p: PropertyView): Metadata {
  const said = (p.tagline ?? "").toLowerCase();
  const draws = p.amenities
    .map((a) => a.name.split("/")[0]!.trim().toLowerCase())
    .filter((n) => /pool|lawn|garden|bonfire|barbecue|bbq|pet|view|river|beach/.test(n) && !n.split(" ").some((w) => w.length > 3 && said.includes(w)))
    .slice(0, 2);
  const facts = [
    `Sleeps ${p.maxGuests}${p.bedrooms ? ` in ${p.bedrooms} ${p.bedrooms === 1 ? "bedroom" : "bedrooms"}` : ""}${draws.length ? `, with ${draws.join(" and ")}` : ""}.`,
    ...(p.startingPrice ? [`From ₹${p.startingPrice.toLocaleString("en-IN")} a night.`] : []),
  ];
  const lead = p.tagline ? `${p.tagline.replace(/[.\s]+$/, "")}.` : `${p.category.name} in ${p.locality || p.city}, ${p.state}.`;
  return pageMeta({
    title: p.seo?.title || `${p.name} in ${p.destination.name}, sleeps ${p.maxGuests}`,
    description: p.seo?.description || fit([lead, ...facts].join(" ")),
    path: `/stays/${p.slug}`,
    image: { url: `/og/stays/${p.slug}.jpg?v=${version(p.name, (p.share ?? p.images[0])?.src, p.maxGuests, p.bedrooms, p.city)}`, alt: p.images[0]?.alt || p.name },
  });
}

export function destinationMeta(d: Destination): Metadata {
  return pageMeta({
    title: d.seo?.title || `Rider-friendly stays in ${d.name}`,
    description: d.seo?.description || fit(`${d.shortIntro} Stays, road notes and the best season to ride ${d.name}, ${d.state}.`),
    path: `/destinations/${d.slug}`,
    image: { url: `/og/destinations/${d.slug}.jpg?v=${version(d.name, d.hero?.src, d.tile?.src)}`, alt: `${d.name}, ${d.state}` },
  });
}

export function storyMeta(s: Story): Metadata {
  const meta = pageMeta({
    title: s.seo?.title || s.title,
    description: s.seo?.description || fit(s.excerpt),
    path: `/stories/${s.slug}`,
    image: { url: `/og/stories/${s.slug}.jpg?v=${version(s.title, s.cover?.src, s.readMinutes)}`, alt: s.title },
  });
  return { ...meta, openGraph: { ...meta.openGraph, type: "article", publishedTime: s.publishedAt } as Metadata["openGraph"] };
}

/* — JSON-LD. Typed helpers so content added in Phase 2 emits correct schema
     without anyone touching a template. DPR §8.3 ————————————————— */

type Json = Record<string, unknown>;

export function organizationSchema(settings: SiteCopy["settings"]): Json {
  return {
    "@context": "https://schema.org",
    "@type": ["Organization", "LocalBusiness"],
    "@id": `${SITE_URL}/#organization`,
    name: brand.name,
    url: SITE_URL,
    logo: canonical("/icon.png"),
    image: canonical("/og/page/home.jpg"),
    description: brand.positioning,
    areaServed: ["Maharashtra", "Goa"],
    email: settings.email,
    telephone: settings.phone,
    sameAs: [settings.instagram],
    address: {
      "@type": "PostalAddress",
      addressLocality: "Mumbai",
      addressRegion: "Maharashtra",
      addressCountry: "IN",
    },
  };
}

export function websiteSchema(): Json {
  return {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: brand.name,
    url: SITE_URL,
    potentialAction: {
      "@type": "SearchAction",
      target: {
        "@type": "EntryPoint",
        urlTemplate: `${SITE_URL}/stays?q={search_term_string}`,
      },
      "query-input": "required name=search_term_string",
    },
  };
}

export function lodgingSchema(p: PropertyView, telephone: string): Json {
  const schema: Json = {
    "@context": "https://schema.org",
    "@type": "LodgingBusiness",
    name: p.name,
    description: toPlainText(parseProse(p.description)).split("\n\n")[0] || p.tagline,
    url: canonical(`/stays/${p.slug}`),
    image: p.images.slice(0, 8).map((i) => canonical(i.src)),
    telephone,
    parentOrganization: { "@id": `${SITE_URL}/#organization` },
    address: {
      "@type": "PostalAddress",
      addressLocality: p.locality || p.city,
      addressRegion: p.state,
      addressCountry: "IN",
    },
    amenityFeature: [...p.amenities, ...p.facilities].map((a) => ({
      "@type": "LocationFeatureSpecification",
      name: a.name,
      value: true,
    })),
    numberOfRooms: p.bedrooms,
    ...(p.checkInTime && { checkinTime: p.checkInTime }),
    ...(p.checkOutTime && { checkoutTime: p.checkOutTime }),
    // To about a kilometre, like the map on the page: the exact spot is for guests.
    ...(p.latitude != null && p.longitude != null && { geo: { "@type": "GeoCoordinates", latitude: Number(p.latitude.toFixed(2)), longitude: Number(p.longitude.toFixed(2)) } }),
    petsAllowed: p.amenities.some((a) => a.slug === "pet-friendly"),
  };

  if (p.startingPrice !== null) {
    const top = Math.max(p.startingPrice, p.sundayPrice ?? 0, p.weekendPrice ?? 0);
    schema.priceRange = top > p.startingPrice ? `₹${p.startingPrice} - ₹${top}` : `From ₹${p.startingPrice}`;
  }

  // aggregateRating is emitted only when a real rating exists. DPR §8.3
  if (p.ratingValue !== null && p.ratingCount) {
    schema.aggregateRating = {
      "@type": "AggregateRating",
      ratingValue: p.ratingValue,
      reviewCount: p.ratingCount,
    };
  }

  return schema;
}

export function videoSchema(p: PropertyView, v: StayVideo): Json {
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: v.title || `${p.name}, ${p.city}`,
    description: p.tagline || p.name,
    thumbnailUrl: canonical(v.poster),
    contentUrl: canonical(v.src),
    uploadDate: v.added,
    duration: `PT${v.seconds}S`,
  };
}

export function destinationSchema(d: Destination): Json {
  return {
    "@context": "https://schema.org",
    "@type": "TouristDestination",
    name: d.name,
    description: d.shortIntro,
    url: canonical(`/destinations/${d.slug}`),
    ...(d.latitude != null && d.longitude != null && { geo: { "@type": "GeoCoordinates", latitude: d.latitude, longitude: d.longitude } }),
    ...((d.hero ?? d.tile) && { image: canonical((d.hero ?? d.tile)!.src) }),
    address: {
      "@type": "PostalAddress",
      addressRegion: d.state,
      addressCountry: "IN",
    },
  };
}

export function articleSchema(s: Story): Json {
  return {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: s.title,
    description: s.excerpt,
    url: canonical(`/stories/${s.slug}`),
    datePublished: s.publishedAt,
    dateModified: s.seo?.updatedAt ?? s.publishedAt,
    ...(s.cover && { image: canonical(s.cover.src) }),
    mainEntityOfPage: canonical(`/stories/${s.slug}`),
    author: { "@type": "Organization", name: s.authorName },
    publisher: { "@id": `${SITE_URL}/#organization` },
  };
}

export function breadcrumbSchema(trail: { name: string; path: string }[]): Json {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: trail.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      item: canonical(item.path),
    })),
  };
}
