"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { Button, Card, CardHeader, Field, Input, SaveButton, Switch, Textarea } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { useToast } from "@/components/admin/toast";
import { useUnsaved } from "@/components/admin/unsaved";
import { safe } from "@/lib/connection";
import * as server from "../content/actions";

const saveSettings = safe(server.saveSettings);

export type BusinessSettings = {
  whatsappNumber: string;
  phone: string;
  email: string;
  instagram: string;
  instagramHandle: string;
  officeLocality: string;
  responseTime: string;
  emailEachEnquiry: boolean;
  emailSummary: boolean;
  googleAnalyticsId: string;
  googleVerification: string;
  announcement: { enabled: boolean; text: string; href: string };
  cancellation: string;
};

/** How guests reach the business, the announcement bar and the default cancellation terms. */
export function BusinessForm({ initial, emailOn }: { initial: BusinessSettings; emailOn: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [busy, setBusy] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const set = <K extends keyof BusinessSettings>(k: K, v: BusinessSettings[K]) => setS((cur) => ({ ...cur, [k]: v }));
  const dirty = JSON.stringify(s) !== JSON.stringify(initial);
  useUnsaved(dirty && !busy);
  // The server tidies what was typed (spaces, a pasted Google tag); show what it kept.
  const settled = useRef(false);
  useEffect(() => {
    if (!settled.current) return;
    settled.current = false;
    setS(initial);
  }, [initial]);

  const save = async () => {
    setBusy(true);
    const res = await saveSettings(s);
    setBusy(false);
    if (!res.ok) {
      setErrors(res.fields ?? {});
      return toast({ kind: "error", title: res.error });
    }
    setErrors({});
    settled.current = true;
    toast({ title: "Settings saved", body: "Live everywhere on the website." });
    router.refresh();
  };

  return (
    <div className="space-y-4 pb-24">
      <Card>
        <CardHeader title="Announcement bar" description="A gold strip across the top of every page. Off unless you need it." />
        <Switch checked={s.announcement.enabled} onChange={(v) => set("announcement", { ...s.announcement, enabled: v })} label="Show the announcement" />
        <AnimatePresence initial={false}>
          {s.announcement.enabled && (
            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ type: "spring", bounce: 0, duration: 0.35 }} className="overflow-hidden">
              <div className="grid gap-4 pt-5 sm:grid-cols-[1fr_14rem]">
                <Field label="Text" count={s.announcement.text.length} max={120} error={errors["announcement.text"]}>
                  <Input value={s.announcement.text} onChange={(e) => set("announcement", { ...s.announcement, text: e.target.value })} placeholder="Diwali weekends are filling — ask about dates now" />
                </Field>
                <Field label="Links to" error={errors["announcement.href"]}>
                  <Input value={s.announcement.href} onChange={(e) => set("announcement", { ...s.announcement, href: e.target.value })} placeholder="/stays" />
                </Field>
              </div>
              {s.announcement.text && (
                <div className="mt-4">
                  <p className="mb-1.5 px-0.5 text-footnote font-medium text-fg-3">Preview</p>
                  <div className="overflow-hidden rounded-[10px] bg-[#e9b93c] py-2 text-center text-[0.8125rem] font-medium text-[#1a1204]">{s.announcement.text}</div>
                </div>
              )}
            </motion.div>
          )}
        </AnimatePresence>
      </Card>
      <Card>
        <CardHeader title="How guests reach you" description="Every WhatsApp button on the site uses this number from the moment you save." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="WhatsApp number" hint="Country code, then the number — digits only." error={errors.whatsappNumber}>
            <Input value={s.whatsappNumber} onChange={(e) => set("whatsappNumber", e.target.value.replace(/\D/g, ""))} inputMode="numeric" leading={<AdminIcon name="whatsapp" size={15} />} />
          </Field>
          <Field label="Phone, as shown" error={errors.phone}>
            <Input value={s.phone} onChange={(e) => set("phone", e.target.value)} leading={<AdminIcon name="phone" size={15} />} />
          </Field>
          <Field label="Email" hint={emailOn ? "Shown on the website. New enquiries are emailed here." : "Shown on the website. Email alerts for enquiries are not switched on yet."} error={errors.email}>
            <Input value={s.email} onChange={(e) => set("email", e.target.value)} type="email" leading={<AdminIcon name="mail" size={15} />} />
          </Field>
          <Field label="Based in" error={errors.officeLocality}>
            <Input value={s.officeLocality} onChange={(e) => set("officeLocality", e.target.value)} leading={<AdminIcon name="pin" size={15} />} />
          </Field>
          <Field label="Instagram link" error={errors.instagram}>
            <Input value={s.instagram} onChange={(e) => set("instagram", e.target.value)} />
          </Field>
          <Field label="Instagram handle">
            <Input value={s.instagramHandle} onChange={(e) => set("instagramHandle", e.target.value)} />
          </Field>
          <Field label="Reply promise" className="sm:col-span-2" count={s.responseTime.length} max={120}>
            <Input value={s.responseTime} onChange={(e) => set("responseTime", e.target.value)} />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Email" description={emailOn ? `Sent to ${initial.email}.` : "These start working once email is set up on the server."} />
        <div className="space-y-5">
          <Switch checked={s.emailEachEnquiry} onChange={(v) => set("emailEachEnquiry", v)} label="Each new message" description="An email the moment a guest or an owner writes in." />
          <Switch checked={s.emailSummary} onChange={(v) => set("emailSummary", v)} label="Morning summary" description="Once a day after nine: who is waiting for a reply, and who arrives today." />
        </div>
      </Card>
      <Card>
        <CardHeader title="Google" description="Two codes from the business’s own Google account. Leave them empty until you have them." />
        <div className="grid gap-5 sm:grid-cols-2">
          <Field label="Analytics ID" hint="From analytics.google.com. It starts with G-." error={errors.googleAnalyticsId}>
            <Input value={s.googleAnalyticsId} onChange={(e) => set("googleAnalyticsId", e.target.value)} placeholder="G-AB12CD34EF" />
          </Field>
          <Field label="Search Console code" hint="From search.google.com/search-console, under “HTML tag”. Paste the whole tag or just its code." error={errors.googleVerification}>
            <Input value={s.googleVerification} onChange={(e) => set("googleVerification", e.target.value)} />
          </Field>
        </div>
      </Card>
      <Card>
        <CardHeader title="Cancellation policy" description="Shown on every stay that has no terms of its own." />
        <Field count={s.cancellation.length} max={800} error={errors.cancellation}>
          <Textarea aria-label="Cancellation policy" value={s.cancellation} onChange={(e) => set("cancellation", e.target.value)} className="min-h-[8rem]" />
        </Field>
      </Card>

      {/* Appears only when there is something to save. */}
      <AnimatePresence>
        {(dirty || busy) && (
          <motion.div
            data-bar
            initial={{ y: 40, opacity: 0, scale: 0.96 }}
            animate={{ y: 0, opacity: 1, scale: 1 }}
            exit={{ y: 40, opacity: 0, scale: 0.96 }}
            transition={{ type: "spring", bounce: 0.18, duration: 0.42 }}
            className="d-glass-float fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+5.25rem)] z-50 mx-auto flex max-w-md items-center gap-3 rounded-full py-2 pl-5 pr-2 lg:bottom-6"
          >
            <span className="flex flex-1 items-center gap-2 text-callout font-medium text-fg">
              <span className="size-2 rounded-full bg-caution" /> Unsaved changes
            </span>
            <Button variant="ghost" onClick={() => (setS(initial), setErrors({}))}>
              Discard
            </Button>
            <SaveButton saving={busy} dirty={dirty} onClick={save} label="Save settings" />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
