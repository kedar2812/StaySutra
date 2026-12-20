import type { Metadata } from "next";
import { JsonLd } from "@/components/site/JsonLd";
import { StudioHero } from "@/components/site/studio/StudioHero";
import { StudioGallery } from "@/components/site/studio/StudioGallery";
import { Reveal } from "@/components/motion/Reveal";
import { ButtonLink } from "@/components/primitives/Button";
import { getStudio } from "@/lib/studio";
import { breadcrumbSchema, pageMeta } from "@/lib/seo";
import { SITE_URL } from "@/lib/site";

export const metadata: Metadata = pageMeta({
  title: "Studio — photographs from the road",
  description:
    "Photographs from the roads, the coast and the hills of Maharashtra and Goa — taken on the way to every stay StaySutra lists.",
  path: "/studio",
});

const trail = [
  { name: "Home", path: "/" },
  { name: "Studio", path: "/studio" },
];

/**
 * Studio — the owner's photography, as a portfolio. Managed from
 * Dashboard → Studio; see lib/studio.ts for where the photographs come from.
 */
export default async function StudioPage() {
  const { photos } = await getStudio();
  const series = new Set(photos.map((p) => p.series).filter(Boolean)).size;

  return (
    <>
      <StudioHero photos={photos} count={photos.length} series={series} />

      <section aria-label="Photographs" className="shell pb-24 lg:pb-32">
        <StudioGallery photos={photos} />
      </section>

      <section className="shell pb-24 lg:pb-32">
        <Reveal className="flex flex-col items-start justify-between gap-6 border-t border-[color:var(--hairline)] pt-12 sm:flex-row sm:items-end">
          <div>
            <p className="t-overline">Seen something you like?</p>
            <h2 className="t-display-m mt-3 max-w-[22ch]">Every one of these roads ends at a stay.</h2>
          </div>
          <div className="flex flex-wrap gap-3">
            <ButtonLink href="/stays">Find a stay</ButtonLink>
            <ButtonLink href="/contact" variant="outline">
              Ask about a print
            </ButtonLink>
          </div>
        </Reveal>
      </section>

      <JsonLd
        data={[
          breadcrumbSchema(trail),
          {
            "@context": "https://schema.org",
            "@type": "ImageGallery",
            name: "StaySutra Studio",
            url: `${SITE_URL}/studio`,
            image: photos.slice(0, 30).map((p) => ({
              "@type": "ImageObject",
              contentUrl: p.src.startsWith("http") ? p.src : `${SITE_URL}${p.src}`,
              name: p.title ?? p.alt,
              description: p.alt,
              width: p.width,
              height: p.height,
            })),
          },
        ]}
      />
    </>
  );
}
