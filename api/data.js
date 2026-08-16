/**
 * GET /api/data — what index.html loads as a <script>.
 *
 * Serves the stored payload as `window.LEADERBOARD_DATA = {...}` (JavaScript,
 * not JSON) so the page's render code stays exactly as it was when data.js
 * was a static file.
 */

import { HANDLES, TEAMS, WINDOW_DAYS } from '../lib/config.js';
import { readPayload } from '../lib/store.js';

const TEAM_OF = new Map(
  HANDLES.map((h) => [h.handle.replace(/^@/, '').toLowerCase(), h.team ?? null])
);

/**
 * Trim the payload for the browser and resolve everything config already knows.
 *
 * Team names, logos and who belongs to which team come from `lib/config.js` at
 * serve time, not from the stored snapshot — they're configuration, so editing
 * them should show up on the next deploy instead of waiting for a refresh to
 * write them into Blob. Only what X has to tell us (impressions, posts,
 * streaks, history) comes from the snapshot.
 *
 * The per-post cache is bookkeeping for the next refresh — the page never reads
 * it, so it doesn't belong in the browser's download.
 */
function forThePage(payload) {
  return {
    ...payload,
    teams: TEAMS,
    entries: (payload.entries ?? []).map(({ cache, coveredUntil, read, ...entry }) => ({
      ...entry,
      team: TEAM_OF.get(entry.handle?.toLowerCase()) ?? entry.team ?? null,
    })),
  };
}

export default async function handler(req, res) {
  let payload;

  try {
    payload = (await readPayload()) ?? {
      updated: null,
      windowDays: WINDOW_DAYS,
      notes: ['No snapshot stored yet — waiting on the first refresh.'],
      entries: [],
    };
  } catch (err) {
    // Serve a readable page with the reason rather than a broken script tag.
    payload = {
      updated: null,
      windowDays: WINDOW_DAYS,
      notes: [`Could not read stored data: ${err.message}`],
      entries: [],
    };
  }

  res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
  res.setHeader(
    'Cache-Control',
    'public, s-maxage=300, stale-while-revalidate=3600'
  );
  res.send(
    `window.LEADERBOARD_DATA = ${JSON.stringify(forThePage(payload))};\n`
  );
}
