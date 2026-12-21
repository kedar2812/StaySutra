import { requireUser } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { ListBoard, type Lists } from "./ListBoard";

export const metadata = { title: "Lists" };

export default async function ListsPage() {
  await requireUser("taxonomy.edit");
  const order = { orderBy: { sortOrder: "asc" as const }, include: { _count: { select: { properties: true } } } };
  const [amenities, facilities, experiences, types, topics] = await Promise.all([
    db.amenity.findMany(order),
    db.facility.findMany(order),
    db.experience.findMany(order),
    db.category.findMany(order),
    db.storyCategory.findMany({ orderBy: { sortOrder: "asc" }, include: { _count: { select: { stories: true } } } }),
  ]);
  const row = (r: { id: string; name: string; iconKey?: string; isActive?: boolean; group?: string; plural?: string; description?: string | null }, uses: number) => ({
    id: r.id,
    name: r.name,
    iconKey: r.iconKey ?? "",
    isActive: r.isActive ?? true,
    group: r.group ?? "",
    plural: r.plural ?? "",
    description: r.description ?? "",
    uses,
  });
  const lists: Lists = {
    amenities: amenities.map((r) => row(r, r._count.properties)),
    facilities: facilities.map((r) => row(r, r._count.properties)),
    experiences: experiences.map((r) => row(r, r._count.properties)),
    types: types.map((r) => row(r, r._count.properties)),
    topics: topics.map((r) => row(r, r._count.stories)),
  };
  return <ListBoard lists={lists} />;
}
