# Team logos

Two files per team, both referenced from `TEAMS` in `lib/config.js`:

| File                  | Where it shows                          | Rendered at |
| --------------------- | --------------------------------------- | ----------- |
| `<team>.png`          | Teams table — the full wordmark          | 26px tall   |
| `<team>-mark.png`     | People table — the chip on each row      | 17px square |

Present: `avei`, `stratson`, `drippa`, `skriptr`, `paralov`, `native`.

Each image **keeps its own brand background** rather than being cut out to
transparency. That's deliberate: Skriptr, Stratson and Drippa are dark artwork
on a light ground, and on a transparent background they'd disappear in the
page's dark theme. As opaque tiles with a rounded corner they read correctly in
both themes.

`make-logos.cjs` records how these were cropped from the originals — background
denoise, tight crop, even padding, wordmark at 52px inside a 72px tile, mark
fitted to 64px inside 96px. It needs `npm i sharp` and the source screenshots,
so it isn't part of the build; it's there so the next logo can be matched to
these.

## Adding or replacing one

Drop the files in, point `TEAMS` at them, and `vercel deploy --prod` — Vercel
serves this folder as static assets off the CDN, so there's no upload step or
token. Reuse a filename and it updates in place (hard-reload to beat the browser
cache). Until a file exists the page falls back to the team's initials, so a
missing logo never renders as a broken image.
