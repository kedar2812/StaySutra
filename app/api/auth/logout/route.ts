import { destroySession } from "@/lib/server/auth";

export async function POST() {
  await destroySession();
  // Relative on purpose: behind the proxy, request.url is the container's own address.
  return new Response(null, { status: 303, headers: { location: "/login" } });
}
