#!/usr/bin/env node
/**
 * Manual refresh — same work the daily cron does (api/refresh.js), run from
 * your machine. Pulls X, appends today's snapshot to the payload in Vercel
 * Blob. The live page picks it up within ~5 minutes (CDN cache).
 *
 *   vercel env pull .env.local     # once, for BLOB_READ_WRITE_TOKEN
 *   node fetch-x.mjs
 *   node fetch-x.mjs --days 90
 *   node fetch-x.mjs --only BenjaminBekken   # just this handle; others kept
 *   node fetch-x.mjs --days 90 --max-posts 2000   # raise the spend ceiling
 *
 * Re-running on the same day overwrites that day's snapshot rather than
 * duplicating it, so deltas and sparklines build up one reading per day.
 */

import { readFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

import { HANDLES, MAX_POSTS_PER_RUN, TEAMS, WINDOW_DAYS } from './lib/config.js';
import { buildPayload } from './lib/x.js';

const HERE = dirname(fileURLToPath(import.meta.url));

/** Minimal .env.local reader — avoids a dependency just for this. */
async function loadEnvLocal() {
  let text;
  try {
    text = await readFile(join(HERE, '.env.local'), 'utf8');
  } catch {
    return;
  }
  for (const line of text.split(/\r?\n/)) {
    const m = /^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    const value = m[2].trim().replace(/^["']|["']$/g, '');
    if (!(m[1] in process.env)) process.env[m[1]] = value;
  }
}

function arg(flag, fallback) {
  const i = process.argv.indexOf(flag);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

await loadEnvLocal();

const token = process.env.X_BEARER_TOKEN;
if (!token) {
  console.error(
    'X_BEARER_TOKEN is not set.\n' +
      '  Pull it from Vercel:  vercel env pull .env.local\n' +
      '  Or for one run:       $env:X_BEARER_TOKEN = "..."; node fetch-x.mjs'
  );
  process.exit(1);
}
if (!process.env.BLOB_READ_WRITE_TOKEN) {
  console.error(
    'BLOB_READ_WRITE_TOKEN is not set — nowhere to store the snapshot.\n' +
      '  vercel env pull .env.local'
  );
  process.exit(1);
}

// Imported after the env is in place: @vercel/blob reads the token on use.
const { readPayload, writePayload } = await import('./lib/store.js');

const windowDays = Number(arg('--days', WINDOW_DAYS));

// --only narrows the run; anyone left out keeps their stored reading.
const onlyArg = arg('--only', null);
const only = onlyArg
  ? onlyArg.split(',').map((h) => h.trim().replace(/^@/, '')).filter(Boolean)
  : null;
if (only) {
  const known = new Set(HANDLES.map((h) => h.handle.replace(/^@/, '').toLowerCase()));
  const unknown = only.filter((h) => !known.has(h.toLowerCase()));
  if (unknown.length) {
    console.error(`Not in lib/config.js: ${unknown.join(', ')}`);
    process.exit(1);
  }
  console.log(`Refreshing only: ${only.join(', ')}\n`);
}

// The spend guard. `--days 90` widens the window, which invalidates the cache
// and forces a full re-read of every handle — the most expensive run there is —
// so --max-posts exists to raise the ceiling for that deliberately, rather than
// discovering the cost afterwards on the X bill.
const maxPosts = Number(arg('--max-posts', MAX_POSTS_PER_RUN));

const previous = await readPayload();
const payload = await buildPayload(
  HANDLES,
  windowDays,
  token,
  previous,
  only,
  maxPosts
);

for (const e of payload.entries) {
  const team = e.team ? TEAMS[e.team]?.name ?? e.team : 'no team';
  console.log(
    `  @${e.handle}  ${e.impressions.toLocaleString()} impressions over ` +
      `${e.posts} posts  ${e.streak ?? 0}-day streak  ` +
      `(${team}, ${e.history.length} snapshot(s))`
  );
}

await writePayload(payload);
console.log(
  `\nStored — ${payload.entries.length} handle(s), ${windowDays}-day window.`
);

if (payload.notes.length) {
  console.error('\nProblems:');
  for (const p of payload.notes) console.error(`  - ${p}`);
  process.exitCode = 1;
}
