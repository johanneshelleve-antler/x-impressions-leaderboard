/**
 * How the files in this folder were made, kept as a record of the crops.
 * Not part of the build: needs `npm i sharp` and the original screenshots.
 *   node logos/make-logos.cjs <folder-with-2..6.png> logos
 *
 * Clean the pasted logo screenshots into two assets per team:
 *   <team>.png       wide wordmark tile, rendered 24px tall in the Teams table
 *   <team>-mark.png  square mark, rendered 16px in the per-person team chip
 *
 * Each keeps its own brand background — a transparent cut-out would make the
 * dark-text marks vanish in the page's dark theme.
 */
const sharp = require('sharp');
const path = require('path');

const IC = process.argv[2];
const OUT = process.argv[3];

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

// Boxes measured off the sources; `mark` is the icon (or lead glyph) alone.
const LOGOS = [
  { src: 2, id: 'skriptr',  T: 16, full: [16, 7, 137, 39],   mark: [16, 7, 44, 39] },
  { src: 3, id: 'avei',     T: 38, full: [74, 28, 354, 201], mark: [74, 74, 145, 201] },
  { src: 4, id: 'paralov',  T: 14, full: [23, 17, 97, 114],  mark: [23, 17, 97, 114] },
  { src: 5, id: 'drippa',   T: 16, full: [21, 17, 215, 73],  mark: [21, 17, 56, 73] },
  { src: 6, id: 'stratson', T: 34, full: [27, 15, 208, 47], mark: [27, 15, 57, 47] },
  { src: 7, id: 'native',   T: 16, full: [11, 14, 144, 48], mark: [11, 14, 46, 48] },
];

/** Flatten anything within T of the background to the exact background colour,
 *  which wipes the screenshot's noise/texture without touching the artwork. */
async function denoise(file, T) {
  const { data, info } = await sharp(file).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  const { width: W, height: H, channels: C } = info;
  const px = (x, y) => { const i = (y * W + x) * C; return [data[i], data[i + 1], data[i + 2]]; };

  const ring = [];
  for (let x = 0; x < W; x++) ring.push(px(x, 0), px(x, H - 1));
  for (let y = 0; y < H; y++) ring.push(px(0, y), px(W - 1, y));
  const med = (k) => { const v = ring.map((p) => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const bg = [med(0), med(1), med(2)];

  let touched = 0;
  for (let i = 0; i < data.length; i += C) {
    if (dist([data[i], data[i + 1], data[i + 2]], bg) <= T) {
      data[i] = bg[0]; data[i + 1] = bg[1]; data[i + 2] = bg[2]; data[i + 3] = 255;
      touched++;
    }
  }
  return { raw: data, W, H, C, bg, flattened: touched / (data.length / C) };
}

const box = (b) => ({ left: b[0], top: b[1], width: b[2] - b[0] + 1, height: b[3] - b[1] + 1 });

(async () => {
  for (const L of LOGOS) {
    const { raw, W, H, C, bg, flattened } = await denoise(`${IC}/${L.src}.png`, L.T);
    const base = () => sharp(raw, { raw: { width: W, height: H, channels: C } });
    const fill = { r: bg[0], g: bg[1], b: bg[2], alpha: 1 };

    // wide tile: artwork 52px tall inside a 72px-tall tile
    const wide = await base().extract(box(L.full))
      .resize({ height: 52, kernel: 'lanczos3' })
      .extend({ top: 10, bottom: 10, left: 14, right: 14, background: fill })
      .png({ compressionLevel: 9 }).toBuffer();
    await sharp(wide).toFile(path.join(OUT, `${L.id}.png`));

    // square mark: artwork fitted into 64px inside a 96px box
    const m = box(L.mark);
    const scale = 64 / Math.max(m.width, m.height);
    const mw = Math.max(1, Math.round(m.width * scale));
    const mh = Math.max(1, Math.round(m.height * scale));
    const padX = Math.floor((96 - mw) / 2), padY = Math.floor((96 - mh) / 2);
    await base().extract(m)
      .resize({ width: mw, height: mh, kernel: 'lanczos3' })
      .extend({ top: padY, bottom: 96 - mh - padY, left: padX, right: 96 - mw - padX, background: fill })
      .png({ compressionLevel: 9 })
      .toFile(path.join(OUT, `${L.id}-mark.png`));

    const meta = await sharp(wide).metadata();
    console.log(
      L.id.padEnd(9),
      `wide ${meta.width}x${meta.height}`.padEnd(16),
      'mark 96x96',
      'bg=rgb(' + bg.join(',') + ')',
      `flattened ${(flattened * 100).toFixed(0)}% of pixels`
    );
  }
})();
