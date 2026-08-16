/**
 * The stored payload lives in Vercel Blob at a fixed pathname, so history
 * survives between cron runs (a function's filesystem is read-only).
 *
 * Needs BLOB_READ_WRITE_TOKEN, which Vercel injects once a Blob store is
 * linked to the project. Locally: vercel env pull .env.local
 */

import { list, put } from '@vercel/blob';

const PATH = 'leaderboard/data.json';

/** Last stored payload, or null if nothing has been written yet. */
export async function readPayload() {
  const { blobs } = await list({ prefix: PATH, limit: 1 });
  const hit = blobs.find((b) => b.pathname === PATH);
  if (!hit) return null;

  const res = await fetch(hit.url, { cache: 'no-store' });
  if (!res.ok) throw new Error(`could not read stored payload (${res.status})`);
  return res.json();
}

export async function writePayload(payload) {
  await put(PATH, JSON.stringify(payload, null, 2), {
    access: 'public',
    contentType: 'application/json',
    addRandomSuffix: false,
    allowOverwrite: true,
    cacheControlMaxAge: 60,
  });
}
