import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { mediaUrl } from "@/lib/media";
import { Card, EmptyState, PageHeader } from "@/components/admin/ui";
import { StoryList } from "./StoryList";
import { NewStoryButton } from "./NewStoryButton";

export const metadata = { title: "Stories" };

export default async function StoriesPage() {
  await requireUser("story.edit");
  const stories = await db.story.findMany({
    where: { deletedAt: null },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }],
    include: { coverMedia: true, category: true },
  });
  const drafts = stories.filter((s) => s.status === "DRAFT").length;
  const now = new Date();
  const fmt = new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

  return (
    <>
      <PageHeader
        title="Stories"
        description={drafts ? `${drafts} ${drafts === 1 ? "draft is" : "drafts are"} waiting — read, edit in your own voice, then publish.` : "The journal on the website. Stories bring people in from Google."}
        actions={<NewStoryButton />}
      />
      {stories.length ? (
        <StoryList
          stories={stories.map((s) => ({
            id: s.id,
            title: s.title,
            excerpt: s.excerpt,
            cover: s.coverMedia ? mediaUrl(s.coverMedia.storageKey) : null,
            topic: s.category?.name ?? null,
            minutes: s.readMinutes,
            edited: fmt.format(s.updatedAt),
            state: s.status !== "PUBLISHED" ? "draft" : s.publishedAt && s.publishedAt > now ? "scheduled" : "live",
            date: s.publishedAt ? fmt.format(s.publishedAt) : null,
          }))}
        />
      ) : (
        <Card>
          <EmptyState icon="stories" title="No stories yet" body="Write about a ride, a road or a place. Stories bring people to the website from Google." action={<NewStoryButton />} />
        </Card>
      )}
    </>
  );
}
