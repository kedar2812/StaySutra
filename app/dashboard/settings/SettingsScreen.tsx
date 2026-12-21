"use client";

import { useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { Badge, Button, Card, CardHeader, Field, Input, PageHeader, SaveButton, Segmented } from "@/components/admin/ui";
import { AdminIcon, type AdminIconName } from "@/components/admin/icons";
import { ThemeSwitch } from "@/components/admin/shell";
import { useToast } from "@/components/admin/toast";
import { guarded } from "@/components/admin/unsaved";
import { MIN_PASSWORD } from "@/lib/password";
import { safe } from "@/lib/connection";
import * as server from "./actions";
import { BackupPanel, type BackupInfo } from "./BackupPanel";
import { BusinessForm, type BusinessSettings } from "./BusinessForm";
import { Hub, type HubSection } from "./Hub";
import { ArchivePanel } from "./ArchivePanel";
import type { Archived } from "./archive-actions";

const changePassword = safe(server.changePassword);
const saveName = safe(server.saveName);
const signOutOthers = safe(server.signOutOthers);

type Device = { name: string; since: string; here: boolean };

type Tab = "overview" | "account" | "business" | "backups" | "archive";

/** The dashboard's control room: an overview of everything, then the settings that live here. */
export function SettingsScreen({
  user,
  devices,
  hub,
  business,
  emailOn,
  backup,
  archive,
}: {
  user: { name: string; email: string };
  devices: Device[];
  hub: HubSection[];
  business: BusinessSettings | null;
  emailOn: boolean;
  backup: BackupInfo | null;
  archive: Archived[];
}) {
  const tabs: { value: Tab; label: string; icon: AdminIconName }[] = [
    { value: "overview", label: "Overview", icon: "grid" },
    { value: "account", label: "Your account", icon: "user" },
  ];
  if (business) tabs.push({ value: "business", label: "Business details", icon: "phone" });
  if (backup) tabs.push({ value: "backups", label: "Backups", icon: "cloud" });
  tabs.push({ value: "archive", label: "Archive", icon: "refresh" });

  // In the address, so a section can be linked to, and Back returns to the overview.
  const asked = useSearchParams().get("tab");
  const tab = tabs.find((t) => t.value === asked)?.value ?? "overview";

  return (
    <>
      <PageHeader title="Settings" description="Everything you can change, and how it stands right now." />
      <Segmented
        id="settings-tabs"
        value={tab}
        onChange={(t) => t !== tab && guarded(() => window.history.pushState(null, "", t === "overview" ? "/dashboard/settings" : `/dashboard/settings?tab=${t}`))}
        options={tabs}
        className="mb-6"
      />
      {tab === "overview" && <Hub sections={hub} />}
      <div className="max-w-[52rem]">
        {tab === "business" && business && <BusinessForm initial={business} emailOn={emailOn} />}
        {/* Kept in place while hidden, so an import carries on if you look at another tab. */}
        {backup && (
          <div hidden={tab !== "backups"}>
            <BackupPanel info={backup} />
          </div>
        )}
        {tab === "archive" && <ArchivePanel rows={archive} />}
        {tab === "account" && (
          <div className="space-y-4">
            <NameCard user={user} />
            <PasswordCard email={user.email} />
            <DevicesCard devices={devices} />
            <Card>
              <CardHeader title="Appearance" />
              <div className="max-w-sm">
                <ThemeSwitch wide />
              </div>
            </Card>
          </div>
        )}
      </div>
    </>
  );
}

function NameCard({ user }: { user: { name: string; email: string } }) {
  const toast = useToast();
  const router = useRouter();
  const [name, setName] = useState(user.name);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const dirty = name.trim() !== user.name;

  return (
    <Card>
      <CardHeader title="You" />
      <div className="grid gap-5 sm:grid-cols-2">
        <Field label="Name" error={error}>
          <Input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} autoComplete="name" />
        </Field>
        <Field label="Email" hint="What you sign in with.">
          <Input value={user.email} readOnly disabled leading={<AdminIcon name="mail" size={15} />} />
        </Field>
      </div>
      <SaveButton
        className="mt-5"
        label="Save name"
        saving={busy}
        dirty={dirty}
        onClick={async () => {
          setBusy(true);
          const res = await saveName(name);
          setBusy(false);
          if (!res.ok) return setError(res.fields?.name ?? res.error);
          setError(undefined);
          toast({ title: "Name saved" });
          router.refresh();
        }}
      />
    </Card>
  );
}

function PasswordCard({ email }: { email: string }) {
  const toast = useToast();
  const router = useRouter();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const long = next.length >= MIN_PASSWORD;
  const match = again === next;

  return (
    <Card>
      <CardHeader title="Change password" description="Signs you out on every other device." />
      <form
        onSubmit={async (e) => {
          e.preventDefault();
          if (busy || !current || !long || !match) return;
          setBusy(true);
          const res = await changePassword({ current, next });
          setBusy(false);
          if (!res.ok) return setError(Object.values(res.fields ?? {})[0] ?? res.error);
          setError(undefined);
          setCurrent("");
          setNext("");
          setAgain("");
          toast({ title: "Password changed", body: "Use the new one next time you sign in." });
          router.refresh();
        }}
      >
        {/* Tells a password manager which account this belongs to. */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <div className="max-w-sm space-y-4">
          <Field label="Current password" htmlFor="current-password">
            <Input id="current-password" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} />
          </Field>
          <Field label="New password" htmlFor="new-password" hint={long ? "Long enough." : `At least ${MIN_PASSWORD} characters.`}>
            <Input id="new-password" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} />
          </Field>
          <Field label="New password again" htmlFor="confirm-password" error={again && !match && again.length >= next.length ? "The two don’t match yet." : null}>
            <Input id="confirm-password" type="password" autoComplete="new-password" value={again} onChange={(e) => setAgain(e.target.value)} />
          </Field>
        </div>
        {error && (
          <p role="alert" className="mt-4 flex max-w-sm items-center gap-2 rounded-[12px] bg-neg/10 px-3 py-2.5 text-callout font-medium text-neg-text">
            <AdminIcon name="alert" size={15} />
            {error}
          </p>
        )}
        <Button type="submit" variant="primary" icon="lock" loading={busy} disabled={!current || !long || !match} className="mt-5">
          Change password
        </Button>
      </form>
    </Card>
  );
}

function DevicesCard({ devices }: { devices: Device[] }) {
  const toast = useToast();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const others = devices.filter((d) => !d.here).length;
  return (
    <Card>
      <CardHeader title="Where you’re signed in" description="Anything here you don’t recognise? Sign it out and change your password." />
      <ul>
        {devices.map((d, i) => (
          <li key={i} className="flex items-center justify-between gap-4 border-t border-line py-3">
            <span className="min-w-0">
              <span className="block truncate text-callout font-medium text-fg">{d.name}</span>
              <span className="block text-subhead text-fg-3">Signed in {d.since}</span>
            </span>
            {d.here && <Badge tone="ok">This device</Badge>}
          </li>
        ))}
      </ul>
      {others > 0 && (
        <Button
          className="mt-4"
          variant="secondary"
          icon="logout"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            const res = await signOutOthers();
            setBusy(false);
            if (!res.ok) return toast({ kind: "error", title: res.error });
            toast({ title: `Signed out of ${res.data} other ${res.data === 1 ? "device" : "devices"}` });
            router.refresh();
          }}
        >
          Sign out other devices
        </Button>
      )}
    </Card>
  );
}
