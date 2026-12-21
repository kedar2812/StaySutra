"use client";

import { createContext, useContext, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ConfirmDialog } from "./sheet";

/**
 * Nobody loses typing to a stray click. A form calls useUnsaved(dirty); while
 * any form on the screen is dirty, following a link, pressing Back, or closing
 * the sheet the form is in asks first.
 */
const open = new Set<symbol>();
let ask: ((go: () => void) => void) | null = null;

/** A sheet watches only the forms inside it. */
export const SheetForms = createContext<Set<symbol> | null>(null);

export function useUnsaved(dirty: boolean) {
  const sheet = useContext(SheetForms);
  const id = useRef(Symbol("form"));
  useEffect(() => {
    if (!dirty) return;
    const me = id.current;
    open.add(me);
    sheet?.add(me);
    return () => {
      open.delete(me);
      sheet?.delete(me);
    };
  }, [dirty, sheet]);
}

/** Runs `go` now, or once the person agrees to lose what they typed. */
export function guarded(go: () => void, forms: Set<symbol> = open) {
  if (forms.size && ask) ask(go);
  else go();
}

export function UnsavedGuard() {
  const router = useRouter();
  const [pending, setPending] = useState<{ go: () => void } | null>(null);

  useEffect(() => {
    ask = (go) => setPending({ go });
    let here = location.href;
    let state: unknown = history.state;
    let leaving = false;

    const onClick = (e: MouseEvent) => {
      if (!open.size || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const a = (e.target as Element).closest?.("a[href]") as HTMLAnchorElement | null;
      if (!a || a.target === "_blank" || a.hasAttribute("download") || a.origin !== location.origin || a.pathname.startsWith("/api/")) return;
      if (a.pathname === location.pathname && a.search === location.search) return;
      e.preventDefault();
      e.stopPropagation();
      const to = a.pathname + a.search + a.hash;
      setPending({ go: () => router.push(to) });
    };
    // Back and Forward have already changed the address by now: put it back, then ask.
    const onPop = (e: PopStateEvent) => {
      if (!open.size || leaving) {
        leaving = false;
        return;
      }
      e.stopImmediatePropagation();
      history.pushState(state, "", here);
      setPending({
        go: () => {
          leaving = true;
          open.clear();
          history.back();
        },
      });
    };
    const remember = setInterval(() => {
      here = location.href;
      state = history.state;
    }, 400);
    const onLeave = (e: BeforeUnloadEvent) => {
      if (open.size) e.preventDefault();
    };
    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPop, true);
    window.addEventListener("beforeunload", onLeave);
    return () => {
      ask = null;
      clearInterval(remember);
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPop, true);
      window.removeEventListener("beforeunload", onLeave);
    };
  }, [router]);

  return (
    <ConfirmDialog
      open={Boolean(pending)}
      title="Leave without saving?"
      body="What you changed here will be lost."
      confirmLabel="Leave"
      cancelLabel="Keep editing"
      onCancel={() => setPending(null)}
      onConfirm={() => {
        const go = pending?.go;
        setPending(null);
        go?.();
      }}
    />
  );
}
