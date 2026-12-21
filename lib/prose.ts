/**
 * A deliberately small Markdown subset — headings, paragraphs, lists, quotes,
 * rules, links, photos, bold and italic. Written in Dashboard → Stories, drawn
 * by components/site/Prose.tsx. DPR §3.1, §7.9
 */

export type Block =
  | { kind: "h2" | "h3"; text: string; id: string }
  | { kind: "p"; text: string }
  | { kind: "quote"; text: string }
  | { kind: "ul"; items: string[] }
  | { kind: "image"; src: string; alt: string; caption: string; width: number; height: number }
  | { kind: "youtube"; id: string }
  | { kind: "rule" };

const escapeMap: Record<string, string> = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
};

function escapeHtml(text: string): string {
  return text.replace(/[&<>"]/g, (c) => escapeMap[c] as string);
}

/** Escapes first, then re-introduces only the inline marks we allow. */
export function inline(text: string): string {
  return escapeHtml(text)
    .replace(/\*\*(.+?)\*\*/g, '<strong class="font-semibold text-text-hi">$1</strong>')
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*/g, "$1<em>$2</em>")
    .replace(/`(.+?)`/g, '<code class="rounded-chip bg-ink-700 px-1.5 py-0.5 text-[0.9em]">$1</code>')
    .replace(
      /\[(.+?)\]\((https?:\/\/[^\s)]+|\/[^\s)]*)\)/g,
      '<a href="$2" class="text-gold-500 underline decoration-gold-500/40 underline-offset-4 transition-colors hover:decoration-gold-500">$1</a>',
    );
}

export function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, "")
    .trim()
    .replace(/\s+/g, "-");
}

/** A YouTube address on a line of its own. */
const YOUTUBE = /^https:\/\/(?:www\.|m\.)?(?:youtube\.com\/(?:watch\?(?:[^\s#]*&)?v=|shorts\/|embed\/)|youtu\.be\/)([\w-]{11})(?:[?&#]\S*)?$/;

/** A library photo on a line of its own. Its size rides along after the #, so the page keeps its place while it loads. */
const IMAGE = /^!\[([^\]]*)\]\((\/(?:library|media)\/[\w./-]+)#(\d{2,5})x(\d{2,5})(?:\s+"([^"]*)")?\)$/;

/** A heading, a photo or a rule ends at its line; whatever follows directly is its own paragraph. */
const splitChunks = (source: string) =>
  source
    .replace(/\r\n/g, "\n")
    .trim()
    .replace(/^(#{2,3}\s.*|---+\s*|!\[.*\)\s*)\n(?=.)/gm, "$1\n\n")
    .replace(/(.)\n(?=#{2,3}\s|!\[)/g, "$1\n\n")
    .split(/\n{2,}/);

export function parseProse(source: string): Block[] {
  const blocks: Block[] = [];

  for (const chunk of splitChunks(source)) {
    const lines = chunk.split("\n").map((l) => l.trimEnd());
    const firstLine = lines[0] ?? "";

    if (/^---+$/.test(firstLine)) {
      blocks.push({ kind: "rule" });
      continue;
    }

    const youtube = YOUTUBE.exec(firstLine.trim());
    if (youtube && lines.length === 1) {
      blocks.push({ kind: "youtube", id: youtube[1]! });
      continue;
    }

    const image = IMAGE.exec(firstLine.trim());
    if (image) {
      blocks.push({ kind: "image", alt: image[1]!, src: image[2]!, width: Number(image[3]), height: Number(image[4]), caption: image[5] ?? "" });
      continue;
    }

    const heading = /^(#{2,3})\s+(.*)$/.exec(firstLine);
    if (heading) {
      const text = heading[2]!.trim();
      blocks.push({
        kind: heading[1]!.length === 2 ? "h2" : "h3",
        text,
        id: slugify(text),
      });
      continue;
    }

    if (lines.every((l) => l.startsWith(">"))) {
      blocks.push({
        kind: "quote",
        text: lines.map((l) => l.replace(/^>\s?/, "")).join(" ").trim(),
      });
      continue;
    }

    if (firstLine.startsWith("- ")) {
      const items: string[] = [];
      for (const line of lines) {
        if (line.startsWith("- ")) items.push(line.slice(2).trim());
        // A wrapped bullet continues the previous item rather than starting one.
        else if (line.trim() && items.length) items[items.length - 1] += ` ${line.trim()}`;
      }
      blocks.push({ kind: "ul", items });
      continue;
    }

    blocks.push({ kind: "p", text: lines.join(" ").trim() });
  }

  return blocks;
}

/** Drops the marks and keeps the words. */
const bare = (text: string) =>
  text
    .replace(/\[(.+?)\]\([^)]*\)/g, "$1")
    .replace(/\*\*(.+?)\*\*/g, "$1")
    .replace(/(^|[\s(])\*(?!\s)(.+?)\*/g, "$1$2")
    .replace(/`(.+?)`/g, "$1");

/** Plain text for excerpts, search and structured data. */
export function toPlainText(blocks: Block[]): string {
  return blocks
    .map((b) => {
      if (b.kind === "ul") return bare(b.items.join(" "));
      if (b.kind === "rule" || b.kind === "youtube") return "";
      if (b.kind === "image") return b.caption;
      return bare(b.text);
    })
    .filter(Boolean)
    .join("\n\n");
}
