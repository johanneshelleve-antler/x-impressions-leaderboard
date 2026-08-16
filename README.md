# Impressions Leaderboard

Leaderboard ranking X handles by total impressions over a rolling window.
Hosted on Vercel: a daily cron function pulls the X API and stores one snapshot
per day in Vercel Blob, so **change** and the **trend sparkline** build up over
time. The page is plain HTML — no framework, no build step.

```
lib/config.js   the handles you track, their teams, the window length
lib/x.js        X API v2 access, history merging
lib/store.js    reads/writes the payload in Vercel Blob
api/refresh.js  GET /api/refresh — cron target; fetches X, stores a snapshot
api/data.js     GET /api/data   — serves the stored payload to the page
fetch-x.mjs     manual refresh from your machine (same work as the cron)
index.html      the page
logos/          team logos, served straight off the CDN
vercel.json     the cron schedule
data.sample.js  fake numbers, kept for reference — nothing loads it
```

## How a number reaches the page

```
cron (06:00 UTC, Mon–Fri)  →  /api/refresh  →  X API v2
                                            ↘  Vercel Blob (leaderboard/data.json)
index.html  →  /api/data  →  Vercel Blob
```

Weekends are skipped (`0 6 * * 1-5` in `vercel.json`). Nothing is lost: Monday's
run reads back to `coveredUntil`, so Saturday's and Sunday's posts land in
Monday's reading and still count toward impressions and streaks. Only the daily
snapshots are missing, so the sparkline steps from Friday to Monday and that
day's **change** covers three days.

`/api/data` is CDN-cached for 5 minutes, so a fresh snapshot shows up within
about that long.

## Why it doesn't re-read every post

X bills per post read (~$0.0058 each), and a naive 30-day sum re-reads every
post in the window every day — a three-week-old post gets billed 20 more times
before it ages out. So each entry carries a per-post cache and a `coveredUntil`
mark, and a run only reads posts whose counts might still be moving:

- the last `RECHECK_DAYS` days (`lib/x.js` — impressions barely move after ~48h)
- anything since `coveredUntil`, so a missed or failed run self-heals

Everything older is summed from the cache; posts that fall out of the window
are dropped. Measured: **123 posts read on a cold cache, 26 on a warm one** for
the same seven handles and the same totals. Widening `WINDOW_DAYS` forces one
full re-read, since the cache can't contain what it never fetched.

The cache lives in the stored payload, not in what the browser downloads —
`api/data.js` strips it (2.4 KB served vs 21 KB stored).

## What it costs, and what stops it running away

Reading a post from X costs money (~$0.0058), and the API tier that exposes
`impression_count` at all starts at **$200/mo**. Two things bound the spend:

**The cache**, described above — a warm daily run over nine handles reads ~26
posts, about $0.15. A cold one reads ~160.

**`MAX_POSTS_PER_RUN`** in `lib/config.js` — a hard ceiling on posts read in a
single run, default 400 (~$2.30). It's there for the case the cache doesn't
save you: a `WINDOW_DAYS` bump, a handle that posts hundreds of times a day, a
cache that never warms because every run is failing. When a run hits the
ceiling it stops fetching. Handles already read are stored, the rest keep their
last good reading, and the page shows exactly who was skipped and why. A
deliberately expensive run raises it explicitly:

```powershell
node fetch-x.mjs --days 90 --max-posts 2000
```

Nothing else in the project can spend an X credit. `/api/data` only reads what's
already in Blob, and it's CDN-cached, so traffic to the page — however much of
it — costs nothing at X. Only `/api/refresh` calls X, and it refuses any request
without `CRON_SECRET`, so **set that before your first deploy**: without it the
endpoint is a stranger-operated switch wired to your X bill. `?only=` can narrow
a run but never widen it — every handle has to already be in `lib/config.js`.

If you fork this, the tokens are yours and so is the bill. Start with a short
`WINDOW_DAYS` and a handful of handles, run `node fetch-x.mjs` once by hand, and
look at `postsRead` before you turn the cron on.

## Setup

Two environment variables on the Vercel project:

| Variable          | What it's for                                      |
| ----------------- | -------------------------------------------------- |
| `X_BEARER_TOKEN`  | X API v2 bearer token (paid tier — see below)       |
| `CRON_SECRET`     | Vercel sends it to `/api/refresh`; blocks strangers |

`BLOB_READ_WRITE_TOKEN` is injected automatically once a Blob store is linked
to the project.

```powershell
vercel env add X_BEARER_TOKEN production
vercel deploy --prod
```

## Changing what's tracked

Edit `lib/config.js` and redeploy:

```js
export const WINDOW_DAYS = 30;
export const TEAMS = { avei: { name: 'Avei.ai', logo: '/logos/avei.png' } };
export const HANDLES = [{ handle: 'jhelleve', team: 'avei' }];
```

Both the cron and the local script read it, so they can't drift apart. A new
handle has no cache, so its first refresh reads its full window once (~30 posts,
~$0.17) and then settles into the cheap path.

## Teams and logos

`team` on a handle is a key in `TEAMS`. The **Teams** toggle above the table
ranks teams on the sum of their members' impressions; its sparkline carries each
member's last reading forward, so the day a handle joins isn't a cliff.

Team names, logos and membership are resolved by `api/data.js` from
`lib/config.js` **when it serves the page**, not read out of the stored
snapshot — so renaming a team, swapping a logo or moving someone between teams
takes effect on the next deploy and never waits on a refresh. Only what X has to
tell us (impressions, posts, streaks, history) comes from Blob.

Logos live in `logos/`, committed to the repo and referenced by path from
`TEAMS` — Vercel serves anything next to `index.html` as a static asset on the
CDN, no token or upload step involved. Two per team: `<team>.png` is the full
wordmark for the Teams table, `<team>-mark.png` a square crop of the icon for
the chip on each person's row. They keep their own brand backgrounds so the
dark-artwork ones stay legible in the page's dark theme — see `logos/README.md`.

Until a file exists the page falls back to the team's initials, so a missing
logo is never a broken image.

## Refreshing by hand

Either hit the endpoint:

```powershell
curl -H "Authorization: Bearer $env:CRON_SECRET" https://<host>/api/refresh
```

Or run it locally, which does the same fetch and writes the same Blob:

```powershell
vercel env pull .env.local     # once — for BLOB_READ_WRITE_TOKEN
node fetch-x.mjs               # or: node fetch-x.mjs --days 90
```

Re-running on the same day overwrites that day's snapshot rather than
duplicating it. A handle that fails keeps its last good reading, and the
failure is surfaced on the page.

## Streaks

Consecutive **UTC days with at least one original post**, counted in `lib/x.js`
from the per-post cache that's already in hand — no extra API reads. A day with
no post *yet* doesn't break the run, so the count starts at today if there's a
post today and at yesterday if not. `bestStreak` is the longest run anywhere in
the window; both are capped at `WINDOW_DAYS`, since nothing older is visible.
A team's streak is the longest live one among its members.

## What the X API can give you

`impression_count` (public view count) comes from `GET /2/users/:id/tweets`,
summed over the handle's own posts inside the window. This needs a **paid tier
— Basic ($200/mo) or above**; the free tier has no read access and the endpoint
returns `403`. Retweets and replies are excluded, so only original posts count.
