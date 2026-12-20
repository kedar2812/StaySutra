"use client";

import { useEffect, useState } from "react";
import { Button, Field, Input, Meter } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { Sheet } from "@/components/admin/sheet";
import { mb } from "@/components/admin/uploads";
import { connectionProblem } from "@/lib/connection";

export type Work = { step: string; done: number; total: number };
/** `run` answers null when the password was accepted, or what was wrong with it. */
export type Ask = { title: string; body: string; label: string; run: (password: string) => Promise<string | null> };

export const gb = (n: number) => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : mb(n));

/**
 * Starts a long job that needs the password, and follows it line by line.
 * Settles as soon as the password is judged, so the question can close while
 * the job carries on and reports through the callbacks.
 */
export function withPassword<T>(url: string, body: object, on: { onWork: (w: Work) => void; onDone: (r: T) => void; onFail: (problem: string) => void }): Promise<string | null> {
  return new Promise((judged) => {
    void (async () => {
      let res: Response;
      try {
        res = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
      } catch (e) {
        return judged(connectionProblem(e));
      }
      if (!res.ok || !res.body) {
        const b = (await res.json().catch(() => ({}))) as { error?: string };
        return judged(b.error ?? connectionProblem(null));
      }
      judged(null);
      on.onWork({ step: "Starting", done: 0, total: 0 });

      const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
      let rest = "";
      for (;;) {
        const { value, done } = await reader.read().catch(() => ({ value: undefined, done: true }));
        rest += value ?? "";
        const lines = rest.split("\n");
        rest = lines.pop()!;
        for (const line of lines) {
          const e = JSON.parse(line) as Work | { error: string } | { result: T };
          if ("error" in e) return on.onFail(e.error);
          if ("result" in e) return on.onDone(e.result);
          on.onWork(e);
        }
        if (done) return on.onFail("The connection dropped, but the server is still working on it. Wait a minute, then refresh this page to see the result.");
      }
    })();
  });
}

export function Bar({ label, value, detail }: { label: string; value: number | null; detail?: string }) {
  const pct = value === null ? null : Math.round(value * 100);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct ?? undefined}>
      <p className="mb-2 flex items-baseline justify-between gap-4 text-callout font-medium text-fg">
        {label}
        {pct !== null && <span className="tabular-nums text-fg-2">{pct}%</span>}
      </p>
      <Meter value={value} />
      {detail && <p className="mt-2 text-subhead tabular-nums text-fg-3">{detail}</p>}
    </div>
  );
}

export function WorkBar({ work, note }: { work: Work; note: string }) {
  return <Bar label={work.step} value={work.total ? work.done / work.total : null} detail={note} />;
}

export function Problem({ text }: { text: string }) {
  return (
    <p role="alert" className="mt-4 flex items-start gap-2 rounded-[12px] bg-neg/10 px-3 py-2.5 text-callout font-medium text-neg-text">
      <AdminIcon name="alert" size={15} className="mt-0.5 shrink-0" />
      {text}
    </p>
  );
}

export function PasswordSheet({ ask, onClose }: { ask: Ask | null; onClose: () => void }) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setPassword("");
    setError(null);
  }, [ask]);
  return (
    <Sheet open={Boolean(ask)} onClose={() => !busy && onClose()} title={ask?.title} subtitle={ask?.body}>
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ask || busy || !password) return;
          setBusy(true);
          const refusal = await ask.run(password);
          setBusy(false);
          if (refusal) return setError(refusal);
          onClose();
        }}
      >
        <Field label="Your password" htmlFor="confirm-it" error={error}>
          <Input id="confirm-it" type="password" autoComplete="current-password" autoFocus value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        <div className="mt-5 flex gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" variant="primary" loading={busy} disabled={!password}>
            {ask?.label}
          </Button>
        </div>
      </form>
    </Sheet>
  );
}
