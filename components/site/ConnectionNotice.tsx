"use client";

import { useConnection } from "@/lib/connection";

/** Tells a visitor when the page has stopped because their internet has. */
export function ConnectionNotice() {
  const [state] = useConnection();
  const text =
    state === "offline"
      ? "You’re offline. This page will work again once you reconnect."
      : state === "slow"
        ? "Your connection is slow. Still loading."
        : state === "back"
          ? "Back online."
          : null;
  return (
    <div aria-live="polite" className="pointer-events-none fixed inset-x-4 top-[calc(var(--header-h)+0.75rem)] z-[60] flex justify-center">
      {text && <p className="rounded-pill border border-[color:var(--hairline-str)] bg-ink-900 px-5 py-2.5 text-center text-[0.875rem] font-medium text-text-hi shadow-lg">{text}</p>}
    </div>
  );
}
