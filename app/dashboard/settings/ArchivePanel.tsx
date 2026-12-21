"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, EmptyState, IconButton } from "@/components/admin/ui";
import { AdminIcon, type AdminIconName } from "@/components/admin/icons";
import { ConfirmDialog } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { safe } from "@/lib/connection";
import { archiveProperty } from "../properties/actions";
import { archiveEnquiry } from "../enquiries/actions";
import { archiveDestination } from "../destinations/actions";
import { deleteStory } from "../stories/actions";
import * as server from "./archive-actions";

const eraseEnquiry = safe(server.eraseEnquiry);

type Row = server.Archived;
const KIND: Record<Row["kind"], { label: string; icon: AdminIconName; restore: (id: string) => Promise<{ ok: boolean; error?: string }>; back: string }> = {
  property: { label: "Property", icon: "properties", restore: (id) => safe(archiveProperty)(id, true), back: "It is a draft again, off the website until you publish it." },
  enquiry: { label: "Enquiry", icon: "inbox", restore: (id) => safe(archiveEnquiry)(id, true), back: "It is back in the inbox." },
  story: { label: "Story", icon: "stories", restore: (id) => safe(deleteStory)(id, true), back: "It is a draft again." },
  destination: { label: "Destination", icon: "map", restore: (id) => safe(archiveDestination)(id, true), back: "Its page is on the website again." },
};
const day = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

/** What was archived or deleted, and the way back. */
export function ArchivePanel({ rows }: { rows: Row[] }) {
  const router = useRouter();
  const toast = useToast();
  const [busy, setBusy] = useState<string | null>(null);
  const [erasing, setErasing] = useState<Row | null>(null);

  if (!rows.length)
    return (
      <Card>
        <EmptyState icon="refresh" title="The archive is empty" body="Properties, enquiries, stories and destinations you remove are kept here, and can be put back." />
      </Card>
    );
  return (
    <>
      <Card padded={false} className="overflow-hidden">
        <ul className="divide-y divide-line">
          {rows.map((r) => {
            const k = KIND[r.kind];
            return (
              <li key={r.id} className="flex items-center gap-3 px-4 py-3 sm:px-5">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-fill-2 text-fg-3">
                  <AdminIcon name={k.icon} size={17} />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-callout font-semibold text-fg">{r.title}</span>
                  <span className="block truncate text-footnote text-fg-3">
                    {k.label}, {r.detail}. Removed {day.format(new Date(r.at))}
                  </span>
                </span>
                <Button
                  size="sm"
                  variant="secondary"
                  aria-label={`Restore ${r.title}`}
                  loading={busy === r.id}
                  onClick={async () => {
                    setBusy(r.id);
                    const res = await k.restore(r.id);
                    setBusy(null);
                    if (!res.ok) return toast({ kind: "error", title: "Not restored", body: res.error });
                    toast({ title: `${r.title} restored`, body: k.back });
                    router.refresh();
                  }}
                >
                  Restore
                </Button>
                {r.kind === "enquiry" && <IconButton icon="trash" label={`Erase ${r.title}’s details for good`} size={32} onClick={() => setErasing(r)} />}
              </li>
            );
          })}
        </ul>
      </Card>
      <ConfirmDialog
        open={Boolean(erasing)}
        title={`Erase ${erasing?.title}’s enquiry?`}
        body="Their name, number, messages and your notes are deleted for good. This cannot be undone."
        confirmLabel="Erase"
        onCancel={() => setErasing(null)}
        onConfirm={async () => {
          const res = await eraseEnquiry(erasing!.id);
          setErasing(null);
          if (!res.ok) return toast({ kind: "error", title: "Not erased", body: res.error });
          toast({ title: "Erased" });
          router.refresh();
        }}
      />
    </>
  );
}
