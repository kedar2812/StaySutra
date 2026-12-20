import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";
import sharp from "sharp";
import { photoPath } from "./backup/store";

/**
 * The picture a link carries when it is shared: the stay's own photograph,
 * with its name over it. 1200 × 630, as a JPEG, because WhatsApp drops
 * pictures much over half a megabyte and a photograph as a PNG is twice that.
 */
export interface OgCard {
  /** A photo's address on this site, e.g. /media/kashele/pool-deck.jpg */
  photo: string | null;
  title: string;
  line: string;
}

const W = 1200;
const H = 630;
const KEEP = 60;

const font = (file: string) => readFile(join(process.cwd(), "content", "og", file));
let fonts: Promise<[Buffer, Buffer, Buffer]> | null = null;

/** Made once per card, then served from memory until the card changes. */
const made = new Map<string, Promise<Buffer>>();

export function ogImage(card: OgCard): Promise<Buffer> {
  const key = createHash("sha256").update(JSON.stringify(card)).digest("hex");
  let image = made.get(key);
  if (!image) {
    image = draw(card);
    made.set(key, image);
    image.catch(() => made.delete(key));
    if (made.size > KEEP) made.delete(made.keys().next().value!);
  }
  return image;
}

async function draw(card: OgCard): Promise<Buffer> {
  const [display, text, mark] = await (fonts ??= Promise.all([font("Montserrat-800.ttf"), font("Inter-500.ttf"), font("Cinzel-600.ttf")]));
  const overlay = new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: "56px 64px",
          color: "#ffffff",
          backgroundImage: "linear-gradient(to bottom, rgba(7,14,26,0.62) 0%, rgba(7,14,26,0.08) 34%, rgba(7,14,26,0.30) 55%, rgba(7,14,26,0.94) 100%)",
        }}
      >
        <div style={{ display: "flex", fontFamily: "Cinzel", fontSize: 40, letterSpacing: "0.02em" }}>
          <span>STAY</span>
          <span style={{ color: "#e9b93c", marginLeft: -9 }}>SUTRA</span>
        </div>
        <div style={{ display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", fontFamily: "Montserrat", fontSize: card.title.length > 34 ? 60 : 76, lineHeight: 1.05, letterSpacing: "-0.02em", maxWidth: 1000, textWrap: "balance" }}>{card.title}</div>
          <div style={{ display: "flex", marginTop: 20, fontFamily: "Inter", fontSize: 32, color: "#dbe2ea" }}>{card.line}</div>
        </div>
      </div>
    ),
    {
      width: W,
      height: H,
      fonts: [
        { name: "Montserrat", data: display, weight: 800 },
        { name: "Inter", data: text, weight: 500 },
        { name: "Cinzel", data: mark, weight: 600 },
      ],
    },
  );

  const path = card.photo ? photoPath(card.photo.replace(/^\/library\//, "media/")) : null;
  const photo = path ? await readFile(path).catch(() => null) : null;
  const base = photo ? sharp(photo).resize(W, H, { fit: "cover", position: "attention" }) : sharp({ create: { width: W, height: H, channels: 3, background: "#0a1628" } });
  return base
    .composite([{ input: Buffer.from(await overlay.arrayBuffer()) }])
    .jpeg({ quality: 78, mozjpeg: true })
    .toBuffer();
}
