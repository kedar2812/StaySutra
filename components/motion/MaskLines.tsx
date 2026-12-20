import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Per-line mask reveal — the one cinematic moment on the site, reserved for the
 * homepage hero headline. CSS, not JavaScript: it starts with the first frame
 * instead of waiting for the page's scripts, which on a phone is seconds.
 * Reduced motion leaves the lines where they are. DPR §4.5
 */
export function MaskLines({ lines, className, lineClassName }: { lines: ReactNode[]; className?: string; lineClassName?: string }) {
  return (
    <span className={className}>
      {lines.map((line, i) => (
        <span key={i} className="block overflow-hidden pb-[0.06em]">
          <span className={cn("enter-line block", lineClassName)} style={{ animationDelay: `${i * 0.09}s` }}>
            {line}
          </span>
        </span>
      ))}
    </span>
  );
}
