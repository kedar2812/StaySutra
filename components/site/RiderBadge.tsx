import { Icon } from "@/components/primitives/Icon";
import { cn } from "@/lib/utils";

/**
 * The mark of a rider-friendly stay — the half of the catalogue StaySutra is
 * built around, so it is the one badge on a card that is allowed to shine.
 *
 * A dark lens with a brushed-gold rim, a gold motorcycle and gold-foil
 * lettering. Every few seconds, and whenever the card is hovered, a sheen of
 * light crosses it — the way light crosses a fuel tank. All of it is CSS
 * (.rider-badge in globals.css); reduced motion keeps the badge and drops
 * the sheen.
 */
export function RiderBadge({ size = "md", className }: { size?: "sm" | "md" | "lg"; className?: string }) {
  return (
    <span className={cn("rider-badge", `rider-badge-${size}`, className)}>
      <Icon name="motorcycle" size={size === "lg" ? 18 : size === "sm" ? 13 : 15} className="rider-badge-icon" />
      <span className="rider-badge-text">Rider-friendly</span>
    </span>
  );
}
