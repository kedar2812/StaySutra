"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, PageHeader, SaveButton, Segmented, Select, Switch, Textarea } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { Sheet } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { CopyField } from "../calendar/CalendarBoard";
import { waDigits } from "@/lib/phone";
import { cn } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";

const addReview = safe(server.addReview);
const declineReview = safe(server.declineReview);
const makeReviewLink = safe(server.makeReviewLink);
const replyToReview = safe(server.replyToReview);
const setReviewFeatured = safe(server.setReviewFeatured);
const setReviewPublished = safe(server.setReviewPublished);

export interface AdminReview {
  id: string;
  authorName: string;
  city: string | null;
  rating: number;
  title: string | null;
  body: string;
  ridingWith: string | null;
  stayedOn: string | null;
  source: string;
  isVerified: boolean;
  isPublished: boolean;
  isFeatured: boolean;
  rejected: boolean;
  reply: string | null;
  createdAt: string;
  property: { id: string; name: string; slug: string };
}

type Prop = { id: string; name: string; rating: number | null; count: number };
type Filter = "pending" | "published" | "declined" | "all";

export const SOURCE_LABEL: Record<string, string> = {
  STAYSUTRA: "StaySutra",
  AIRBNB: "Airbnb",
  GOOGLE: "Google",
  BOOKING_COM: "Booking.com",
  WHATSAPP: "WhatsApp",
  OTHER: "Elsewhere",
};

/**
 * Reviews: what guests said, and what goes on the website. A review is
 * private until it is published; publishing updates the stay's rating
 * everywhere it shows. Verified reviews came through a private link sent after
 * a confirmed stay. Reviews from Airbnb, Google and elsewhere can be added by
 * hand, with their source shown.
 */
export function ReviewBoard({ reviews, properties, openInvites }: { reviews: AdminReview[]; properties: Prop[]; openInvites: number }) {
  const pending = reviews.filter((r) => !r.isPublished && !r.rejected);
  const [filter, setFilter] = useState<Filter>(pending.length ? "pending" : "published");
  const [adding, setAdding] = useState(false);
  const [inviting, setInviting] = useState(false);
  const shown = useMemo(
    () => reviews.filter((r) => (filter === "all" ? true : filter === "pending" ? !r.isPublished && !r.rejected : filter === "published" ? r.isPublished : r.rejected)),
    [reviews, filter],
  );
  const published = reviews.filter((r) => r.isPublished);
  const avg = published.length ? published.reduce((n, r) => n + r.rating, 0) / published.length : null;

  return (
    <>
      <PageHeader
        title="Reviews"
        description="What guests said about their stay. Nothing goes on the website until it is published here."
        actions={
          <>
            <Button variant="plain" icon="plus" onClick={() => setAdding(true)}>
              Add a review
            </Button>
            <Button variant="primary" icon="link" onClick={() => setInviting(true)}>
              Ask a guest
            </Button>
          </>
        }
      />

      <section className="mb-5 grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Figure label="Average rating" value={avg ? avg.toFixed(1) : "—"} note={avg ? <Stars n={Math.round(avg)} /> : "No published reviews yet"} />
        <Figure label="Published" value={String(published.length)} note={`${published.filter((r) => r.isFeatured).length} on the homepage`} />
        <Figure label="Waiting for you" value={String(pending.length)} note={pending.length ? "Read and publish" : "All read"} emphasis={pending.length > 0} />
        <Figure label="Links out" value={String(openInvites)} note="Guests who haven’t written yet" />
      </section>

      <Segmented
        id="review-filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "pending", label: "To read", count: pending.length },
          { value: "published", label: "Published", count: published.length },
          { value: "declined", label: "Declined", count: reviews.filter((r) => r.rejected).length },
          { value: "all", label: "All", count: reviews.length },
        ]}
        className="mb-4"
      />

      {shown.length ? (
        <div className="grid gap-3 xl:grid-cols-2">
          <AnimatePresence initial={false}>
            {shown.map((r) => (
              <motion.div key={r.id} layout initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, scale: 0.97 }} transition={{ type: "spring", bounce: 0, duration: 0.35 }}>
                <ReviewCard r={r} />
              </motion.div>
            ))}
          </AnimatePresence>
        </div>
      ) : (
        <Card>
          <EmptyState
            icon="star"
            title={filter === "pending" ? "Nothing waiting" : reviews.length ? "Nothing here" : "No reviews yet"}
            body={
              reviews.length
                ? "Reviews guests send through their link land under “To read”."
                : "After a stay is confirmed, use “Ask a guest” — or the button on the enquiry — to send a private review link on WhatsApp."
            }
            action={!reviews.length && <Button variant="primary" icon="link" onClick={() => setInviting(true)}>Ask a guest</Button>}
          />
        </Card>
      )}

      <Sheet open={adding} onClose={() => setAdding(false)} title="Add a review" subtitle="One a guest left on Airbnb, Google or elsewhere">
        {adding && <AddForm properties={properties} onDone={() => setAdding(false)} />}
      </Sheet>
      <Sheet open={inviting} onClose={() => setInviting(false)} title="Ask a guest for a review" subtitle="A private link, for one guest, valid 60 days">
        {inviting && <InviteForm properties={properties} onDone={() => setInviting(false)} />}
      </Sheet>
    </>
  );
}

