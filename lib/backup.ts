/** Shared by the browser and the server. Pieces stay under the 10 MB Caddy and Next.js allow. */
export const CHUNK_BYTES = 8 * 1024 * 1024;
export const MAX_BACKUP_BYTES = 10 * 1024 ** 3;
