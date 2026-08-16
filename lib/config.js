/**
 * What the board tracks. Single source of truth — read by both the Vercel
 * cron function (api/refresh.js) and the local manual run (fetch-x.mjs).
 */

/** Rolling window, in days, that impressions are summed over. */
export const WINDOW_DAYS = 30;

/**
 * Hard ceiling on posts read from X in a single run — the spend guard.
 *
 * X bills per post read, so a misconfiguration (a huge WINDOW_DAYS, a handle
 * that posts hundreds of times a day, a cache that never warms) could turn one
 * run into a real bill. When a run hits this ceiling it stops fetching: the
 * handles already read are stored, the rest keep their last good reading, and
 * the reason lands in `notes` where the page shows it.
 *
 * For scale: a warm run over the handles below reads ~26 posts, a cold one
 * ~160. At ~$0.0058 a post, this ceiling caps a single run at roughly $2.30.
 */
export const MAX_POSTS_PER_RUN = 400;

/**
 * Teams, keyed by the id each handle points at. Both paths are files under
 * /logos/, committed next to index.html and served straight off the CDN:
 *
 *   logo  the full wordmark, shown in the Teams table
 *   mark  a square crop of the icon, shown in the chip on each person's row
 *
 * Neither is load-bearing — the page falls back to the team's initials.
 */
export const TEAMS = {
  avei: {
    name: 'Avei.ai',
    logo: '/logos/avei.png',
    mark: '/logos/avei-mark.png',
  },
  stratson: {
    name: 'Stratson Inc.',
    logo: '/logos/stratson.png',
    mark: '/logos/stratson-mark.png',
  },
  drippa: {
    name: 'Drippa',
    logo: '/logos/drippa.png',
    mark: '/logos/drippa-mark.png',
  },
  skriptr: {
    name: 'Skriptr',
    logo: '/logos/skriptr.png',
    mark: '/logos/skriptr-mark.png',
  },
  paralov: {
    name: 'Paralov',
    logo: '/logos/paralov.png',
    mark: '/logos/paralov-mark.png',
  },
  native: {
    name: 'Native',
    logo: '/logos/native.png',
    mark: '/logos/native-mark.png',
  },
};

/**
 * X handles on the board. `name` is optional — left off, the display name
 * comes from the handle's X profile. `team` is a key in TEAMS above.
 */
export const HANDLES = [
  { handle: 'Avra_b', team: 'avei' },
  { handle: 'einar_m', team: 'avei' },
  { handle: 'jokkemann222', team: 'avei' },
  { handle: 'sebmandal', team: 'stratson' },
  { handle: 'eivind24', team: 'stratson' },
  { handle: 'Maaland', team: 'drippa' },
  { handle: 'preb1_anders1', team: 'skriptr' },
  { handle: 'OscarWoHA', team: 'paralov' },
  { handle: 'BenjaminBekken', team: 'native' },
];
