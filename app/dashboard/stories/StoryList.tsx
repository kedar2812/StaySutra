"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { Badge, Button, Card, EmptyState, FadeImage, Input, Segmented, Select } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";

export interface StoryRow {
  id: string;
  title: string;
  excerpt: string;
  cover: string | null;
  topic: string | null;
  minutes: number;
  edited: string;
  state: "draft" | "scheduled" | "live";
  /** The day it went, or goes, live. */
  date: string | null;
}

type Filter = "all" | "live" | "draft";
const inFilter = (s: StoryRow, f: Filter) => f === "all" || (f === "draft" ? s.state === "draft" : s.state !== "draft");

export function StoryList({ stories }: { stories: StoryRow[] }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [topic, setTopic] = useState("");
  const [q, setQ] = useState("");
  const topics = useMemo(() => [...new Set(stories.map((s) => s.topic).filter((t): t is string => Boolean(t)))].sort(), [stories]);
  const n = q.trim().toLowerCase();
  const shown = stories.filter((s) => inFilter(s, filter) && (!topic || s.topic === topic) && (!n || `${s.title} ${s.excerpt}`.toLowerCase().includes(n)));
  const count = (f: Filter) => stories.filter((s) => inFilter(s, f)).length;

  return (
    <>
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center md:justify-between">
        <Segmented
          id="story-filter"
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: "All", count: count("all") },
            { value: "live", label: "Live", count: count("live") },
            { value: "draft", label: "Drafts", count: count("draft") },
          ]}
        />
        <div className="flex gap-2">
          {topics.length > 1 && (
            <div className="w-40 shrink-0">
              <Select value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic">
                <option value="">Every topic</option>
                {topics.map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </Select>
            </div>
          )}
          <div className="min-w-0 flex-1 md:w-56">
            <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search stories" leading={<AdminIcon name="search" size={15} />} aria-label="Search stories" />
          </div>
        </div>
      </div>
      {shown.length ? (
        <Card padded={false} className="overflow-hidden">
          <ul className="p-1.5">
            {shown.map((s) => (
              <li key={s.id}>
                <Link href={`/dashboard/stories/${s.id}`} className="group flex items-center gap-4 rounded-[16px] p-2.5 transition-colors hover:bg-fill sm:p-3">
                  <div className="relative aspect-[4/3] w-20 shrink-0 overflow-hidden rounded-[12px] bg-fill-2 sm:w-28">
                    {s.cover ? (
                      <FadeImage src={s.cover} alt="" fill sizes="112px" className="object-cover transition-transform duration-500 group-hover:scale-[1.05]" />
                    ) : (
                      <span className="grid size-full place-items-center text-fg-4">
                        <AdminIcon name="stories" size={22} />
                      </span>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-callout font-semibold text-fg">{s.title}</p>
                    <p className="mt-0.5 line-clamp-1 text-subhead text-fg-3">{s.excerpt || "No excerpt yet"}</p>
                    <p className="mt-1.5 text-footnote text-fg-3">
                      {s.topic ?? "No topic"}, {s.minutes} min read. Edited {s.edited}
                    </p>
                  </div>
                  <Badge tone={s.state === "live" ? "ok" : s.state === "scheduled" ? "info" : "neutral"} dot>
                    {s.state === "live" ? "Live" : s.state === "scheduled" ? `Live on ${s.date}` : "Draft"}
                  </Badge>
                  <AdminIcon name="chevronRight" size={16} className="hidden shrink-0 text-fg-4 sm:block" />
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      ) : (
        <Card>
          <EmptyState
            icon="search"
            title="Nothing matches"
            body="Try another word, or clear the filters."
            action={
              <Button
                variant="secondary"
                onClick={() => {
                  setQ("");
                  setTopic("");
                  setFilter("all");
                }}
              >
                Show all
              </Button>
            }
          />
        </Card>
      )}
    </>
  );
}
