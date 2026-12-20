"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import type { EnquiryForm as Form } from "./EnquiryForm";

const EnquiryForm = dynamic(() => import("./EnquiryForm").then((m) => m.EnquiryForm), { ssr: false });

/**
 * The enquiry form at the foot of a stay. It and its validation are a tenth of
 * the page's script, so they come when the guest is on the way there, or at
 * once if they arrived by a link to it. The box holds its height meanwhile.
 */
export function LazyEnquiryForm(props: ComponentProps<typeof Form>) {
  const box = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    if (!box.current) return;
    const io = new IntersectionObserver(([e]) => e?.isIntersecting && (setNear(true), io.disconnect()), { rootMargin: "900px" });
    io.observe(box.current);
    return () => io.disconnect();
  }, []);
  return (
    <div ref={box} className={near ? undefined : "min-h-[38rem]"}>
      {near && <EnquiryForm {...props} />}
    </div>
  );
}
