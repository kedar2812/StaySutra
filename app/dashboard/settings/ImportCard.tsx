"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, CardHeader } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { eta, mb } from "@/components/admin/uploads";
import { CHUNK_BYTES, MAX_BACKUP_BYTES } from "@/lib/backup";
import { connectionProblem, safe, sendWithProgress } from "@/lib/connection";
import type { Choices, Outcome, Plan } from "@/lib/server/backup/restore";
import { cn } from "@/lib/utils";
import * as server from "./backup-actions";
import { Bar, gb, Problem, withPassword, WorkBar, type Ask, type Work } from "./backup-ui";
import { ImportReview } from "./ImportReview";

const startUpload = safe(server.startUpload);
const discardUpload = safe(server.discardUpload);
const inspect = safe(server.inspect);

type Source = server.Source;
type Stage =
  | { at: "choose"; problem?: string }
  | { at: "uploading"; sent: number; total: number; speed: number; note?: string }
  | { at: "checking" }
  | { at: "review"; source: Source; plan: Plan }
  | { at: "working"; work: Work }
  | { at: "done"; outcome: Outcome };

/** Brings a backup in: send it, see what it would do, decide, and only then write. */
export function ImportCard({ source, onTaken, ask }: { source: Source | null; onTaken: () => void; ask: (a: Ask) => void }) {
  const router = useRouter();
  const [stage, setStage] = useState<Stage>({ at: "choose" });
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const card = useRef<HTMLDivElement>(null);
  const stop = useRef<AbortController | null>(null);
  const moving = stage.at === "uploading" || stage.at === "working";

  const look = async (s: Source) => {
    setStage({ at: "checking" });
    const res = await inspect(s);
    if (res.ok) return setStage({ at: "review", source: s, plan: res.data });
    if ("upload" in s) void discardUpload(s.upload);
    setStage({ at: "choose", problem: res.error });
  };

  // "Restore" on a saved backup joins in here, at the checking step.
  useEffect(() => {
    if (!source) return;
    onTaken();
    card.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    void look(source);
  }, [source, onTaken]);

  useEffect(() => {
    if (!moving) return;
    const hold = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", hold);
    return () => window.removeEventListener("beforeunload", hold);
  }, [moving]);

  useEffect(() => () => stop.current?.abort(), []);

  const upload = async (file: File) => {
    if (!/\.zip$/i.test(file.name)) return setStage({ at: "choose", problem: "That is not a zip. Choose the backup exactly as it was downloaded." });
    if (file.size > MAX_BACKUP_BYTES) return setStage({ at: "choose", problem: "That file is over the 10 GB limit." });
    const abort = new AbortController();
    stop.current = abort;
    setStage({ at: "uploading", sent: 0, total: file.size, speed: 0 });
    const begun = await startUpload(file.size);
    if (!begun.ok) return setStage({ at: "choose", problem: begun.error });
    const { id } = begun.data;
    try {
      await sendInPieces(file, id, abort.signal, (sent, speed, note) => setStage({ at: "uploading", sent, total: file.size, speed, note }));
    } catch (e) {
      void discardUpload(id);
      return setStage({ at: "choose", problem: abort.signal.aborted ? undefined : (e as Error).message });
    }
    await look({ upload: id });
  };

  const apply = (from: Source, choices: Choices) =>
    ask({
      title: "Import this backup",
      body: "A safety copy of your records is saved first. Nothing already here is deleted.",
      label: "Import",
      run: (password) =>
        withPassword<Outcome>("/api/admin/backup/import", { password, source: from, choices }, {
          onWork: (work) => setStage({ at: "working", work }),
          onDone: (outcome) => {
            setStage({ at: "done", outcome });
            router.refresh();
          },
          onFail: (problem) => setStage({ at: "choose", problem }),
        }),
    });

  return (
    <div ref={card} className="scroll-mt-20">
      <Card>
        <CardHeader title="Import a backup" description="Adds whatever is missing here. If something already exists and is different, you choose which one to keep." />

        {stage.at === "choose" && (
          <>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setOver(true);
              }}
              onDragLeave={() => setOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setOver(false);
                const f = e.dataTransfer.files[0];
                if (f) void upload(f);
              }}
              className={cn(
                "flex w-full flex-col items-center gap-2 rounded-[18px] px-6 py-8 text-center transition-[background-color,box-shadow]",
                over ? "bg-accent/10 shadow-[inset_0_0_0_2px_var(--d-accent)]" : "bg-fill/60 shadow-[inset_0_0_0_1.5px_var(--d-line-2)] hover:bg-fill",
              )}
            >
              <AdminIcon name="upload" size={22} className="text-fg-2" />
              <span className="text-callout font-semibold text-fg">{over ? "Let go to upload" : "Drop a backup zip here, or choose it"}</span>
              <span className="text-footnote text-fg-3">Nothing changes until you have seen what is in it.</span>
            </button>
            <input
              ref={input}
              type="file"
              accept=".zip,application/zip"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (f) void upload(f);
              }}
            />
            {stage.problem && <Problem text={stage.problem} />}
          </>
        )}

        {stage.at === "uploading" && (
          <>
            <Bar
              label="Uploading the backup"
              value={stage.sent / stage.total}
              detail={stage.note ?? [`${gb(stage.sent)} of ${gb(stage.total)}`, stage.speed > 1024 && `${mb(stage.speed)}/s`, stage.speed > 1024 && eta((stage.total - stage.sent) / stage.speed)].filter(Boolean).join("  ·  ")}
            />
            <Button className="mt-4" variant="ghost" onClick={() => stop.current?.abort()}>
              Cancel
            </Button>
          </>
        )}
        {stage.at === "checking" && <Bar label="Comparing it with what is here" value={null} detail="Nothing is being changed." />}
        {stage.at === "review" && (
          <ImportReview
            plan={stage.plan}
            onCancel={() => {
              if ("upload" in stage.source) void discardUpload(stage.source.upload);
              setStage({ at: "choose" });
            }}
            onImport={(choices) => apply(stage.source, choices)}
          />
        )}
        {stage.at === "working" && <WorkBar work={stage.work} note="Stay here to see the result. It finishes even if your connection drops." />}
        {stage.at === "done" && <Done outcome={stage.outcome} onClose={() => setStage({ at: "choose" })} />}
      </Card>
    </div>
  );
}