function Figure({ label, value, note, emphasis }: { label: string; value: string; note: React.ReactNode; emphasis?: boolean }) {
  return (
    <div className={cn("rounded-[20px] p-4 shadow-tile sm:p-5", emphasis ? "bg-accent text-accent-fg" : "bg-panel")}>
      <p className={cn("text-subhead font-semibold", emphasis ? "text-accent-fg/80" : "text-fg-2")}>{label}</p>
      <p className={cn("mt-2 text-[1.875rem] font-bold leading-none tracking-[-0.03em]", emphasis ? "text-accent-fg" : "text-fg")}>{value}</p>
      <div className={cn("mt-2 text-footnote", emphasis ? "text-accent-fg/75" : "text-fg-3")}>{note}</div>
    </div>
  );
}

export function Stars({ n, size = 14 }: { n: number; size?: number }) {
  return (
    <span className="inline-flex gap-0.5" aria-label={`${n} out of 5`}>
      {[1, 2, 3, 4, 5].map((i) => (
        <svg key={i} width={size} height={size} viewBox="0 0 24 24" aria-hidden className={i <= n ? "text-accent" : "text-fill-3"}>
          <path fill="currentColor" d="m12 3.6 2.6 5.4 5.9.7-4.4 4 1.2 5.8L12 16.6l-5.3 2.9 1.2-5.8-4.4-4 5.9-.7z" />
        </svg>
      ))}
    </span>
  );
}

