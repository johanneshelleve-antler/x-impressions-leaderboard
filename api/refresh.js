/**
 * GET /api/refresh — pulls X and appends today's snapshot to the stored
 * payload. Invoked by the cron entry in vercel.json; also callable by hand:
 *
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<host>/api/refresh
 *
 * `?only=handle,handle` narrows the run to those handles — how a handle added
 * between cron runs gets seeded without paying to re-read the rest of the
 * board. Everyone left out keeps their stored reading untouched.
 *
 * Requires CRON_SECRET and X_BEARER_TOKEN in the project's env vars.
 */

import { timingSafeEqual } from 'node:crypto';

import { HANDLES, MAX_POSTS_PER_RUN, WINDOW_DAYS } from '../lib/config.js';
import { buildPayload } from '../lib/x.js';
import { readPayload, writePayload } from '../lib/store.js';

/** Constant-time compare, so a wrong guess takes the same time as a near miss
 *  and the endpoint doesn't leak the secret one character at a time. */
function secretMatches(given, expected) {
  const a = Buffer.from(String(given ?? ''));
  const b = Buffer.from(`Bearer ${expected}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

export default async function handler(req, res) {
  const secret = process.env.CRON_SECRET;
  if (!secret) {
    return res
      .status(500)
      .json({ error: 'CRON_SECRET is not set on this deployment' });
  }
  if (!secretMatches(req.headers.authorization, secret)) {
    return res.status(401).json({ error: 'unauthorized' });
  }

  const token = process.env.X_BEARER_TOKEN;
  if (!token) {
    return res
      .status(500)
      .json({ error: 'X_BEARER_TOKEN is not set on this deployment' });
  }

  // `only` may narrow the run, never widen it: every name has to be a handle
  // that's already in config.
  let only = null;
  const raw = req.query?.only;
  if (raw) {
    only = String(raw)
      .split(',')
      .map((h) => h.trim().replace(/^@/, ''))
      .filter(Boolean);
    const known = new Set(
      HANDLES.map((h) => h.handle.replace(/^@/, '').toLowerCase())
    );
    const unknown = only.filter((h) => !known.has(h.toLowerCase()));
    if (unknown.length) {
      return res.status(400).json({
        error: `not in lib/config.js: ${unknown.join(', ')}`,
        known: [...known],
      });
    }
  }

  try {
    const previous = await readPayload();
    const payload = await buildPayload(
      HANDLES,
      WINDOW_DAYS,
      token,
      previous,
      only,
      MAX_POSTS_PER_RUN
    );
    await writePayload(payload);

    // A handle that failed kept its last good reading; say so in the response
    // rather than reporting a clean success.
    return res.status(payload.notes.length ? 207 : 200).json({
      updated: payload.updated,
      windowDays: payload.windowDays,
      refreshed: only ?? 'all handles',
      postsRead: payload.entries.reduce((n, e) => n + (e.read ?? 0), 0),
      entries: payload.entries.map((e) => ({
        handle: e.handle,
        team: e.team ?? null,
        impressions: e.impressions,
        posts: e.posts,
        streak: e.streak ?? 0,
        read: e.read ?? 0,
        snapshots: e.history.length,
      })),
      notes: payload.notes,
    });
  } catch (err) {
    return res.status(500).json({ error: err.message });
  }
}
