"use client";

import { LazyMotion } from "framer-motion";
import type { ReactNode } from "react";

const features = () => import("./features").then((f) => f.default);

/**
 * Lets the public site use `m` instead of `motion`: the same animations, with
 * the engine fetched after the page is up rather than before. Shared-layout
 * animation is not in this build; the Studio, which needs it, imports the full
 * `motion` for itself.
 *
 * Public components import from "framer-motion", not "motion/react". They are the
 * same library, but the second defines `m` and `motion` side by side in one
 * file, so asking it for either brings the whole engine.
 */
export function MotionProvider({ children }: { children: ReactNode }) {
  return <LazyMotion features={features}>{children}</LazyMotion>;
}
