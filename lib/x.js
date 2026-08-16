/**
 * X API v2 access.
 *
 * Impressions are a rolling N-day sum, but re-reading every post in that
 * window on every run is what costs money — a three-week-old post gets billed
 * 20 more times before it ages out. So each entry keeps a per-post cache and
 * a `coveredUntil` mark, and a run only reads posts X might still be changing:
 *
 *   - the last RECHECK_DAYS days (impressions barely move after ~48h), and
 *   - anything since `coveredUntil`, if a run was missed — the gap self-heals.
 *
 * Everything older is summed from the cache. Posts that fall out of the
 * window are dropped.
 */

const API = 'https://api.x.com/2';

/** How far back each run re-reads posts whose counts may still be moving.
 *  Three days is also exactly the Friday→Monday gap left by the weekday-only
 *  cron, so a weekend never needs the `coveredUntil` catch-up below. */
const RECHECK_DAYS = 3;

const DAY = 86400_000;

/** UTC calendar day of a timestamp — the unit streaks are counted in. */
const dayOf = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * Posting streaks, counted in UTC days from the posts already in hand — no
 * extra API reads. Only original posts count (the fetch excludes replies and
 * retweets), and nothing older than the window is visible, so both numbers
 * are capped at `windowDays`.
 *
 * A day the handle hasn't posted on *yet* shouldn't read as a broken streak,
 * so the count starts at today if there's a post today and yesterday if not.
 */
function streaks(posts, now) {
  const days = new Set(posts.map((p) => p.created_at.slice(0, 10)));
  if (!days.size) return { streak: 0, bestStreak: 0 };

  let cursor = days.has(dayOf(now)) ? now : now - DAY;
  let streak = 0;
  while (days.has(dayOf(cursor))) {
    streak += 1;
    cursor -= DAY;
  }

  // Longest run anywhere in the window, so a broken streak still shows a peak.
  const sorted = [...days].sort();
  let best = 1;
  let run = 1;
  for (let i = 1; i < sorted.length; i += 1) {
    run = sorted[i] === dayOf(Date.parse(sorted[i - 1]) + DAY) ? run + 1 : 1;
    if (run > best) best = run;
  }

  return { streak, bestStreak: Math.max(best, streak) };
}

async function api(path, token) {
  const res = await fetch(`${API}${path}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const body = await res.text();

  if (res.status === 429) {
    const reset = res.headers.get('x-rate-limit-reset');
    const wait = reset ? Math.max(0, reset * 1000 - Date.now()) : 0;
    throw new Error(
      `rate limited by X${wait ? ` — resets in ~${Math.ceil(wait / 60000)} min` : ''}`
    );
  }
  if (res.status === 401) {
    throw new Error('X rejected the token (401). Check X_BEARER_TOKEN.');
  }
  if (res.status === 403) {
    throw new Error(
      '403 from X — this endpoint needs a paid access tier (Basic or above).'
    );
  }
  if (!res.ok) throw new Error(`X API ${res.status}: ${body.slice(0, 300)}`);

  return JSON.parse(body);
}

/**
 * How far back this run needs to read. Without a cache that's the whole
 * window; with one it's the recheck window, stretched back to cover a gap
 * left by a missed or failed run.
 */
function startTime(previous, now, windowDays, forceFull) {
  const cutoff = now - windowDays * DAY;
  if (forceFull) return cutoff;
  if (!previous?.coveredUntil || !previous.cache?.length) return cutoff;

  const covered = Date.parse(previous.coveredUntil);
  if (Number.isNaN(covered)) return cutoff;

  return Math.max(cutoff, Math.min(now - RECHECK_DAYS * DAY, covered));
}

/** Fresh reading for one handle, reusing cached counts for settled posts.
 *
 * `budget` is the run's shared spend guard — see MAX_POSTS_PER_RUN in config.
 * Running it dry throws rather than returning a partial reading: a half-read
 * handle would record a `coveredUntil` it hasn't actually covered, and the
 * next run would trust it and skip the posts in the gap. Throwing puts the
 * handle down the same path as any other failure — last good reading kept,
 * cache intact, note surfaced. */
export async function fetchHandle(
  { handle, name, team },
  windowDays,
  token,
  previous,
  forceFull,
  budget
) {
  const clean = handle.replace(/^@/, '');

  const user = await api(
    `/users/by/username/${encodeURIComponent(clean)}` +
      `?user.fields=public_metrics,name,profile_image_url`,
    token
  );
  if (user.errors?.length && !user.data) {
    throw new Error(user.errors[0].detail || `unknown handle @${clean}`);
  }

  const id = user.data.id;
  const now = Date.now();
  const cutoff = now - windowDays * DAY;
  const since = startTime(previous, now, windowDays, forceFull);

  // Cached posts, keyed by post id — fresh readings overwrite them.
  const cache = new Map(
    (previous?.cache ?? []).map((p) => [p.id, p])
  );

  let pageToken;
  let read = 0; // posts pulled from X this run — what actually gets billed
  do {
    const qs = new URLSearchParams({
      max_results: '100',
      exclude: 'retweets,replies',
      start_time: new Date(since).toISOString(),
      'tweet.fields': 'public_metrics,created_at',
    });
    if (pageToken) qs.set('pagination_token', pageToken);

    const page = await api(`/users/${id}/tweets?${qs}`, token);
    for (const t of page.data ?? []) {
      read += 1;
      if (budget) {
        budget.remaining -= 1;
        if (budget.remaining < 0) {
          throw new Error(
            `run hit the ${budget.limit}-post read ceiling (MAX_POSTS_PER_RUN)`
          );
        }
      }
      cache.set(t.id, {
        id: t.id,
        created_at: t.created_at,
        impressions: t.public_metrics?.impression_count ?? 0,
      });
    }
    pageToken = page.meta?.next_token;
  } while (pageToken);

  const kept = [...cache.values()].filter(
    (p) => Date.parse(p.created_at) >= cutoff
  );

  const { streak, bestStreak } = streaks(kept, now);

  return {
    handle: clean,
    name: name || user.data.name || clean,
    team: team ?? null,
    platform: 'x',
    url: `https://x.com/${clean}`,
    avatar: user.data.profile_image_url ?? null,
    followers: user.data.public_metrics?.followers_count ?? null,
    impressions: kept.reduce((sum, p) => sum + p.impressions, 0),
    posts: kept.length,
    streak,
    bestStreak,
    cache: kept,
    coveredUntil: new Date(now).toISOString(),
    read,
  };
}

