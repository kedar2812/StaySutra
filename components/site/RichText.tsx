import { inline, parseProse } from "@/lib/prose";

/** A stay's or a place's description: paragraphs, with the few marks its toolbar offers. */
export function RichText({ text, className }: { text: string; className?: string }) {
  return (
    <div className={className}>
      {parseProse(text).map((b, i) => {
        if (b.kind === "h2" || b.kind === "h3")
          return (
            <h3 key={i} className="pt-3 font-display text-lg leading-tight text-text-hi" style={{ fontWeight: 700 }}>
              {b.text}
            </h3>
          );
        if (b.kind === "ul")
          return (
            <ul key={i} className="space-y-2">
              {b.items.map((item, j) => (
                <li key={j} className="grid grid-cols-[auto_1fr] gap-x-3">
                  <span className="mt-[0.72em] h-1 w-2 bg-[var(--hairline-str)]" aria-hidden />
                  <span dangerouslySetInnerHTML={{ __html: inline(item) }} />
                </li>
              ))}
            </ul>
          );
        return b.kind === "p" || b.kind === "quote" ? <p key={i} dangerouslySetInnerHTML={{ __html: inline(b.text) }} /> : null;
      })}
    </div>
  );
}
