/** Shapes shared by the seed content, the data layer and (in Phase 2) Prisma. */

export type PropertyStatus = "DRAFT" | "PUBLISHED" | "UNPUBLISHED" | "ARCHIVED";
export type AvailabilityStatus = "AVAILABLE" | "ON_REQUEST" | "SOLD_OUT";

export interface Category {
  slug: string;
  name: string;
  plural: string;
  description: string;
  iconKey: string;
  sortOrder: number;
}

export interface Destination {
  seo?: SeoOverride;
  slug: string;
  name: string;
  state: string;
  shortIntro: string;
  description: string;
  rideNote: string;
  bestSeason: string;
  /** Road character — the thing a rider actually wants to know. */
  roadNote: string;
  latitude?: number | null;
  longitude?: number | null;
  isFeatured: boolean;
  sortOrder: number;
  /** Copy is developer-drafted until the client supplies theirs. §16 */
  placeholder: boolean;
  /** Scene hint for the branded plate until real photography lands. */
  scene?: string;
  /** Tile and hero photography, resolved from the media library. */
  tile?: MediaRef | null;
  hero?: MediaRef | null;
  mood?: string;
}

export interface StoryCategory {
  slug: string;
  name: string;
  description?: string;
}

export interface ManagedItem {
  slug: string;
  name: string;
  iconKey: string;
  group?: string;
  description?: string;
  sortOrder: number;
}

export interface PropertySeed {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  status: PropertyStatus;
  featured: boolean;
  featureOrder: number | null;
  categorySlug: string;
  destinationSlug: string;
  locality: string;
  city: string;
  state: string;
  maxGuests: number;
  bedrooms: number;
  bathrooms: number;
  beds: number;
  checkInTime: string;
  checkOutTime: string;
  minNights: number;
  /** Every night, or Monday to Thursday once the two below are set. */
  startingPrice: number | null;
  sundayPrice?: number | null;
  /** Friday and Saturday nights. */
  weekendPrice?: number | null;
  /** For each guest beyond priceGroupSize. */
  extraGuestFee?: number | null;
  securityDeposit?: number | null;
  /** "From" unless the price is for something narrower, e.g. "Weekends". */
  priceLabel?: string | null;
  /** Group size the price covers — shown as an honest per-head figure. */
  priceGroupSize?: number | null;
  priceNote: string | null;
  availability: AvailabilityStatus;
  isRiderFriendly: boolean;
  riderNote: string | null;
  /**
   * Why StaySutra picked it — one or two sentences in the curator's voice.
   * This is the whole difference between a curated network and a listing wall,
   * so it renders on the card and again, at size, on the property page.
   */
  curatorNote: string | null;
  houseRules: string[];
  /** Null falls back to the site-wide policy in site.json. */
  cancellationPolicy: string | null;
  amenitySlugs: string[];
  facilitySlugs: string[];
  experienceSlugs: string[];
  nearbyRoutes: { title: string; distanceKm: number | null; note: string }[];
  nearbyPlaces: { title: string; distanceKm: number | null; type: string }[];
  /** Room-by-room beds, shown under the quick facts when present. */
  sleeping?: { room: string; beds: string }[];
  /** Gallery, in order, as storage keys from content/media.json. First is the cover. */
  gallery?: string[];
  latitude?: number | null;
  longitude?: number | null;
  imageCount: number;
  /**
   * True until the client's own copy and photography replace this record.
   * The seed script refuses to write these to production without an explicit
   * flag, and CONTENT-GAPS.md tracks every one.
   */
  placeholder: boolean;
}

export interface Story {
  seo?: SeoOverride;
  slug: string;
  status?: "DRAFT" | "PUBLISHED";
  /** Rendered body. Seed stories read their markdown from content/stories. */
  bodyHtml?: string;
  cover?: MediaRef | null;
  title: string;
  excerpt: string;
  categorySlug: string;
  destinationSlugs: string[];
  authorName: string;
  readMinutes: number;
  publishedAt: string;
  placeholder: boolean;
}

/** A property joined to its taxonomy — what every view actually consumes. */
export interface PropertyView
  extends Omit<PropertySeed, "categorySlug" | "destinationSlug" | "gallery" | "sleeping"> {
  /** Database id, or the slug when running from the JSON seed. */
  id: string;
  sleeping: { room: string; beds: string }[];
  seo?: SeoOverride;
  /** The gallery in order; the first image is the cover. Empty → generated plates. */
  images: MediaRef[];
  /** Shown when the link is shared, in place of the cover. */
  share?: MediaRef | null;
  category: Category;
  destination: Destination;
  amenities: ManagedItem[];
  facilities: ManagedItem[];
  experiences: ManagedItem[];
  /**
   * Ratings render only when a real value exists. There is deliberately no
   * seeded value anywhere in this repository. DPR §4.6
   */
  ratingValue: number | null;
  ratingCount: number | null;
}

/** What an editor wrote for search results, and when the record last changed. */
export interface SeoOverride {
  title: string | null;
  description: string | null;
  updatedAt: string;
}

export interface StayVideo {
  title: string | null;
  src: string;
  poster: string;
  width: number;
  height: number;
  seconds: number;
  /** ISO date it was added. */
  added: string;
}

/** A resolved image: a real Media row, or a demo photograph standing in for one. */
export interface MediaRef {
  src: string;
  alt: string;
  width?: number;
  height?: number;
}

/** One entry of content/media.json — the seed half of the media library. */
export interface MediaSeed {
  storageKey: string;
  originalName: string;
  mimeType: string;
  width: number;
  height: number;
  sizeBytes: number;
  alt: string;
  folder: string;
}

/** A run of unavailable nights: [start, end) as ISO dates, end exclusive. */
export interface BlockedRange {
  start: string;
  end: string;
}
