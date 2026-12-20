import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { authorize, Forbidden, type Capability, type SessionUser } from "../auth";
import { UserError } from "../action";

export const ownerOnly = (request: Request) => signedIn(request, "backup.manage");

/** Someone allowed to do this, on a request that came from the dashboard itself. */
export async function signedIn(request: Request, capability: Capability): Promise<SessionUser | NextResponse> {
  const site = request.headers.get("sec-fetch-site");
  if (site && site !== "same-origin") return NextResponse.json({ error: "Open this from the dashboard." }, { status: 403 });
  try {
    return await authorize(capability);
  } catch (e) {
    return NextResponse.json({ error: e instanceof Forbidden ? e.message : "Sign in again." }, { status: 401 });
  }
}

export type Event = { step: string; done: number; total: number } | { error: string } | { result: unknown };

export function explain(e: unknown): string {
  if (e instanceof UserError) return e.message;
  if ((e as NodeJS.ErrnoException)?.code === "ENOSPC") return "The server ran out of space. Delete old backups and try again.";
  console.error("[backup]", e);
  return "Something went wrong on the server. Nothing was changed.";
}

/**
 * Runs a long job and reports on it line by line as it goes. The job is not
 * tied to the page: if the connection drops halfway, an import still finishes.
 */
export function report(work: (onProgress: (step: string, done: number, total: number) => void) => Promise<unknown>): Response {
  const enc = new TextEncoder();
  let open = true;
  const body = new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (e: Event) => {
        if (!open) return;
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {
          open = false;
        }
      };
      let last = 0;
      let step = "";
      void work((s, done, total) => {
        const now = Date.now();
        if (s === step && now - last < 100) return;
        last = now;
        step = s;
        send({ step: s, done, total });
      })
        .then((result) => send({ result }), (e) => send({ error: explain(e) }))
        .finally(() => {
          if (open) controller.close();
          open = false;
        });
    },
    cancel() {
      open = false;
    },
  });
  // no-transform: a proxy that compressed this would hold lines back.
  return new Response(body, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store, no-transform" } });
}

/* — Download tickets ————————————————————————————————————————————— */

/**
 * A download is a plain link, which cannot carry a password. So the password
 * is checked first and buys a ticket: for one person, one file, five minutes.
 */
type Ticket = { name: string; userId: string; until: number };
const store = globalThis as { staysutraTickets?: Map<string, Ticket> };
const tickets = (store.staysutraTickets ??= new Map<string, Ticket>());

export function issueTicket(name: string, userId: string): string {
  for (const [k, t] of tickets) if (t.until < Date.now()) tickets.delete(k);
  const id = randomBytes(24).toString("base64url");
  tickets.set(id, { name, userId, until: Date.now() + 5 * 60_000 });
  return `/api/admin/backup?ticket=${id}`;
}

export function redeemTicket(id: string, userId: string): string | null {
  const t = tickets.get(id);
  return t && t.until > Date.now() && t.userId === userId ? t.name : null;
}
