"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { Avatar, Badge, Button, ButtonLink, Card, DetailRow, EmptyState, Field, PageHeader, SaveButton, Segmented, Textarea, type Tone } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { ConfirmDialog, Sheet } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { waDigits } from "@/lib/phone";
import { inr } from "@/lib/utils";
import { safe } from "@/lib/connection";
import * as server from "./actions";

const approveSubmission = safe(server.approveSubmission);
const declineSubmission = safe(server.declineSubmission);
const deleteSubmission = safe(server.deleteSubmission);
const saveReviewNote = safe(server.saveReviewNote);
const startReview = safe(server.startReview);

type Status = "PENDING" | "UNDER_REVIEW" | "APPROVED" | "REJECTED";

export interface Submission {
  id: string;
  refCode: string;
  status: Status;
  ownerName: string;
  ownerPhone: string;
  ownerEmail: string;
  propertyName: string;
  type: string;
  place: string;
  maxGuests: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  amenities: string[];
  facilities: string[];
  bikes: string;
  price: number | null;
  notes: string | null;
  reviewNote: string;
  decidedBy: string | null;
  propertyId: string | null;
  createdAt: string;
  photos: { id: string; name: string }[];
  documents: { id: string; name: string; bytes: number }[];
}

const STATUS: Record<Status, { label: string; tone: Tone }> = {
  PENDING: { label: "New", tone: "info" },
  UNDER_REVIEW: { label: "In review", tone: "warn" },
  APPROVED: { label: "Approved", tone: "ok" },
  REJECTED: { label: "Declined", tone: "neutral" },
};

type Filter = "open" | "APPROVED" | "REJECTED";
const file = (id: string, w?: number) => `/api/admin/submissions/${id}${w ? `?w=${w}` : ""}`;
const wa = (phone: string, text: string) => `https://wa.me/${waDigits(phone)}?text=${encodeURIComponent(text)}`;

/**
 * Properties owners have asked to list, from the form on the website. Read
 * one, look at its photos and papers, then approve it into a draft property or
 * decline it. DPR §10.5
 */