function Done({ outcome: o, onClose }: { outcome: Outcome; onClose: () => void }) {
  const facts: [number, string][] = [
    [o.added, "added"],
    [o.replaced, "replaced"],
    [o.kept, "kept as they were"],
    [o.photos, "files copied"],
  ];
  return (
    <div role="status">
      <p className="flex items-center gap-2 text-headline text-fg">
        <AdminIcon name="checkCircle" size={20} className="text-pos-text" /> Backup imported
      </p>
      <p className="mt-2 text-callout text-fg-2">
        {facts
          .filter(([n]) => n > 0)
          .map(([n, what]) => `${n} ${what}`)
          .join(", ") || "Everything in it was already here"}
        .
      </p>
      {o.missing > 0 && <p className="mt-2 text-subhead text-caution-text">{o.missing} photos were skipped because their files were not in the backup.</p>}
      {o.replaced > 0 && <p className="mt-2 text-subhead text-fg-3">Changed your mind? Restore the newest safety copy below and choose “Use backup” to put the replaced records back.</p>}
      <Button className="mt-4" onClick={onClose}>
        Done
      </Button>
    </div>
  );
}

/**
 * Sends a big file a piece at a time. The server says how much it has, so a
 * dropped connection costs one piece, not the whole upload. Waits longer after
 * each failure, and gives up after about two minutes of nothing getting through.
 */
async function sendInPieces(file: File, id: string, signal: AbortSignal, report: (sent: number, speed: number, note?: string) => void) {
  const began = performance.now();
  let sent = 0;
  let moved = 0;
  let failures = 0;
  while (sent < file.size) {
    const at = sent;
    const piece = file.slice(at, at + CHUNK_BYTES);
    const answer = await sendWithProgress(
      `/api/admin/backup/upload?id=${id}&offset=${at}`,
      piece,
      (n, total) => {
        const now = (n / total) * piece.size;
        report(at + now, (moved + now) / Math.max(0.5, (performance.now() - began) / 1000));
      },
      signal,
    ).catch((e: unknown) => {
      if (signal.aborted) throw e;
      return null;
    });

    if (answer && (answer.status === 200 || answer.status === 409) && typeof answer.data.have === "number") {
      if (answer.status === 200) moved += piece.size;
      sent = answer.data.have;
      failures = 0;
      continue;
    }
    if (answer && answer.status < 500) throw new Error(typeof answer.data.error === "string" ? answer.data.error : "The upload was refused. Refresh the page and try again.");

    if (++failures > 7) throw new Error(connectionProblem());
    report(sent, 0, navigator.onLine ? "The connection dropped. Trying again…" : "You’re offline. This carries on once you’re back.");
    await new Promise((r) => setTimeout(r, Math.min(30_000, 1000 * 2 ** (failures - 1))));
    if (signal.aborted) throw new Error("cancelled");
  }
}