/** Merge a fresh reading into an entry's existing history, keyed by day. */
function withHistory(entry, previous, today) {
  const history = (previous?.history ?? []).filter((s) => s.date !== today);
  history.push({
    date: today,
    impressions: entry.impressions,
    posts: entry.posts,
  });
  history.sort((a, b) => a.date.localeCompare(b.date));
  return { ...entry, history };
}

/**
 * Fetch every handle and fold the readings into `previous` (the last stored
 * payload, or null). A handle that fails keeps its last good reading — cache
 * included, so the next run fills the gap — and the reason lands in `notes`,
 * which the page surfaces.
 *
 * Team display names and logos aren't stored here — `api/data.js` resolves
 * those from config when it serves the page, so they don't need a refresh to
 * take effect. Each entry still records the team it was fetched under.
 *
 * `only` narrows the run to the named handles, which is how a handle added
 * mid-week gets seeded without paying to re-read everyone else. Handles left
 * out keep their stored reading exactly as it was.
 */
export async function buildPayload(
  handles,
  windowDays,
  token,
  previous,
  only = null,
  maxPosts = Infinity
) {
  const wanted =
    only && new Set(only.map((h) => h.replace(/^@/, '').toLowerCase()));
  const existing = new Map((previous?.entries ?? []).map((e) => [e.handle, e]));
  const today = new Date().toISOString().slice(0, 10);
  const entries = [];
  const problems = [];

  // A longer window than last time reaches back past anything cached, so the
  // cache can't be trusted to hold every post in scope — read it all again.
  const widened = previous != null && windowDays > (previous.windowDays ?? 0);

  // Shared across every handle in the run, so one greedy account can't eat a
  // whole budget's worth of reads and leave the rest of the board unfetched
  // without anyone noticing — the note below says exactly what got skipped.
  const budget = { remaining: maxPosts, limit: maxPosts };

  for (const src of handles) {
    const key = src.handle.replace(/^@/, '');
    const prev = existing.get(key);

    // Not in this run's scope: carry the stored reading through untouched.
    if (wanted && !wanted.has(key.toLowerCase())) {
      // `read` counts posts pulled *this* run, so a carried entry reads zero —
      // otherwise the refresh response double-counts its last fetch.
      if (prev) {
        entries.push({ ...prev, read: 0, team: src.team ?? prev.team ?? null });
      }
      continue;
    }

    // Budget already spent by an earlier handle: don't even open a connection.
    if (budget.remaining <= 0) {
      problems.push(`@${key}: skipped — run hit the ${maxPosts}-post read ceiling`);
      if (prev) {
        entries.push({ ...prev, read: 0, team: src.team ?? prev.team ?? null });
      }
      continue;
    }

    try {
      const fresh = await fetchHandle(
        src,
        windowDays,
        token,
        prev,
        widened,
        budget
      );
      entries.push(withHistory(fresh, prev, today));
    } catch (err) {
      problems.push(`@${key}: ${err.message}`);
      // Keep the last good reading, but honour a team reassignment made in
      // config since that reading — it costs no API call to get right.
      // `read` counts posts pulled *this* run, so a carried entry reads zero —
      // otherwise the refresh response double-counts its last fetch.
      if (prev) {
        entries.push({ ...prev, read: 0, team: src.team ?? prev.team ?? null });
      }
    }
  }

  entries.sort((a, b) => b.impressions - a.impressions);

  return {
    updated: new Date().toISOString(),
    windowDays,
    notes: problems,
    entries,
  };
}
