"use client";

import { useEffect } from "react";
import { track } from "@/lib/analytics";

/** Counts a page as seen in Google Analytics, once it has been open for a few seconds. */
export function TrackView({ event, params, after = 0 }: { event: "property_view" | "story_read"; params: Record<string, string | null>; after?: number }) {
  const key = JSON.stringify(params);
  useEffect(() => {
    const t = setTimeout(() => track(event, JSON.parse(key) as Record<string, string | null>), after);
    return () => clearTimeout(t);
  }, [event, key, after]);
  return null;
}
