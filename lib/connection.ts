"use client";

import { useEffect, useReducer, useState } from "react";

export type Connection = "ok" | "offline" | "back" | "slow";

/** Long jobs that report on themselves; taking a while is not a sign of anything. */
const PATIENT = /^\/api\/(?:admin\/(?:backup|media)|owner-submission)/;
const SLOW_MS = 8000;

/** Next.js fetching a screen you are going to, or refreshing the one you are on. */
function isScreen(init?: RequestInit) {
  const h = new Headers(init?.headers);
  return h.has("rsc") && !h.has("next-router-prefetch") && (init?.method ?? "GET") === "GET";
}

/** A server action: what it brings back redraws the screen too. */
const isAction = (init?: RequestInit) => new Headers(init?.headers).has("next-action");

/**
 * When such a fetch fails, Next.js gives up and loads the address afresh. With
 * no connection that swaps the dashboard, and anything typed into it, for the
 * browser's own offline page. So wait for the connection and ask again.
 */
async function patiently(ask: () => Promise<Response>): Promise<Response> {
  for (let tries = 0; ; tries++) {
    try {
      return await ask();
    } catch (e) {
      if (!(e instanceof TypeError) || (navigator.onLine && tries >= 3)) throw e;
      if (navigator.onLine) await new Promise((r) => setTimeout(r, 1000 * (tries + 1)));
      else await new Promise((r) => window.addEventListener("online", r, { once: true }));
    }
  }
}

/**
 * How the connection is doing, from what actually happens to requests.
 *
 * "Offline" is the browser's own word for it. "Slow" means something this page
 * asked for has gone eight seconds without an answer. Browsers will happily
 * claim to be online on a hotel Wi-Fi that carries nothing, so that one matters
 * more. A change that fails outright is reported where it was made: see safe().
 */
export function useConnection(): [Connection, () => void] {
  const [state, setState] = useState<Connection>("ok");
  /*
   * React can finish receiving a new screen and then leave it undrawn until
   * something else on the page changes: about one save in four, with the
   * server a few milliseconds away. Any state change wakes it, so each screen
   * that arrives is followed by a few that change nothing.
   */
  const [, wake] = useReducer((n: number) => n + 1, 0);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const show = (s: Connection, forMs?: number) => {
      clearTimeout(timer);
      setState(s);
      if (forMs) timer = setTimeout(() => setState("ok"), forMs);
    };
    if (!navigator.onLine) show("offline");
    const off = () => show("offline");
    const on = () => show("back", 3000);
    window.addEventListener("offline", off);
    window.addEventListener("online", on);

    const real = window.fetch;
    let waiting = 0;
    const watched: typeof fetch = async (input, init) => {
      const url = new URL(input instanceof Request ? input.url : String(input), location.href);
      if (url.origin !== location.origin || PATIENT.test(url.pathname)) return real(input, init);
      let late = false;
      const slow = setTimeout(() => {
        late = true;
        waiting++;
        if (navigator.onLine) show("slow");
      }, SLOW_MS);
      try {
        return await (isScreen(init) ? patiently(() => real(input, init)) : real(input, init));
      } finally {
        clearTimeout(slow);
        if (isScreen(init) || isAction(init)) for (const ms of [40, 200, 800, 2500]) setTimeout(wake, ms);
        if (late && --waiting === 0) setState((s) => (s === "slow" ? "ok" : s));
      }
    };
    window.fetch = watched;

    return () => {
      clearTimeout(timer);
      window.removeEventListener("offline", off);
      window.removeEventListener("online", on);
      // Someone may have wrapped it again since; leave theirs in place.
      if (window.fetch === watched) window.fetch = real;
    };
  }, []);

  return [state, () => setState("ok")];
}

/** What to say when a request never got a proper answer. */
export function connectionProblem(e?: unknown): string {
  if (typeof navigator !== "undefined" && !navigator.onLine) return "You’re offline, so this did not go through. Reconnect and try again.";
  if (e instanceof TypeError || e === undefined) return "The connection dropped before the server answered. Check your internet and try again.";
  return "The server didn’t answer properly. Refresh the page and try again.";
}

/**
 * A server action that cannot leave a button spinning. If the request fails on
 * the way, the caller gets the same kind of answer as for any other refusal.
 */
export function safe<A extends unknown[], R extends { ok: boolean }>(action: (...args: A) => Promise<R>) {
  return async (...args: A): Promise<R | { ok: false; error: string; fields?: Record<string, string> }> => {
    try {
      return await action(...args);
    } catch (e) {
      // redirect() arrives as an exception and belongs to the router.
      if (String((e as { digest?: string })?.digest).startsWith("NEXT_")) throw e;
      return { ok: false, error: connectionProblem(e) };
    }
  };
}

/**
 * Sends a body and says how much has gone. XHR, because fetch still cannot
 * report upload progress everywhere. Rejects only when the network fails.
 */
export function sendWithProgress(url: string, body: XMLHttpRequestBodyInit, onSent: (bytes: number, total: number) => void, signal?: AbortSignal): Promise<{ status: number; data: Record<string, unknown> }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.upload.onprogress = (e) => e.lengthComputable && onSent(e.loaded, e.total);
    xhr.onload = () => {
      let data: Record<string, unknown> = {};
      try {
        data = JSON.parse(xhr.responseText) as Record<string, unknown>;
      } catch {}
      resolve({ status: xhr.status, data });
    };
    xhr.onerror = () => reject(new TypeError("connection dropped"));
    xhr.onabort = () => reject(new DOMException("cancelled", "AbortError"));
    signal?.addEventListener("abort", () => xhr.abort(), { once: true });
    xhr.open("POST", url);
    xhr.send(body);
  });
}
