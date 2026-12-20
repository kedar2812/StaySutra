import Link from "next/link";
import { Badge, type Tone } from "@/components/admin/ui";
import { AdminIcon, type AdminIconName } from "@/components/admin/icons";

export interface HubSection {
  title: string;
  items: { icon: AdminIconName; title: string; body: string; status?: string; tone?: Tone; href: string }[];
}

/** The way to everything that can be set, each with how it stands at a glance. */
export function Hub({ sections }: { sections: HubSection[] }) {
  return (
    <div className="gap-x-6 xl:columns-2">
      {sections.map((s) => (
        <section key={s.title} aria-label={s.title} className="mb-7 break-inside-avoid">
          <h2 className="mb-2.5 px-1 text-headline text-fg">{s.title}</h2>
          <ul className="overflow-hidden rounded-[20px] bg-panel shadow-tile">
            {s.items.map((item) => (
              <li key={item.title} className="border-t border-line first:border-t-0">
                <Link href={item.href} className="flex items-center gap-3.5 px-4 py-3.5 transition-colors hover:bg-fill active:bg-fill-2 sm:px-5">
                  <span className="grid size-9 shrink-0 place-items-center rounded-[11px] bg-fill text-fg-2">
                    <AdminIcon name={item.icon} size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-callout font-semibold text-fg">{item.title}</span>
                    <span className="mt-0.5 block text-subhead leading-snug text-fg-3">{item.body}</span>
                    {item.status && (
                      <Badge tone={item.tone ?? "neutral"} className="mt-2 sm:hidden">
                        {item.status}
                      </Badge>
                    )}
                  </span>
                  {item.status && (
                    <Badge tone={item.tone ?? "neutral"} className="hidden shrink-0 sm:inline-flex">
                      {item.status}
                    </Badge>
                  )}
                  <AdminIcon name="chevronRight" size={15} className="shrink-0 text-fg-4" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
