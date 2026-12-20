"use client";

import { useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { Icon } from "@/components/primitives/Icon";
import { cn } from "@/lib/utils";
import type { PublicReview } from "@/lib/server/reviews";

const SOURCE: Record<string, string> = {
  AIRBNB: "Review on Airbnb",
  GOOGLE: "Review on Google",
  BOOKING_COM: "Review on Booking.com",
  WHATSAPP: "Sent on WhatsApp",
  OTHER: "Shared with us",
  STAYSUTRA: "StaySutra guest",
};

export function StarRow({ n, size = 15, className }: { n: number; size?: number; className?: string }) {
  return (
    <span className={cn("inline-flex gap-0.5", className)} role="img" aria-label={`${n} out of 5 stars`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden className={i <= Math.round(n) ? "text-gold-500" : "text-[rgb(255_255_255/0.16)]"}>
          <path fill="currentColor" d="m12 3.6 2.6 5.4 5.9.7-4.4 4 1.2 5.8L12 16.6l-5.3 2.9 1.2-5.8-4.4-4 5.9-.7z" />
        </svg>
      ))}
    </span>
  );
}

const month = (ym: string | null) => (ym ? new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`)) : null);

/** One review, as a card. Shared by the stay page and the homepage band. */
export function ReviewCard({ r, showStay = false, clamp = false }: { r: PublicReview; showStay?: boolean; clamp?: boolean }) {
  const [more, setMore] = useState(false);
  const long = clamp && r.body.length > 280;
  return (
    <article className="flex h-full flex-col rounded-surface border border-[color:var(--hairline)] bg-ink-800/60 p-6 sm:p-7">
      <StarRow n={r.rating} />
      {r.title && (
        <h3 className="mt-4 font-display text-[1.125rem] leading-snug text-text-hi" style={{ fontWeight: 700 }}>
          {r.title}
        </h3>
      )}
      <p className={cn("text-[0.9375rem] leading-relaxed text-text-mid", r.title ? "mt-2" : "mt-4", long && !more && "line-clamp-6")}>{r.body}</p>
      {long && (
        <button type="button" onClick={() => setMore((m) => !m)} className="mt-2 self-start text-[0.8125rem] font-medium text-gold-400 hover:underline">
          {more ? "Less" : "Read more"}
        </button>
      )}
      {r.reply && (
        <div className="mt-5 border-l-2 border-gold-500/60 pl-4">
          <p className="t-caption text-text-hi">Reply from StaySutra</p>
          <p className="mt-1 text-[0.875rem] leading-relaxed text-text-low">{r.reply}</p>
        </div>
      )}
      <footer className="mt-auto flex items-end justify-between gap-4 pt-6">
        <div className="min-w-0">
          <p className="truncate text-[0.9375rem] font-medium text-text-hi">
            {r.authorName}
            {r.city && <span className="font-normal text-text-low"> · {r.city}</span>}
          </p>
          <p className="t-caption mt-0.5 truncate">
            {showStay ? r.property.name : month(r.stayedOn) ? `Stayed ${month(r.stayedOn)}` : ""}
            {r.ridingWith && <span> · on a {r.ridingWith}</span>}
          </p>
        </div>
        <span
          className={cn(
            "inline-flex shrink-0 items-center gap-1.5 rounded-pill px-2.5 py-1 text-[0.6875rem] font-semibold",
            r.isVerified ? "bg-gold-500/12 text-gold-400" : "bg-[rgb(255_255_255/0.06)] text-text-low",
          )}
        >
          {r.isVerified && <Icon name="check" size={12} />}
          {r.isVerified ? "Verified stay" : (SOURCE[r.source] ?? "Guest")}
        </span>
      </footer>
    </article>
  );
}

/**
 * "What guests said" on a stay's page: the average, how the stars spread,
 * then the reviews — six at first, the rest a tap away. Rendered only when
 * there are published reviews; never stubbed with invented ones.
 */
export function StayReviews({ reviews, value, count }: { reviews: PublicReview[]; value: number; count: number }) {
  const reduced = useReducedMotion();
  const [all, setAll] = useState(false);
  const spread = [5, 4, 3, 2, 1].map((s) => ({ s, n: reviews.filter((r) => r.rating === s).length }));
  const shown = all ? reviews : reviews.slice(0, 6);

  return (
    <div>
      <div className="flex flex-col gap-8 sm:flex-row sm:items-center sm:gap-12">
        <div>
          <p className="t-num text-[3.5rem] leading-none text-text-hi">{value.toFixed(1)}</p>
          <StarRow n={value} size={18} className="mt-3" />
          <p className="t-caption mt-2">
            from {count} {count === 1 ? "review" : "reviews"}
          </p>
        </div>
        <ul className="w-full max-w-sm space-y-1.5" aria-label="How the ratings spread">
          {spread.map(({ s, n }) => (
            <li key={s} className="flex items-center gap-3 text-[0.8125rem] text-text-low">
              <span className="w-3 tabular-nums">{s}</span>
              <span className="h-1.5 flex-1 overflow-hidden rounded-pill bg-[rgb(255_255_255/0.08)]">
                <motion.span
                  className="block h-full rounded-pill bg-gold-500"
                  initial={reduced ? false : { width: 0 }}
                  whileInView={{ width: `${reviews.length ? (n / reviews.length) * 100 : 0}%` }}
                  viewport={{ once: true }}
                  transition={{ type: "spring", bounce: 0, duration: 0.9, delay: (5 - s) * 0.06 }}
                />
              </span>
              <span className="w-5 text-right tabular-nums">{n}</span>
            </li>
          ))}
        </ul>
      </div>

      <div className="mt-10 grid gap-4 md:grid-cols-2">
        <AnimatePresence initial={false}>
          {shown.map((r, i) => (
            <motion.div
              key={r.id}
              initial={reduced ? { opacity: 0 } : { opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.2 }}
              transition={{ type: "spring", bounce: 0, duration: 0.6, delay: (i % 2) * 0.06 }}
            >
              <ReviewCard r={r} clamp />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
      {reviews.length > 6 && (
        <button type="button" onClick={() => setAll((a) => !a)} className="press mt-8 inline-flex min-h-11 items-center gap-2 rounded-pill border border-[color:var(--hairline-str)] px-5 text-[0.9375rem] font-medium text-text-hi hover:border-gold-500/60">
          {all ? "Show fewer" : `Show all ${reviews.length} reviews`}
          <Icon name="chevronDown" size={16} className={cn("transition-transform", all && "rotate-180")} />
        </button>
      )}
    </div>
  );
}
