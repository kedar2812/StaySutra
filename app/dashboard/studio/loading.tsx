import { GridSkeleton } from "@/components/admin/skeletons";

export default function Loading() {
  return <GridSkeleton label="Loading the Studio" tiles={8} aspect="aspect-square" filters={false} />;
}
