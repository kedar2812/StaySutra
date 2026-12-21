"use client";

import { useState } from "react";
import { AnimatePresence, m, useReducedMotion } from "framer-motion";
import { Button, ButtonLink } from "@/components/primitives/Button";
import { Field, TextArea } from "@/components/primitives/Field";
import { Icon } from "@/components/primitives/Icon";
import { cn } from "@/lib/utils";

const WORDS = ["", "Not for us", "It was fine", "Good stay", "Really good", "Unforgettable"];

/**
 * The guest's review. Stars first — the answer most people already have —
 * then the words. Nothing is published until the StaySutra team reads it.
 */
export function ReviewForm({ token, guestName, property }: { token: string; guestName: string; property: { name: string; slug: string } }) {
  const reduced = useReducedMotion();
  const [rating, setRating] = useState(0);
  const [hover, setHover] = useState(0);
  const [v, setV] = useState({ title: "", body: "", authorName: guestName, city: "", ridingWith: "", stayedOn: "" });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const shown = hover || rating;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!rating) return setErrors({ rating: "Choose a rating first." });
    setBusy(true);
    setProblem(null);
    try {
      const res = await fetch("/api/review", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ token, rating, ...v, stayedOn: v.stayedOn || null }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) return setDone(true);
      setErrors(body.fields ?? {});
      setProblem(body.error ?? "Something went wrong. Try again in a moment.");
    } catch {
      setProblem("The connection dropped. Try again in a moment.");
    } finally {
      setBusy(false);
    }
  };

  if (done)
    return (
      <m.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.6 }} className="flex flex-col items-center py-10 text-center">
        <m.span
          initial={reduced ? false : { scale: 0.3, rotate: -40 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: "spring", bounce: 0.5, duration: 0.7 }}
          className="grid size-20 place-items-center rounded-full bg-gold-500 text-gold-ink shadow-[0_0_60px_-10px_rgb(233_185_60/0.7)]"
        >
          <Icon name="heart" size={34} className="fill-current" />
        </m.span>
        <h2 className="t-display-m mt-8">Thank you, {v.authorName.split(" ")[0]}.</h2>
        <p className="t-lede mt-4 max-w-[42ch]">Your review of {property.name} is with us. It goes on the website once someone from StaySutra has read it — usually within a day.</p>
        <div className="mt-10 flex flex-wrap justify-center gap-3">
          <ButtonLink href={`/stays/${property.slug}`}>See {property.name}</ButtonLink>
          <ButtonLink href="/stays" variant="outline">
            Plan the next one
          </ButtonLink>
        </div>
      </m.div>
    );

  return (
    <form onSubmit={submit} className="space-y-8" noValidate>
      <fieldset>
        <legend className="mb-4 block text-xs font-semibold uppercase tracking-[0.16em] text-text-low">How was it?</legend>
        <div className="flex items-center gap-1.5 sm:gap-2" onPointerLeave={() => setHover(0)} role="radiogroup" aria-label="Rating">
          {[1, 2, 3, 4, 5].map((n) => {
            const lit = n <= shown;
            return (
              <m.button
                key={n}
                type="button"
                role="radio"
                aria-checked={rating === n}
                aria-label={`${n} ${n === 1 ? "star" : "stars"} — ${WORDS[n]}`}
                onPointerEnter={() => setHover(n)}
                onClick={() => {
                  setRating(n);
                  setErrors((e) => ({ ...e, rating: "" }));
                }}
                whileTap={reduced ? undefined : { scale: 0.85 }}
                animate={lit && !reduced ? { scale: [1, 1.18, 1] } : { scale: 1 }}
                transition={{ duration: 0.35, delay: lit ? (n - 1) * 0.03 : 0 }}
                className="press grid size-12 shrink-0 place-items-center rounded-full sm:size-14"
              >
                <Icon name="star" size={34} className={cn("transition-colors duration-200", lit ? "fill-gold-500 text-gold-500 drop-shadow-[0_0_12px_rgb(233_185_60/0.55)]" : "text-text-dim")} />
              </m.button>
            );
          })}
        </div>
        {/* Its own line, its height kept: beside the stars it moved them from under the finger, and the tap was lost. */}
        <div className="mt-2 h-6">
          <AnimatePresence mode="wait">
            {shown > 0 && (
              <m.span key={shown} initial={{ opacity: 0, x: -6 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} className="ml-3 font-display text-lg text-text-hi" style={{ fontWeight: 700 }}>
                {WORDS[shown]}
              </m.span>
            )}
          </AnimatePresence>
        </div>
        {errors.rating && <p className="mt-3 text-[0.8125rem] text-[color:var(--color-err)]">{errors.rating}</p>}
      </fieldset>

      <Field label="In a line" placeholder="Woke up to the valley in cloud" maxLength={80} value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} error={errors.title} />
      <TextArea
        label="Your review"
        required
        rows={6}
        maxLength={2000}
        placeholder="What made it — the place, the host, the road there. What should the next guest know?"
        value={v.body}
        onChange={(e) => setV({ ...v, body: e.target.value })}
        error={errors.body}
        hint={`${v.body.trim().length < 30 ? `${30 - v.body.trim().length} more characters to go` : "Thank you — that helps the next guest."}`}
      />
      <div className="grid gap-6 sm:grid-cols-2">
        <Field label="Your name, as shown" required maxLength={60} value={v.authorName} onChange={(e) => setV({ ...v, authorName: e.target.value })} error={errors.authorName} hint="First name and an initial is plenty." />
        <Field label="Where you’re from" placeholder="Pune" maxLength={60} value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} />
        <Field label="When you stayed" type="month" value={v.stayedOn} onChange={(e) => setV({ ...v, stayedOn: e.target.value })} max={new Date().toISOString().slice(0, 7)} />
        <Field label="Riding?" placeholder="Himalayan 450 — leave empty if not" maxLength={60} value={v.ridingWith} onChange={(e) => setV({ ...v, ridingWith: e.target.value })} />
      </div>

      {problem && (
        <p role="alert" className="flex items-start gap-2 text-[0.9375rem] text-[color:var(--color-err)]">
          <Icon name="close" size={16} className="mt-1 shrink-0" />
          {problem}
        </p>
      )}

      <div className="flex flex-col gap-4 border-t border-[color:var(--hairline)] pt-8 sm:flex-row sm:items-center sm:justify-between">
        <p className="t-caption max-w-[40ch]">Read by the StaySutra team before it goes on the website. We never show your phone number or email.</p>
        <Button type="submit" disabled={busy}>
          {busy ? "Sending…" : "Send review"}
        </Button>
      </div>
    </form>
  );
}
