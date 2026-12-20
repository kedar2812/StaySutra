import { getContent } from "@/lib/content";
import { canonical } from "@/lib/site";

/** Where to report a security problem. RFC 9116. */
export async function GET() {
  const { site } = await getContent();
  const expires = new Date(Date.now() + 180 * 86_400_000).toISOString();
  return new Response(`Contact: mailto:${site.settings.email}\nExpires: ${expires}\nPreferred-Languages: en, hi, mr\nCanonical: ${canonical("/.well-known/security.txt")}\n`, {
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
}
