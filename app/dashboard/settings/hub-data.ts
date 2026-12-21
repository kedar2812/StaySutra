import type { HubSection } from "./Hub";
import { plural } from "@/lib/utils";
import { can, type Capability, type SessionUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";

interface Now {
  devices: number;
  emailOn: boolean;
  /** The last alert could not be sent. */
  emailFailed: boolean;
  googleOn: boolean;
  archived: number;
  /** Already worded, e.g. "20 December 2026". */
  lastBackup: string | null;
  phone: string;
}

/** Everything that can be set, where it is set, and how it stands right now. */
export async function settingsHub(me: SessionUser, now: Now): Promise<HubSection[]> {
  const may = (c: Capability) => can(me.role, c);
  const [live, drafts, fresh, feeds, broken, waiting, photos, destinations, stories, studio, team, requests] = await Promise.all([
    db.property.count({ where: { status: "PUBLISHED", deletedAt: null } }),
    db.property.count({ where: { status: { not: "PUBLISHED" }, deletedAt: null } }),
    db.enquiry.count({ where: { status: "NEW", deletedAt: null } }),
    db.calendarFeed.count({ where: { isActive: true, importUrl: { not: null } } }),
    db.calendarFeed.count({ where: { isActive: true, lastStatus: "ERROR" } }),
    db.review.count({ where: { isPublished: false, rejectedAt: null } }),
    db.media.count(),
    db.destination.count({ where: { deletedAt: null } }),
    db.story.count({ where: { status: "PUBLISHED", deletedAt: null } }),
    db.studioPhoto.count({ where: { isPublished: true } }),
    db.user.count({ where: { isActive: true } }),
    db.ownerSubmission.count({ where: { status: "PENDING" } }),
  ]);

  const only = (c: Capability, items: HubSection["items"]) => (may(c) ? items : []);

  return [
    {
      title: "You",
      items: [
        { icon: "lock", title: "Account and password", body: "Your name, your password and the devices you’re signed in on.", status: plural(now.devices, "device"), href: "?tab=account" },
        { icon: "sun", title: "Appearance", body: "Light, dark, or the same as your device.", href: "?tab=account" },
      ],
    },
    {
      title: "Business",
      items: [
        ...only("content.edit", [
          { icon: "whatsapp", title: "Contact details", body: "The WhatsApp number, phone, email and Instagram shown on the website.", status: now.phone, href: "?tab=business" },
          { icon: "bolt", title: "Announcement bar", body: "A gold strip across the top of every page.", href: "?tab=business" },
          { icon: "note", title: "Cancellation policy", body: "Used by every stay that has no terms of its own.", href: "?tab=business" },
          {
            icon: "mail",
            title: "Enquiry emails",
            body: now.emailFailed ? "The last alert could not be sent. Nothing is lost: every message is under Enquiries." : now.emailOn ? "Each new enquiry is emailed to you." : "Not set up yet. New messages still arrive under Enquiries.",
            status: now.emailFailed ? "Not sending" : now.emailOn ? "On" : "Off",
            tone: now.emailFailed ? "err" : now.emailOn ? "ok" : "warn",
            href: "?tab=business",
          },
          { icon: "globe", title: "Google", body: "Analytics and Search Console, once you have the two codes from Google.", status: now.googleOn ? "Analytics on" : "Not connected", tone: now.googleOn ? "ok" : "neutral", href: "?tab=business" },
        ]),
        ...only("users.manage", [{ icon: "users", title: "Team", body: "Who can sign in, what they can change, and a record of every change.", status: plural(team, "person", "people"), href: "/dashboard/users" }]),
      ],
    },
    {
      title: "Stays and bookings",
      items: [
        { icon: "properties", title: "Properties", body: "Prices, photos, rooms, rules and location for each stay.", status: `${live} live${drafts ? `, ${plural(drafts, "draft")}` : ""}`, href: "/dashboard/properties" },
        {
          icon: "calendar",
          title: "Calendar links",
          body: "Airbnb, Booking.com and other calendars, so dates never clash.",
          status: broken ? `${broken} not syncing` : feeds ? `${feeds} connected` : "None connected",
          tone: broken ? "err" : feeds ? "ok" : "neutral",
          href: "/dashboard/calendar",
        },
        ...only("submission.manage", [{ icon: "door", title: "Owner requests", body: "Properties owners have asked you to list.", status: requests ? `${requests} new` : "None new", tone: requests ? "info" : "neutral", href: "/dashboard/submissions" }]),
        ...only("enquiry.manage", [
          { icon: "inbox", title: "Enquiries", body: "Every message guests send, and where each one stands.", status: fresh ? `${fresh} new` : "None new", tone: fresh ? "info" : "neutral", href: "/dashboard/enquiries" },
          { icon: "star", title: "Reviews", body: "Ask guests for reviews and choose which are shown.", status: waiting ? `${waiting} to check` : undefined, tone: "info", href: "/dashboard/reviews" },
        ]),
      ],
    },
    {
      title: "Website",
      items: [
        ...only("content.edit", [{ icon: "content", title: "Words and page photos", body: "The text on each page and the photograph in every slot.", href: "/dashboard/content" }]),
        ...only("taxonomy.edit", [{ icon: "map", title: "Destinations", body: "The places you cover and how each is described.", status: String(destinations), href: "/dashboard/destinations" }]),
        ...only("taxonomy.edit", [{ icon: "lists", title: "Lists", body: "Amenities, rider facilities, things to do and kinds of stay.", href: "/dashboard/lists" }]),
        { icon: "stories", title: "Stories", body: "Articles and road notes.", status: `${stories} published`, href: "/dashboard/stories" },
        ...only("content.edit", [{ icon: "camera", title: "Studio", body: "Your photography portfolio.", status: plural(studio, "photo"), href: "/dashboard/studio" }]),
        { icon: "media", title: "Media library", body: "Every photo you have uploaded, with its description.", status: plural(photos, "photo"), href: "/dashboard/media" },
      ],
    },
    {
      title: "Data",
      items: [
        ...only("backup.manage", [
          { icon: "download", title: "Export everything", body: "One zip with every record and every photo.", status: now.lastBackup ?? "Never exported", tone: now.lastBackup ? "neutral" : "warn", href: "?tab=backups" },
          { icon: "upload", title: "Import a backup", body: "Put a backup zip back. You choose what happens to anything already here.", href: "?tab=backups" },
        ]),
        { icon: "refresh", title: "Archive", body: "Everything you have removed, and the way to put it back.", status: now.archived ? plural(now.archived, "item") : "Empty", href: "?tab=archive" },
        ...only("analytics.view", [{ icon: "chart", title: "Analytics", body: "Who visits, where from, and what leads to an enquiry.", href: "/dashboard/analytics" }]),
      ],
    },
  ].filter((s) => s.items.length) as HubSection[];
}
