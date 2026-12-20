"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, CardHeader, IconButton } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { ConfirmDialog } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { safe } from "@/lib/connection";
import { plural } from "@/lib/utils";
import type { BackupFile } from "@/lib/server/backup/store";
import * as server from "./backup-actions";
import { gb, PasswordSheet, Problem, withPassword, WorkBar, type Ask, type Work } from "./backup-ui";
import { ImportCard } from "./ImportCard";

const downloadLink = safe(server.downloadLink);
const deleteBackup = safe(server.deleteBackup);

export interface BackupInfo {
  files: BackupFile[];
  photos: number;
  videos: number;
  fileBytes: number;
}

const when = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });

function download(href: string) {
  const a = document.createElement("a");
  a.href = href;
  a.download = "";
  a.click();
}

/** Takes a copy of everything out, and puts one back. */
export function BackupPanel({ info }: { info: BackupInfo }) {
  const toast = useToast();
  const router = useRouter();
  const [ask, setAsk] = useState<Ask | null>(null);
  const [exporting, setExporting] = useState<Work | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<BackupFile | null>(null);
  const [restoring, setRestoring] = useState<server.Source | null>(null);
  const taken = useCallback(() => setRestoring(null), []);

  const startExport = () =>
    setAsk({
      title: "Export everything",
      body: "The zip holds guests’ names and phone numbers, so confirm it’s you. Keep the file somewhere private.",
      label: "Start export",
      run: (password) =>
        withPassword<{ bytes: number; href: string }>("/api/admin/backup", { password }, {
          onWork: (w) => {
            setProblem(null);
            setExporting(w);
          },
          onDone: (r) => {
            setExporting(null);
            download(r.href);
            toast({ title: "Backup ready", body: `${gb(r.bytes)}. Your browser is downloading it now.` });
            router.refresh();
          },
          onFail: (p) => {
            setExporting(null);
            setProblem(p);
          },
        }),
    });

  const askDownload = (f: BackupFile) =>
    setAsk({
      title: "Download this backup",
      body: "It holds guests’ details, so confirm it’s you.",
      label: "Download",
      run: async (password) => {
        const res = await downloadLink(f.name, password);
        if (!res.ok) return res.error;
        download(res.data.href);
        return null;
      },
    });

  const inside = [
    "Properties, prices and calendars",
    `${plural(info.photos, "photo")}${info.videos ? ` and ${plural(info.videos, "video")}` : ""} (${gb(info.fileBytes)}), in folders`,
    "Enquiries, notes and reviews",
    "Website words, page photos and settings",
    "Stories, destinations and Studio",
    "Visitor analytics and activity",
  ];

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader title="Export everything" description="One zip with all of the dashboard’s data, photos and videos. Keep it as a backup, or use it to move to another server." />
        <ul className="mb-5 grid gap-x-6 gap-y-1.5 text-subhead text-fg-2 sm:grid-cols-2">
          {inside.map((t) => (
            <li key={t} className="flex items-center gap-2">
              <AdminIcon name="check" size={14} strokeWidth={2.4} className="shrink-0 text-pos-text" />
              {t}
            </li>
          ))}
        </ul>
        {exporting ? (
          <WorkBar work={exporting} note="Stay on this page. The download starts by itself when it is ready." />
        ) : (
          <Button variant="primary" icon="download" onClick={startExport}>
            Export everything
          </Button>
        )}
        {problem && <Problem text={problem} />}
        <p className="mt-4 text-footnote text-fg-3">Sign-in accounts and passwords are never included.</p>
      </Card>

      <ImportCard source={restoring} onTaken={taken} ask={setAsk} />

      <Card>
        <CardHeader title="Saved on the server" description="Your last three exports, and a safety copy of the records from before each import." />
        {info.files.length === 0 ? (
          <p className="rounded-[14px] bg-fill px-4 py-5 text-center text-subhead text-fg-3">Nothing yet. Your first export will appear here.</p>
        ) : (
          <ul>
            {info.files.map((f) => (
              <li key={f.name} className="flex flex-wrap items-center gap-x-4 gap-y-2 border-t border-line py-3">
                <span className="min-w-0 flex-1 basis-48">
                  <span className="flex items-center gap-2 text-callout font-medium text-fg">
                    {when.format(new Date(f.at))}
                    {f.kind === "safety" && <Badge tone="info">Safety copy</Badge>}
                  </span>
                  <span className="block text-subhead text-fg-3">
                    {gb(f.bytes)}
                    {f.kind === "safety" && ", records only"}
                  </span>
                </span>
                <span className="flex items-center gap-1.5">
                  <Button size="sm" variant="ghost" onClick={() => setRestoring({ backup: f.name })}>
                    Restore
                  </Button>
                  <Button size="sm" icon="download" onClick={() => askDownload(f)}>
                    Download
                  </Button>
                  <IconButton icon="trash" label={`Delete the backup from ${when.format(new Date(f.at))}`} size={34} onClick={() => setRemoving(f)} />
                </span>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <PasswordSheet ask={ask} onClose={() => setAsk(null)} />
      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this backup?"
        body="It is removed from the server for good. Copies you have downloaded are not affected."
        confirmLabel="Delete backup"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const res = await deleteBackup(removing!.name);
          setRemoving(null);
          toast(res.ok ? { title: "Backup deleted" } : { kind: "error", title: res.error });
          router.refresh();
        }}
      />
    </div>
  );
}
