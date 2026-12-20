"use server";

import { z } from "zod";
import { authorize, logActivity } from "@/lib/server/auth";
import { db } from "@/lib/server/db";
import { run } from "@/lib/server/action";
import { acceptVideo, beginVideo, dropPart, removeVideo, videoProgress, work } from "@/lib/server/video";
import { mediaUrl } from "@/lib/media";

export interface VideoItem {
  id: string;
  title: string;
  originalName: string;
  status: "PROCESSING" | "READY" | "FAILED";
  error: string | null;
  /** 0 to 1 while it is being converted. */
  progress: number;
  src: string;
  poster: string;
  seconds: number;
  sizeBytes: number;
}

export async function listVideos(propertyId: string) {
  return run(async (): Promise<VideoItem[]> => {
    await authorize("property.edit");
    const rows = await db.propertyVideo.findMany({ where: { propertyId }, orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }] });
    // Nudges the queue, in case something stopped it.
    if (rows.some((v) => v.status === "PROCESSING")) void work();
    return rows.map((v) => ({
      id: v.id,
      title: v.title ?? "",
      originalName: v.originalName,
      status: v.status,
      error: v.error,
      progress: videoProgress(v.id),
      src: mediaUrl(v.storageKey),
      poster: mediaUrl(v.posterKey),
      seconds: v.seconds,
      sizeBytes: v.sizeBytes,
    }));
  });
}

export async function startVideo(propertyId: string, bytes: number) {
  return run(async () => {
    await authorize("property.edit");
    await db.property.findUniqueOrThrow({ where: { id: propertyId }, select: { id: true } });
    return { id: await beginVideo(propertyId, bytes) };
  });
}

export async function finishVideo(input: { id: string; propertyId: string; name: string; bytes: number }) {
  return run(async () => {
    const me = await authorize("property.edit");
    const v = z.object({ id: z.string(), propertyId: z.string(), name: z.string().max(300), bytes: z.number().int().positive() }).parse(input);
    const p = await db.property.findUniqueOrThrow({ where: { id: v.propertyId }, select: { name: true } });
    await acceptVideo(v);
    await logActivity(me, "property.video", "Property", v.propertyId, `${me.name} added a video to ${p.name}`);
  });
}

export async function cancelVideo(id: string) {
  return run(async () => {
    await authorize("property.edit");
    await dropPart(id);
  });
}

export async function titleVideo(id: string, title: string) {
  return run(async () => {
    await authorize("property.edit");
    const t = z.string().trim().max(100, "Keep it under 100 characters").parse(title);
    await db.propertyVideo.update({ where: { id }, data: { title: t || null } });
  });
}

export async function orderVideos(propertyId: string, ids: string[]) {
  return run(async () => {
    await authorize("property.edit");
    await db.$transaction(ids.map((id, sortOrder) => db.propertyVideo.updateMany({ where: { id, propertyId }, data: { sortOrder } })));
  });
}

export async function deleteVideo(id: string) {
  return run(async () => {
    const me = await authorize("property.edit");
    const v = await removeVideo(id);
    await logActivity(me, "property.video.delete", "Property", v.propertyId, `${me.name} deleted the video ${v.title ?? v.originalName}`);
  });
}
