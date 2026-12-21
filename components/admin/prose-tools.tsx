"use client";

import type { RefObject } from "react";
import { AdminIcon, type AdminIconName } from "./icons";
import { cn } from "@/lib/utils";

type Tool = "h2" | "h3" | "bold" | "italic" | "list" | "quote" | "link";

const TOOLS: Record<Tool, { label: string; title: string; icon?: AdminIconName }> = {
  h2: { label: "H2", title: "Heading" },
  h3: { label: "H3", title: "Subheading" },
  bold: { label: "B", title: "Bold" },
  italic: { label: "I", title: "Italic" },
  list: { label: "", title: "List", icon: "lists" },
  quote: { label: "\u201c", title: "Quote" },
  link: { label: "", title: "Link", icon: "link" },
};
const ALL = Object.keys(TOOLS) as Tool[];

/** The few marks the website's text understands (lib/prose.ts), applied to the selection or the current line. */
export function ProseTools({ area, value, onChange, disabled, tools = ALL }: { area: RefObject<HTMLTextAreaElement | null>; value: string; onChange: (v: string) => void; disabled?: boolean; tools?: Tool[] }) {
  const format = (kind: Tool) => {
    const el = area.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b } = el;
    const sel = value.slice(a, b);
    let next: string;
    let from: number;
    let to: number;
    if (kind === "bold" || kind === "italic") {
      const m = kind === "bold" ? "**" : "*";
      const word = sel || "text";
      next = value.slice(0, a) + m + word + m + value.slice(b);
      from = a + m.length;
      to = from + word.length;
    } else if (kind === "link") {
      const word = sel || "link text";
      next = `${value.slice(0, a)}[${word}](https://)${value.slice(b)}`;
      from = to = a + word.length + 11;
    } else {
      // Every line the selection touches, so a list can be made of several at once.
      const start = value.lastIndexOf("\n", a - 1) + 1;
      const prefix = { h2: "## ", h3: "### ", list: "- ", quote: "> " }[kind];
      const lines = value.slice(start, b).split("\n");
      const marked = (kind === "list" || kind === "quote" ? lines.map((l) => (l.trim() ? prefix + l : l)) : [prefix + lines[0], ...lines.slice(1)]).join("\n");
      next = value.slice(0, start) + marked + value.slice(b);
      from = to = start + marked.length;
    }
    onChange(next);
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(from, to);
    });
  };
  return (
    <>
      {tools.map((k) => {
        const t = TOOLS[k];
        return (
          <button
            key={k}
            type="button"
            disabled={disabled}
            onClick={() => format(k)}
            title={t.title}
            aria-label={t.title}
            className={cn("grid h-8 min-w-8 place-items-center rounded-[9px] px-2 text-subhead text-fg-2 transition-colors hover:bg-fill hover:text-fg active:scale-90 disabled:opacity-30", k === "bold" && "font-bold", k === "italic" && "font-serif italic")}
          >
            {t.icon ? <AdminIcon name={t.icon} size={16} /> : t.label}
          </button>
        );
      })}
    </>
  );
}
