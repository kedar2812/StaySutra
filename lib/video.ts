/** Limits for property videos, shared by the browser and the server. */
export const MAX_VIDEO_BYTES = 1024 ** 3;
export const MAX_VIDEO_MINUTES = 10;
export const MAX_VIDEOS = 8;

export const isVideo = (f: { type: string; name: string }) => /^video\/(mp4|quicktime|webm|x-m4v)$/.test(f.type) || /\.(mp4|mov|m4v|webm)$/i.test(f.name);

/** 95 → "1:35" */
export const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
