import { getContent } from "@/lib/content";
import { plural } from "@/lib/utils";
import { ogImage, type OgCard } from "@/lib/server/og";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** /og/stays/kashele-farmhouse-karjat.jpg, /og/destinations/karjat.jpg, /og/page/home.jpg */
export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; file: string }> }) {
  const { kind, file } = await params;
  const card = await cardFor(kind, file.replace(/\.jpg$/, ""));
  if (!card) return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(await ogImage(card)), {
    // The address carries a version, so a day is safe and a change still shows.
    headers: { "content-type": "image/jpeg", "cache-control": "public, max-age=86400, stale-while-revalidate=604800" },
  });
}

async function cardFor(kind: string, slug: string): Promise<OgCard | null> {
  const c = await getContent();
  const hero = c.slot("staysutra-hero")?.src ?? null;
  if (kind === "stays") {
    const p = c.getProperty(slug);
    return p ? { photo: (p.share ?? p.images[0])?.src ?? hero, title: p.name, line: [`${p.city}, ${p.state}`, `Sleeps ${p.maxGuests}`, plural(p.bedrooms, "bedroom")].join("  ·  ") } : null;
  }
  if (kind === "destinations") {
    const d = c.destinations.find((x) => x.slug === slug);
    return d ? { photo: d.hero?.src ?? d.tile?.src ?? hero, title: `Stays in ${d.name}`, line: `${d.state}  ·  Road notes and the best season to go` } : null;
  }
  if (kind === "stories") {
    const s = c.stories.find((x) => x.slug === slug);
    return s ? { photo: s.cover?.src ?? hero, title: s.title, line: `A story from the road  ·  ${s.readMinutes} min read` } : null;
  }
  return kind === "page" && slug === "home" ? { photo: c.slot("share")?.src ?? hero, title: "Stays chosen one at a time", line: "Villas, farmhouses and homestays across Maharashtra and Goa" } : null;
}