function ReviewCard({ r }: { r: AdminReview }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [replying, setReplying] = useState(false);
  const [reply, setReply] = useState(r.reply ?? "");
  useUnsaved(replying && reply !== (r.reply ?? "") && !busy);

  const act = async (key: string, fn: () => Promise<{ ok: boolean; error?: string }>, done: { title: string; body?: string; undo?: () => Promise<void> }) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    if (!res.ok) {
      toast({ kind: "error", title: "Not saved", body: res.error });
      return false;
    }
    toast(done);
    router.refresh();
    return true;
  };

  return (
    <article className={cn("flex h-full flex-col rounded-[20px] bg-panel p-5 shadow-tile", r.rejected && "opacity-60")}>
      <header className="flex items-start gap-3">
        <Avatar name={r.authorName} size={40} />
        <div className="min-w-0 flex-1">
          <p className="flex flex-wrap items-center gap-x-2 text-callout font-semibold text-fg">
            {r.authorName}
            {r.city && <span className="font-normal text-fg-3">{r.city}</span>}
          </p>
          <p className="mt-0.5 flex flex-wrap items-center gap-2 text-footnote text-fg-3">
            <Stars n={r.rating} />
            <span>{r.property.name}</span>
            {r.stayedOn && <span>· stayed {month(r.stayedOn)}</span>}
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          {r.isPublished ? <Badge tone="ok" dot>Live</Badge> : r.rejected ? <Badge>Declined</Badge> : <Badge tone="info" dot>New</Badge>}
          {r.isVerified ? <Badge tone="gold">Verified stay</Badge> : <Badge>{SOURCE_LABEL[r.source] ?? r.source}</Badge>}
        </div>
      </header>

      {r.title && <p className="mt-4 text-headline text-fg">{r.title}</p>}
      <p className={cn("whitespace-pre-wrap text-callout leading-relaxed text-fg-2", r.title ? "mt-1" : "mt-4")}>{r.body}</p>
      {r.ridingWith && (
        <p className="mt-3 flex items-center gap-1.5 text-footnote font-medium text-fg-3">
          <AdminIcon name="bike" size={14} /> Riding a {r.ridingWith}
        </p>
      )}

      <AnimatePresence initial={false}>
        {(replying || r.reply) && (
          <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
            <div className="mt-4 rounded-[14px] bg-fill p-3.5">
              <p className="mb-2 text-footnote font-semibold text-fg-2">Reply from StaySutra</p>
              {replying ? (
                <>
                  <Textarea value={reply} onChange={(e) => setReply(e.target.value)} className="min-h-[4.5rem]" placeholder="Thank you for riding out to us…" maxLength={800} />
                  <div className="mt-2 flex justify-end gap-2">
                    <Button size="sm" variant="ghost" onClick={() => (setReply(r.reply ?? ""), setReplying(false))}>
                      Cancel
                    </Button>
                    <SaveButton
                      size="sm"
                      saving={busy === "reply"}
                      dirty={reply !== (r.reply ?? "")}
                      onClick={async () => {
                        if (await act("reply", () => replyToReview(r.id, reply), { title: reply ? "Reply saved" : "Reply removed" })) setReplying(false);
                      }}
                    />
                  </div>
                </>
              ) : (
                <p className="whitespace-pre-wrap text-subhead leading-relaxed text-fg-2">{r.reply}</p>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <footer className="mt-auto flex flex-wrap items-center gap-2 pt-5">
        {!r.isPublished ? (
          <Button
            size="sm"
            variant="primary"
            icon="check"
            loading={busy === "pub"}
            onClick={() =>
              act("pub", () => setReviewPublished(r.id, true), {
                title: "Published",
                body: `On ${r.property.name}’s page now.`,
                undo: async () => {
                  if (!(await setReviewPublished(r.id, false)).ok) return toast({ kind: "error", title: "Could not undo that", body: "Check your internet and try again." });
                  router.refresh();
                },
              })
            }
          >
            Publish
          </Button>
        ) : (
          <Button size="sm" variant="secondary" loading={busy === "pub"} onClick={() => act("pub", () => setReviewPublished(r.id, false), { title: "Taken off the website" })}>
            Unpublish
          </Button>
        )}
        {r.isPublished && (
          <Button size="sm" variant={r.isFeatured ? "tinted" : "ghost"} icon="star" loading={busy === "feat"} onClick={() => act("feat", () => setReviewFeatured(r.id, !r.isFeatured), { title: r.isFeatured ? "Off the homepage" : "On the homepage" })}>
            {r.isFeatured ? "On homepage" : "Feature"}
          </Button>
        )}
        {!replying && (
          <Button size="sm" variant="ghost" icon="quote" onClick={() => setReplying(true)}>
            {r.reply ? "Edit reply" : "Reply"}
          </Button>
        )}
        {!r.rejected && !r.isPublished && (
          <Button
            size="sm"
            variant="ghost"
            className="ml-auto text-fg-3"
            loading={busy === "dec"}
            onClick={() =>
              act("dec", () => declineReview(r.id), {
                title: "Declined",
                body: "Kept here, off the website.",
                undo: async () => {
                  if (!(await declineReview(r.id, true)).ok) return toast({ kind: "error", title: "Could not undo that", body: "Check your internet and try again." });
                  router.refresh();
                },
              })
            }
          >
            Decline
          </Button>
        )}
        <span className="ml-auto text-footnote text-fg-4">{new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(new Date(r.createdAt))}</span>
      </footer>
    </article>
  );
}

function AddForm({ properties, onDone }: { properties: Prop[]; onDone: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [v, setV] = useState({ propertyId: properties[0]?.id ?? "", authorName: "", city: "", rating: 5, title: "", body: "", source: "AIRBNB", stayedOn: "", publish: true });
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  useUnsaved(Boolean(v.body.trim() || v.authorName.trim()) && !busy);
  return (
    <div className="space-y-5">
      <Field label="Stay" error={errors.propertyId}>
        <Select value={v.propertyId} onChange={(e) => setV({ ...v, propertyId: e.target.value })}>
          {properties.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
      </Field>
      <div>
        <p className="mb-2 px-0.5 text-subhead font-medium text-fg-2">Rating</p>
        <div className="flex gap-1">
          {[1, 2, 3, 4, 5].map((n) => (
            <button key={n} type="button" aria-label={`${n} stars`} onClick={() => setV({ ...v, rating: n })} className="grid size-11 place-items-center rounded-full transition-transform hover:bg-fill active:scale-90">
              <svg width="26" height="26" viewBox="0 0 24 24" className={n <= v.rating ? "text-accent" : "text-fill-3"} aria-hidden>
                <path fill="currentColor" d="m12 3.6 2.6 5.4 5.9.7-4.4 4 1.2 5.8L12 16.6l-5.3 2.9 1.2-5.8-4.4-4 5.9-.7z" />
              </svg>
            </button>
          ))}
        </div>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Guest’s name" error={errors.authorName}>
          <Input value={v.authorName} onChange={(e) => setV({ ...v, authorName: e.target.value })} placeholder="Ananya R." />
        </Field>
        <Field label="Where from">
          <Input value={v.city} onChange={(e) => setV({ ...v, city: e.target.value })} placeholder="Mumbai" />
        </Field>
        <Field label="Left on">
          <Select value={v.source} onChange={(e) => setV({ ...v, source: e.target.value })}>
            {["AIRBNB", "GOOGLE", "BOOKING_COM", "WHATSAPP", "OTHER"].map((s) => (
              <option key={s} value={s}>
                {SOURCE_LABEL[s]}
              </option>
            ))}
          </Select>
        </Field>
        <Field label="Month of the stay">
          <Input type="month" value={v.stayedOn} onChange={(e) => setV({ ...v, stayedOn: e.target.value })} />
        </Field>
      </div>
      <Field label="Headline (optional)" count={v.title.length} max={80}>
        <Input value={v.title} onChange={(e) => setV({ ...v, title: e.target.value })} />
      </Field>
      <Field label="The review" hint="As the guest wrote it. Fix typos, never meaning." error={errors.body} count={v.body.length} max={2000}>
        <Textarea value={v.body} onChange={(e) => setV({ ...v, body: e.target.value })} className="min-h-[8rem]" />
      </Field>
      <div className="rounded-[16px] bg-fill p-4">
        <Switch checked={v.publish} onChange={(publish) => setV({ ...v, publish })} label="Publish now" description="Shown on the stay’s page with “Review on Airbnb” (or wherever it came from)." />
      </div>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        loading={busy}
        onClick={async () => {
          setBusy(true);
          const res = await addReview(v as Parameters<typeof addReview>[0]);
          if (!res.ok) {
            setBusy(false);
            setErrors(res.fields ?? {});
            return toast({ kind: "error", title: res.error });
          }
          toast({ title: v.publish ? "Review published" : "Review saved" });
          router.refresh();
          onDone();
        }}
      >
        Save review
      </Button>
    </div>
  );
}

export function InviteForm({ properties, onDone, preset }: { properties: Prop[] | { id: string; name: string }[]; onDone: () => void; preset?: { propertyId: string; guestName: string; enquiryId: string; phone?: string } }) {
  const toast = useToast();
  const router = useRouter();
  const [v, setV] = useState({ propertyId: preset?.propertyId ?? properties[0]?.id ?? "", guestName: preset?.guestName ?? "" });
  const [result, setResult] = useState<{ link: string; message: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const wa = (phone?: string) => {
    return `https://wa.me/${waDigits(phone ?? "")}?text=${encodeURIComponent(result?.message ?? "")}`;
  };

  if (result)
    return (
      <motion.div initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="space-y-5">
        <div className="flex flex-col items-center pt-2 text-center">
          <motion.span initial={{ scale: 0.4 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5, duration: 0.5 }} className="grid size-14 place-items-center rounded-full bg-accent text-accent-fg">
            <AdminIcon name="star" size={24} />
          </motion.span>
          <p className="mt-3 text-title2 text-fg">Link ready for {v.guestName.split(" ")[0]}</p>
          <p className="mt-1 text-subhead text-fg-3">One review, valid 60 days. Their review lands under “To read”.</p>
        </div>
        <div className="rounded-[16px] bg-fill p-4 text-subhead leading-relaxed text-fg-2">{result.message}</div>
        <a href={wa(preset?.phone)} target="_blank" rel="noreferrer" className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-pos text-body font-semibold text-white transition active:scale-[0.98]">
          <AdminIcon name="whatsapp" size={19} /> Send on WhatsApp
        </a>
        <CopyField value={result.link} />
        <Button variant="ghost" className="w-full" onClick={onDone}>
          Done
        </Button>
      </motion.div>
    );

  return (
    <div className="space-y-5">
      {!preset && (
        <Field label="Stay">
          <Select value={v.propertyId} onChange={(e) => setV({ ...v, propertyId: e.target.value })}>
            {properties.map((p) => (
              <option key={p.id} value={p.id}>
                {p.name}
              </option>
            ))}
          </Select>
        </Field>
      )}
      <Field label="Guest’s name" hint="The message greets them by first name.">
        <Input value={v.guestName} onChange={(e) => setV({ ...v, guestName: e.target.value })} autoFocus={!preset} />
      </Field>
      <Button
        variant="primary"
        size="lg"
        className="w-full"
        loading={busy}
        disabled={!v.propertyId || v.guestName.trim().length < 2}
        onClick={async () => {
          setBusy(true);
          const res = await makeReviewLink({ ...v, enquiryId: preset?.enquiryId ?? null });
          setBusy(false);
          if (!res.ok) return toast({ kind: "error", title: res.error });
          setResult(res.data);
          router.refresh();
        }}
      >
        Create the link
      </Button>
    </div>
  );
}

function month(ym: string) {
  return new Intl.DateTimeFormat("en-IN", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));
}
