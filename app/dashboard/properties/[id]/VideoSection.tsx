"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { Button, Card, CardHeader, Field, IconButton, Input, Meter, Skeleton } from "@/components/admin/ui";
import { AdminIcon } from "@/components/admin/icons";
import { DropZone } from "@/components/admin/media-picker";
import { ConfirmDialog } from "@/components/admin/sheet";
import { useToast } from "@/components/admin/toast";
import { mb, useUploads } from "@/components/admin/uploads";
import { safe } from "@/lib/connection";
import { clock, MAX_VIDEO_MINUTES, MAX_VIDEOS } from "@/lib/video";
import * as server from "../video-actions";

const listVideos = safe(server.listVideos);
const titleVideo = safe(server.titleVideo);
const orderVideos = safe(server.orderVideos);
const deleteVideo = safe(server.deleteVideo);

/**
 * A stay's videos. Unlike the rest of this screen these save as you go: a
 * video takes minutes to arrive and convert, too long to sit behind a button.
 */
export function VideoSection({ propertyId }: { propertyId: string }) {
  const toast = useToast();
  const { add, subscribe, tasks } = useUploads();
  const scope = `videos:${propertyId}`;
  const [videos, setVideos] = useState<server.VideoItem[] | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [removing, setRemoving] = useState<server.VideoItem | null>(null);

  const refresh = useCallback(async () => {
    const res = await listVideos(propertyId);
    if (res.ok) setVideos(res.data);
    setProblem(res.ok ? null : res.error);
  }, [propertyId]);

  useEffect(() => void refresh(), [refresh]);
  useEffect(() => subscribe(scope, () => void refresh()), [subscribe, scope, refresh]);

  const converting = videos?.some((v) => v.status === "PROCESSING") ?? false;
  useEffect(() => {
    if (!converting) return;
    const t = setInterval(refresh, 2500);
    return () => clearInterval(t);
  }, [converting, refresh]);

  const sending = tasks.filter((t) => t.scope === scope && t.status !== "done" && t.status !== "error").length;

  const move = async (from: number, to: number) => {
    const next = [...videos!];
    next.splice(to, 0, ...next.splice(from, 1));
    setVideos(next);
    const res = await orderVideos(propertyId, next.map((v) => v.id));
    if (!res.ok) {
      toast({ kind: "error", title: res.error });
      void refresh();
    }
  };

  return (
    <Card>
      <CardHeader title="Videos" description="A walk through the house sells it better than any photo. These save by themselves, and go on the website as soon as they are ready." />

      {problem && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-[14px] bg-neg/10 px-4 py-3 text-subhead text-neg-text">
          <span className="flex-1">{problem}</span>
          <Button size="sm" onClick={refresh}>
            Try again
          </Button>
        </div>
      )}
      {!videos && !problem && <Skeleton className="mb-4 h-24 rounded-[14px]" />}

      {videos && videos.length > 0 && (
        <ul className="mb-4">
          {videos.map((v, i) => (
            <li key={v.id} className="flex flex-wrap items-start gap-4 border-t border-line py-4 first:border-t-0 first:pt-0">
              <div className="relative h-24 w-40 shrink-0 overflow-hidden rounded-[12px] bg-fill-2">
                {v.status === "READY" ? (
                  <a href={v.src} target="_blank" rel="noreferrer" aria-label={`Play ${v.title || v.originalName}`} className="group block size-full">
                    <Image src={v.poster} alt="" fill sizes="160px" className="object-cover" />
                    <span className="absolute inset-0 grid place-items-center bg-black/25 transition-colors group-hover:bg-black/10">
                      <svg width="30" height="30" viewBox="0 0 24 24" fill="white" aria-hidden>
                        <path d="M8 5.5v13l11-6.5z" />
                      </svg>
                    </span>
                    <span className="absolute bottom-1.5 right-1.5 rounded-[6px] bg-black/65 px-1.5 py-0.5 text-footnote font-semibold tabular-nums text-white">{clock(v.seconds)}</span>
                  </a>
                ) : (
                  <span className="grid size-full place-items-center text-fg-3">
                    <AdminIcon name={v.status === "FAILED" ? "alert" : "camera"} size={24} />
                  </span>
                )}
              </div>

              <div className="min-w-0 flex-1 basis-52">
                {v.status === "READY" && <Title video={v} />}
                {v.status === "PROCESSING" && (
                  <div role="progressbar" aria-label={`Preparing ${v.originalName}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(v.progress * 100)}>
                    <p className="truncate text-callout font-medium text-fg">{v.originalName}</p>
                    <Meter value={v.progress || null} className="my-2.5" />
                    <p className="text-subhead tabular-nums text-fg-3">{v.progress ? `Preparing for the website, ${Math.round(v.progress * 100)}%` : "Waiting to be prepared"}. You can leave this page.</p>
                  </div>
                )}
                {v.status === "FAILED" && (
                  <>
                    <p className="truncate text-callout font-medium text-fg">{v.originalName}</p>
                    <p role="alert" className="mt-1 text-subhead text-neg-text">
                      {v.error}
                    </p>
                  </>
                )}
              </div>

              <div className="flex gap-1">
                {videos.length > 1 && (
                  <>
                    <IconButton icon="chevronDown" label="Move up" size={34} className="rotate-180" disabled={i === 0} onClick={() => move(i, i - 1)} />
                    <IconButton icon="chevronDown" label="Move down" size={34} disabled={i === videos.length - 1} onClick={() => move(i, i + 1)} />
                  </>
                )}
                <IconButton icon="trash" label={`Delete ${v.title || v.originalName}`} size={34} onClick={() => setRemoving(v)} />
              </div>
            </li>
          ))}
        </ul>
      )}

      {videos && videos.length + sending < MAX_VIDEOS && (
        <DropZone
          compact={videos.length > 0}
          label="Drop videos here, or choose them"
          hint={`MP4, MOV or WebM, up to 1 GB and ${MAX_VIDEO_MINUTES} minutes each. Straight from a phone works, and the location is removed.`}
          accept="video/mp4,video/quicktime,video/webm,.mp4,.mov,.m4v,.webm"
          onFiles={(files) => add(files, { scope, folder: null, propertyId })}
        />
      )}

      <ConfirmDialog
        open={Boolean(removing)}
        title="Delete this video?"
        body="It comes off the website straight away and cannot be brought back, except from a backup."
        confirmLabel="Delete video"
        onCancel={() => setRemoving(null)}
        onConfirm={async () => {
          const res = await deleteVideo(removing!.id);
          setRemoving(null);
          toast(res.ok ? { title: "Video deleted" } : { kind: "error", title: res.error });
          void refresh();
        }}
      />
    </Card>
  );
}

function Title({ video }: { video: server.VideoItem }) {
  const toast = useToast();
  const [title, setTitle] = useState(video.title);
  const [saved, setSaved] = useState(video.title);
  return (
    <Field label="What it shows" hint={`${mb(video.sizeBytes)}. Guests see this under the video.`} htmlFor={`video-${video.id}`}>
      <Input
        id={`video-${video.id}`}
        value={title}
        maxLength={100}
        placeholder="A walk from the gate to the pool"
        onChange={(e) => setTitle(e.target.value)}
        onBlur={async () => {
          if (title.trim() === saved) return;
          const res = await titleVideo(video.id, title);
          if (!res.ok) return toast({ kind: "error", title: res.error });
          setSaved(title.trim());
          toast({ title: "Saved" });
        }}
      />
    </Field>
  );
}
