import { SectionHead } from "@/components/primitives/Rule";
import { TextLink } from "@/components/primitives/Button";
import { Reveal } from "@/components/motion/Reveal";
import { SnapRail } from "@/components/site/SnapRail";
import { ReviewCard, StarRow } from "@/components/site/GuestReviews";
import { homeReviews } from "@/lib/server/reviews";

/**
 * "From our guests" — the reviews the team chose to feature, straight after
 * the stays they are about. Proof belongs next to the thing it proves.
 * Hidden entirely until there is a published review; never invented.
 */
export async function GuestStories() {
  const reviews = await homeReviews();
  if (!reviews.length) return null;
  const avg = reviews.reduce((n, r) => n + r.rating, 0) / reviews.length;

  return (
    <section aria-labelledby="guests-title" className="pb-24 lg:pb-32">
      <div className="shell">
        <Reveal>
          <SectionHead
            overline="From our guests"
            title={<span id="guests-title">In their own words.</span>}
            action={
              <div className="flex items-center gap-6">
                <span className="flex items-center gap-2.5">
                  <StarRow n={avg} size={16} />
                  <span className="t-num text-lg text-text-hi">{avg.toFixed(1)}</span>
                </span>
                <TextLink href="/stays">Find your stay</TextLink>
              </div>
            }
          />
        </Reveal>
      </div>
      <Reveal className="mt-12">
        <div className="shell hidden gap-5 lg:grid lg:grid-cols-3">
          {reviews.slice(0, 3).map((r) => (
            <ReviewCard key={r.id} r={r} showStay clamp />
          ))}
        </div>
        <SnapRail label="Guest reviews" className="pb-2 lg:hidden" itemClassName="w-[82vw] max-w-[22rem] md:w-[44vw]">
          {reviews.slice(0, 6).map((r) => (
            <ReviewCard key={r.id} r={r} showStay clamp />
          ))}
        </SnapRail>
      </Reveal>
    </section>
  );
}