export function SubmissionBoard({ submissions, initialOpen }: { submissions: Submission[]; initialOpen: string | null }) {
  const [openId, setOpenId] = useState(initialOpen);
  useEffect(() => {
    if (initialOpen) setOpenId(initialOpen);
  }, [initialOpen]);
  const count = (f: Filter) => submissions.filter((s) => inFilter(s, f)).length;
  const [filter, setFilter] = useState<Filter>("open");
  const shown = submissions.filter((s) => inFilter(s, filter));
  const open = submissions.find((s) => s.id === openId) ?? null;

  return (
    <>
      <PageHeader title="Owner requests" description="Properties that owners have asked you to list, sent from “List your property” on the website." />
      <Segmented
        id="submission-filter"
        value={filter}
        onChange={setFilter}
        options={[
          { value: "open", label: "To decide", count: count("open") },
          { value: "APPROVED", label: "Approved", count: count("APPROVED") },
          { value: "REJECTED", label: "Declined", count: count("REJECTED") },
        ]}
        className="mb-5"
      />
      {shown.length ? (
        <Card padded={false} className="overflow-hidden">
          <ul className="p-1.5">
            {shown.map((s) => (
              <li key={s.id}>
                <button type="button" onClick={() => setOpenId(s.id)} className="flex w-full items-center gap-4 rounded-[16px] p-2.5 text-left transition-colors hover:bg-fill sm:p-3">
                  <span className="relative aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-[12px] bg-fill-2 sm:w-28">
                    {/* Private files, so they cannot go through the public image service. */}
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {s.photos[0] && <img src={file(s.photos[0].id, 320)} alt="" loading="lazy" className="size-full object-cover" />}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-callout font-semibold text-fg">{s.propertyName}</span>
                    <span className="mt-0.5 block truncate text-subhead text-fg-3">
                      {s.type} in {s.place}
                    </span>
                    <span className="mt-1 block truncate text-footnote text-fg-3">
                      {s.ownerName}, {day(s.createdAt)}
                    </span>
                  </span>
                  <Badge tone={STATUS[s.status].tone} dot>
                    {STATUS[s.status].label}
                  </Badge>
                  <AdminIcon name="chevronRight" size={16} className="hidden shrink-0 text-fg-4 sm:block" />
                </button>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon="door"
            title={submissions.length ? "Nothing here" : "No requests yet"}
            body={filter === "open" ? "When an owner sends their property from the website, it lands here with their photos and papers." : filter === "APPROVED" ? "Requests you approve are kept here, with a link to the property." : "Requests you decline are kept here."}
          />
        </Card>
      )}
      <Sheet open={Boolean(open)} onClose={() => setOpenId(null)} title={open?.propertyName} subtitle={open ? `${open.refCode}, sent ${day(open.createdAt)}` : ""} width={620}>
        {open && <Detail key={open.id} s={open} onClose={() => setOpenId(null)} />}
      </Sheet>
    </>
  );
}

const inFilter = (s: Submission, f: Filter) => (f === "open" ? s.status === "PENDING" || s.status === "UNDER_REVIEW" : s.status === f);

function Detail({ s, onClose }: { s: Submission; onClose: () => void }) {
  const toast = useToast();
  const router = useRouter();
  const [note, setNote] = useState(s.reviewNote);
  const [busy, setBusy] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<"approve" | "decline" | "delete" | null>(null);
  const undecided = s.status === "PENDING" || s.status === "UNDER_REVIEW";
  const dirty = note !== s.reviewNote;
  useUnsaved(dirty);
  const first = s.ownerName.split(" ")[0];

  const act = async <T,>(key: string, fn: () => Promise<{ ok: true; data: T } | { ok: false; error: string }>) => {
    setBusy(key);
    const res = await fn();
    setBusy(null);
    setConfirm(null);
    if (!res.ok) {
      toast({ kind: "error", title: "That did not work", body: res.error });
      return null;
    }
    router.refresh();
    return res;
  };

  const approve = async () => {
    const res = await act("approve", () => approveSubmission(s.id));
    if (!res) return;
    toast({
      title: "Draft property ready",
      body: res.data.lost ? `${res.data.lost} of the photos could not be read. Ask ${first} to send ${res.data.lost === 1 ? "it" : "them"} again.` : "Describe the photos, write about the stay, then publish it.",
    });
    onClose();
    router.push(`/dashboard/properties/${res.data.propertyId}`);
  };

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Avatar name={s.ownerName} size={44} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-headline text-fg">{s.ownerName}</p>
          <p className="truncate text-subhead text-fg-3">{s.ownerEmail}</p>
        </div>
        <Badge tone={STATUS[s.status].tone} dot>
          {STATUS[s.status].label}
        </Badge>
      </div>
      <div className="grid grid-cols-3 gap-2">
        <Reach href={wa(s.ownerPhone, `Hi ${first}, this is StaySutra about ${s.propertyName} (${s.refCode}).`)} icon="whatsapp" label="WhatsApp" primary />
        <Reach href={`tel:${s.ownerPhone.replace(/[\s-]/g, "")}`} icon="phone" label="Call" />
        <Reach href={`mailto:${s.ownerEmail}?subject=${encodeURIComponent(`${s.propertyName} on StaySutra (${s.refCode})`)}`} icon="mail" label="Email" />
      </div>

      <section aria-label="Photos">
        <h3 className="mb-2 text-subhead font-semibold text-fg-2">Photos</h3>
        <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          {s.photos.map((p, i) => (
            <a key={p.id} href={file(p.id, 1600)} target="_blank" rel="noreferrer" aria-label={`Open photo ${i + 1}`} className="relative aspect-square overflow-hidden rounded-[12px] bg-fill-2 transition active:scale-[0.97]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={file(p.id, 320)} alt="" loading="lazy" className="size-full object-cover" />
            </a>
          ))}
        </div>
      </section>

      <section aria-label="Papers">
        <h3 className="mb-2 text-subhead font-semibold text-fg-2">Papers</h3>
        {s.documents.length ? (
          <ul className="space-y-1.5">
            {s.documents.map((d) => (
              <li key={d.id}>
                <a href={file(d.id)} className="flex items-center gap-3 rounded-[12px] bg-fill px-3.5 py-2.5 text-callout text-fg transition-colors hover:bg-fill-2">
                  <AdminIcon name="download" size={16} className="shrink-0 text-fg-3" />
                  <span className="min-w-0 flex-1 truncate">{d.name}</span>
                  <span className="shrink-0 text-footnote tabular-nums text-fg-3">{d.bytes > 1048576 ? `${(d.bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(d.bytes / 1024))} KB`}</span>
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-subhead text-fg-3">None sent. Ask for proof of ownership before you list it.</p>
        )}
      </section>

      <dl className="divide-y divide-line rounded-[16px] bg-fill px-4">
        <DetailRow label="Type">{s.type}</DetailRow>
        <DetailRow label="Where">{s.place}</DetailRow>
        <DetailRow label="Sleeps">{s.maxGuests ?? "Not given"}</DetailRow>
        <DetailRow label="Bedrooms">{s.bedrooms ?? "Not given"}</DetailRow>
        <DetailRow label="Bathrooms">{s.bathrooms ?? "Not given"}</DetailRow>
        <DetailRow label="Price they expect">{s.price ? `${inr(s.price)} a night` : "Not given"}</DetailRow>
        <DetailRow label="Bike parking">{s.bikes}</DetailRow>
        {s.amenities.length > 0 && <DetailRow label="Amenities">{s.amenities.join(", ")}</DetailRow>}
        {s.facilities.length > 0 && <DetailRow label="For riders">{s.facilities.join(", ")}</DetailRow>}
      </dl>
      {s.notes && <p className="whitespace-pre-wrap rounded-[16px] bg-fill p-4 text-callout leading-relaxed text-fg">{s.notes}</p>}

      <div>
        <Field label="Your notes" hint="Only the team sees this.">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} className="min-h-[5rem]" maxLength={2000} placeholder="Visited on Saturday. Papers are in his father’s name." />
        </Field>
        <div className="mt-2 flex justify-end">
          <SaveButton size="sm" saving={busy === "note"} dirty={dirty} label="Save note" onClick={async () => void ((await act("note", () => saveReviewNote(s.id, note))) && toast({ title: "Note saved" }))} />
        </div>
      </div>

      <div className="flex flex-wrap gap-2 border-t border-line pt-5">
        {undecided && (
          <>
            <Button variant="primary" icon="check" loading={busy === "approve"} disabled={Boolean(busy)} onClick={() => setConfirm("approve")}>
              Approve
            </Button>
            {s.status === "PENDING" && (
              <Button variant="secondary" loading={busy === "review"} disabled={Boolean(busy)} onClick={() => act("review", () => startReview(s.id))}>
                Mark in review
              </Button>
            )}
            <Button variant="ghost" disabled={Boolean(busy)} onClick={() => setConfirm("decline")}>
              Decline
            </Button>
          </>
        )}
        {s.status === "APPROVED" && s.propertyId && (
          <ButtonLink href={`/dashboard/properties/${s.propertyId}`} variant="primary" icon="properties">
            Open the property
          </ButtonLink>
        )}
        {s.status === "REJECTED" && (
          <>
            <Button variant="secondary" icon="refresh" loading={busy === "review"} onClick={() => act("review", () => startReview(s.id))}>
              Reopen
            </Button>
            <ButtonLink external href={wa(s.ownerPhone, `Hi ${first}, thank you for sending us ${s.propertyName}. We can’t list it right now, but we would like to keep your details for later. StaySutra`)} variant="ghost" icon="whatsapp">
              Tell {first}
            </ButtonLink>
            <Button variant="danger" icon="trash" className="ml-auto" onClick={() => setConfirm("delete")}>
              Delete
            </Button>
          </>
        )}
      </div>
      {s.decidedBy && !undecided && (
        <p className="text-footnote text-fg-3">
          {STATUS[s.status].label} by {s.decidedBy}.
        </p>
      )}

      <ConfirmDialog
        open={confirm === "approve"}
        title={`Approve ${s.propertyName}?`}
        body="This starts a draft property with their details and photos. It stays off the website until you publish it."
        confirmLabel="Approve"
        onCancel={() => setConfirm(null)}
        onConfirm={approve}
        safeAction
      />
      <ConfirmDialog
        open={confirm === "decline"}
        title={`Decline ${s.propertyName}?`}
        body={`${first} is not told automatically. You can send them a message next, or reopen this later.`}
        confirmLabel="Decline"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => void ((await act("decline", () => declineSubmission(s.id))) && toast({ title: "Declined" }))}
      />
      <ConfirmDialog
        open={confirm === "delete"}
        title="Delete this request for good?"
        body={`${first}’s details, photos and papers are erased. This cannot be undone.`}
        confirmLabel="Delete"
        onCancel={() => setConfirm(null)}
        onConfirm={async () => {
          if (!(await act("delete", () => deleteSubmission(s.id)))) return;
          onClose();
          toast({ title: "Request deleted" });
        }}
      />
    </div>
  );
}

function Reach({ href, icon, label, primary }: { href: string; icon: "whatsapp" | "phone" | "mail"; label: string; primary?: boolean }) {
  return (
    <a
      href={href}
      target={icon === "whatsapp" ? "_blank" : undefined}
      rel="noreferrer"
      className={`flex flex-col items-center gap-1.5 rounded-[18px] py-3 text-footnote font-semibold transition-[background-color,transform] active:scale-95 ${primary ? "bg-pos text-white hover:brightness-105" : "bg-fill text-fg hover:bg-fill-2"}`}
    >
      <AdminIcon name={icon} size={20} />
      {label}
    </a>
  );
}

const day = (iso: string) => new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" }).format(new Date(iso));
