"use client";

import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useConnection, type Connection } from "@/lib/connection";
import { cn } from "@/lib/utils";
import { AdminIcon, type AdminIconName } from "./icons";
import { Spinner } from "./ui";

const SAY: Record<Exclude<Connection, "ok">, { title: string; body: string; icon: AdminIconName; tone: string }> = {
  offline: { title: "You’re offline", body: "Keep this page open. You can save again once you’re back.", icon: "alert", tone: "bg-neg text-white" },
  back: { title: "Back online", body: "You can carry on.", icon: "check", tone: "bg-pos text-white" },
  slow: { title: "Your connection is slow", body: "Still trying. Don’t close this page.", icon: "clock", tone: "bg-caution text-black" },
};

/** A notice at the top of the dashboard whenever the connection is the problem. */
export function ConnectionNotice() {
  const [state, dismiss] = useConnection();
  const reduced = useReducedMotion();
  const say = state === "ok" ? null : SAY[state];
  return (
    <div aria-live="assertive" className="pointer-events-none fixed inset-x-3 top-[calc(env(safe-area-inset-top)+0.75rem)] z-[95] flex justify-center">
      <AnimatePresence mode="popLayout">
        {say && (
          <motion.div
            key={state}
            initial={reduced ? { opacity: 0 } : { opacity: 0, y: -24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, y: -16, transition: { duration: 0.18 } }}
            transition={{ type: "spring", bounce: 0.15, duration: 0.42 }}
            className="d-glass-float pointer-events-auto flex max-w-[26rem] items-center gap-3 rounded-[20px] py-2.5 pl-3 pr-2.5"
          >
            <span className={cn("grid size-7 shrink-0 place-items-center rounded-full", say.tone)}>
              {state === "slow" ? <Spinner size={15} /> : <AdminIcon name={say.icon} size={15} strokeWidth={2.4} />}
            </span>
            <div className="min-w-0 flex-1">
              <p className="text-callout font-semibold text-fg">{say.title}</p>
              <p className="text-subhead leading-snug text-fg-3">{say.body}</p>
            </div>
            {state !== "offline" && (
              <button type="button" onClick={dismiss} aria-label="Dismiss" className="grid size-8 shrink-0 place-items-center rounded-full text-fg-3 hover:bg-fill hover:text-fg">
                <AdminIcon name="close" size={14} strokeWidth={2} />
              </button>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
