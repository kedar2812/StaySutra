import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { hasDatabase } from "@/lib/server/db";
import { readInvite } from "@/lib/server/reviews";
import { ReviewForm } from "@/components/site/ReviewForm";
import { ButtonLink } from "@/components/primitives/Button";
import { getContent } from "@/lib/content";
import { whatsappLink } from "@/lib/site";

export const metadata: Metadata = { title: "Review your stay", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/**
 * Where a guest reviews their stay, from the private link StaySutra sent them
 * after a confirmed booking. One link, one review.
 */
export default async function ReviewPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const state = hasDatabase() ? await readInvite(token) : ({ ok: false, reason: "missing" } as const);
  const { site } = await getContent();

  return (
    <div className="grain relative isolate overflow-hidden pt-[calc(var(--header-h)+3rem)]">
      <div aria-hidden className="pointer-events-none absolute -left-40 top-0 -z-10 h-[34rem] w-[34rem] rounded-full bg-[radial-gradient(closest-side,rgb(233_185_60/0.1),transparent)] blur-2xl" />
      <div className="shell grid gap-12 pb-24 lg:grid-cols-[minmax(0,0.85fr)_minmax(0,1.15fr)] lg:gap-20 lg:pb-32">
        {state.ok ? (
          <>
            <aside className="lg:pt-2">
              <p className="t-overline t-overline-gold">Your stay</p>
              <h1 className="t-display-l mt-4">How was {state.property.name}?</h1>
              <p className="t-lede mt-5 max-w-[40ch]">
                Hi {state.invite.guestName.split(" ")[0]} — a few honest words help the next rider or family decide. It takes two minutes.
              </p>
              {state.property.image && (
                <div className="relative mt-10 hidden aspect-[4/3] overflow-hidden rounded-surface lg:block">
                  <Image src={state.property.image} alt="" fill sizes="35vw" className="object-cover" />
                  <div className="absolute inset-0 bg-gradient-to-t from-[rgb(7_14_26/0.7)] to-transparent" />
                  <p className="absolute inset-x-6 bottom-5 font-display text-xl text-text-hi" style={{ fontWeight: 700 }}>
                    {state.property.name}
                  </p>
                </div>
              )}
            </aside>
            <div className="rounded-surface border border-[color:var(--hairline)] bg-ink-800/50 p-6 sm:p-10">
              <ReviewForm token={token} guestName={state.invite.guestName} property={state.property} />
            </div>
          </>
        ) : (
          <div className="col-span-full mx-auto max-w-xl py-10 text-center">
            <p className="t-overline">Review link</p>
            <h1 className="t-display-m mt-4">{state.reason === "used" ? "This review is already with us" : state.reason === "expired" ? "This link has expired" : "This link doesn’t work"}</h1>
            <p className="t-lede mt-5">
              {state.reason === "used"
                ? "Thank you — your review has been sent. It goes on the website once the team has read it."
                : "Links are personal and last 60 days. Message us and we’ll send a fresh one."}
            </p>
            <div className="mt-10 flex flex-wrap justify-center gap-3">
              {state.reason !== "used" && <ButtonLink href={whatsappLink("Hi StaySutra, I’d like to review my stay — could you send me a new link?")}>Message us on WhatsApp</ButtonLink>}
              <ButtonLink href="/stays" variant="outline">
                Explore stays
              </ButtonLink>
            </div>
            <p className="t-caption mt-8">
              Or write to <Link href={`mailto:${site.settings.email}`} className="underline underline-offset-4">{site.settings.email}</Link>
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
