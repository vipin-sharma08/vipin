// The footer range: mountain ridge layers, far to near, worked out one cell at a time.
// Nothing is painted pixel by pixel here. Each cell of the header's mosaic grid gets the layer it
// belongs to, the fractional coverage of the ridgeline crossing it, snow, mist and a texture value,
// and lib/footer.ts turns those into coloured tiles and glyphs.
// Craft rules: smooth value-noise silhouettes, flat fills, no outlines, no per-cell picture detail.
// Texture comes only from glyph density. Coverage is fractional, so ridgelines never step.
// Light reads from the upper left: a face that rises to the right is lit, one that falls is in shadow.

export type Variant = 'a' | 'b' | 'c' | 'd';
export type Layer = { depth: number; cap: number; tiles: boolean };
export type Scene = {
  cols: number; rows: number;
  layers: Layer[];
  l: Int8Array;        // frontmost layer in the cell, -1 for open sky
  below: Int8Array;    // the layer behind it, for the fractional cells on a ridgeline
  cov: Float32Array;   // how much of the cell the frontmost layer fills, 0 to 1
  shade: Float32Array; // 0 shadow face, 1 lit face; only reads near the crest
  snow: Float32Array;
  mist: Float32Array;
  tex: Float32Array;
  alpha: Float32Array; // how much of the cell is drawn at all: 1 in the body, dithering to 0 at a ragged foot
  tone: Float32Array;  // 0 shadow to 1 highlight within the layer, so the rock is speckled, not a flat fill
  accent: Uint8Array;  // the occasional warm fleck, the way unvalley.me's garland carries an odd orange
  // the silhouette, drawn the way he draws it: 0 inside the mass, else an outline glyph,
  // 1 backslash, 2 slash, 3 pipe, 4 underscore, 5 hyphen. Only the first cell of a column carries one
  edge: Uint8Array;
};

/* ---------- seeded noise: the range never shifts between visits ---------- */
const h2 = (x: number, y: number, s: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export const hash2 = h2;
const h1 = (x: number, s: number) => h2(x, 0, s);
// a seeded stream, so the row of peaks is the same on every visit
const rng = (seed: number) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const vn = (x: number, s: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i, s) * (1 - u) + h1(i + 1, s) * u; };
const vn2 = (x: number, y: number, s: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h2(i, j, s) * (1 - u) + h2(i + 1, j, s) * u) * (1 - v) + (h2(i, j + 1, s) * (1 - u) + h2(i + 1, j + 1, s) * u) * v;
};
// three octaves: the long shape of a range, its peaks, then a little roughness. Still smooth everywhere.
// stretched so the crest actually reaches its full amplitude, not just the middle of the noise
const fbm = (x: number, s: number) => {
  const v = vn(x, s) * 0.56 + vn(x * 2.17, s + 1) * 0.29 + vn(x * 4.61, s + 2) * 0.15;
  return Math.max(-1, Math.min(1, (v - 0.5) * 2.7));
};

/* ---------- the layers ---------- */
// y and amp are fractions of the footer height, wl a fraction of its width.
// pk shapes the crest: above 1 the line sits low with a few clear peaks, below 1 it rides high and broad.
// foot and footAmp give the range a ragged base that dissolves into the page instead of a cut edge.
// foot >= 1.2 means the layer runs off the bottom of the band, as the full-bleed variants do.
type Spec = { y: number; amp: number; wl: number; seed: number; pk: number; depth: number; cap: number; tiles: boolean; snow: boolean; foot: number; footAmp: number };
const spec = (y: number, amp: number, wl: number, seed: number, pk: number, depth: number, cap: number, tiles = true, snow = false, foot = 2, footAmp = 0): Spec => ({ y, amp, wl, seed, pk, depth, cap, tiles, snow, foot, footAmp });

// glyph caps: far layers . and : only, mid up to +, the nearest up to o. Never % # @.
function specs(v: Variant): Spec[] {
  if (v === 'a') return [ // three ridges, no snow
    spec(0.47, 0.165, 0.145, 101, 0.95, 0, 1),
    spec(0.66, 0.140, 0.225, 113, 0.92, 0.5, 2),
    spec(0.93, 0.105, 0.420, 127, 0.88, 1, 4),
  ];
  if (v === 'b') return [ // four ridges, a snow range at the back
    spec(0.45, 0.170, 0.130, 11, 1.00, 0, 1, true, true),
    spec(0.61, 0.145, 0.185, 23, 0.95, 0.34, 1),
    spec(0.78, 0.120, 0.270, 37, 0.92, 0.67, 2),
    spec(0.97, 0.100, 0.460, 53, 0.88, 1, 4),
  ];
  // d runs the whole ramp, up to # , the way unvalley.me's garland does. The .:+ and .: caps are for the
  // full-bleed variants, where a dense glyph on every tile would shout over the text above.
  // three layers, not four: each needs room to show a lit face and a shadow face, or the band reads as lines
  if (v === 'd') return [ // the garland setting: ragged objects rather than a filled silhouette
    spec(0.40, 0.200, 0.135, 11, 1.00, 0, 3, true, true, 0.84, 0.06),
    spec(0.62, 0.165, 0.215, 23, 0.94, 0.5, 5, true, false, 0.93, 0.05),
    spec(0.88, 0.120, 0.420, 37, 0.88, 1, 6, true, false, 1.02, 0.035),
  ];
  return [ // c: one far ridge, one near ridge, and no tiles on the far one
    spec(0.50, 0.185, 0.160, 71, 0.96, 0.26, 1, false),
    spec(0.92, 0.115, 0.440, 83, 0.90, 1, 4),
  ];
}

const crestOf = (s: Spec, cols: number, rows: number) => {
  // floors keep a short, narrow footer (phones) from turning the range into a saw edge
  const wl = Math.max(20, s.wl * cols), amp = Math.max(2.8, s.amp * rows), y0 = s.y * rows;
  return (x: number) => {
    const n = fbm(x / wl, s.seed);
    return y0 - Math.sign(n) * Math.pow(Math.abs(n), s.pk) * amp;
  };
};

/* ---------- d: a row of separate peaks, the way unvalley.me's garland is a row of separate plants ----------
   Layered ridges fill the band edge to edge and read as stripes at this height. Here each peak is its own
   object: two faces (lit left, shadowed right), a snow cap on the tall ones at the back, a base that
   dissolves into the page, and gaps between them where the page shows through. Three bands, far to near. */
type Band = { depth: number; cap: number; base: number; hMin: number; hMax: number; wMin: number; wMax: number; step: number; snow: boolean; skip: number; seed: number };
const BANDS: Band[] = [
  { depth: 0, cap: 5, base: 0.70, hMin: 0.26, hMax: 0.64, wMin: 0.024, wMax: 0.068, step: 0.60, snow: true, skip: 0.10, seed: 11 },
  { depth: 0.5, cap: 7, base: 0.94, hMin: 0.28, hMax: 0.62, wMin: 0.038, wMax: 0.104, step: 0.68, snow: false, skip: 0.12, seed: 23 },
  { depth: 1, cap: 7, base: 1.22, hMin: 0.32, hMax: 0.70, wMin: 0.060, wMax: 0.150, step: 0.78, snow: false, skip: 0.12, seed: 37 },
];

function peakScene(cols: number, rows: number): Scene {
  const n = cols * rows;
  const l = new Int8Array(n).fill(-1), below = new Int8Array(n).fill(-1);
  const cov = new Float32Array(n), shade = new Float32Array(n), snow = new Float32Array(n), mist = new Float32Array(n), tex = new Float32Array(n);
  const alpha = new Float32Array(n), tone = new Float32Array(n), accent = new Uint8Array(n), edge = new Uint8Array(n);
  const soft = Math.max(1.6, rows * 0.09);
  // on a phone there are only ~77 columns: without wider peaks the row reads as confetti, not a range
  const wk = cols < 120 ? 1.9 : 1;

  BANDS.forEach((b, i) => {
    const r = rng(b.seed * 97 + 5);
    const baseY = b.base * rows;
    const wMin = b.wMin * wk, wMax = b.wMax * wk;
    let ax = -wMax * cols * 0.6;
    while (ax < cols + wMax * cols) {
      const w = (wMin + r() * (wMax - wMin)) * cols, h = (b.hMin + r() * (b.hMax - b.hMin)) * rows;
      // each peak gets its own two flanks: one side steeper, one shoulder longer, so no two look alike
      const wl = w * (0.6 + r() * 0.85), wr = w * (0.6 + r() * 0.85), pl = 0.74 + r() * 0.5, pr = 0.74 + r() * 0.5;
      // a shoulder: a second, lower summit off to one side, folded into the same silhouette. With its own
      // ruggedness per peak this breaks the triangle, so no two masses share a profile
      const sh = 0.30 + r() * 0.55, so = (r() < 0.5 ? -1 : 1) * (0.34 + r() * 0.46), sw = 0.34 + r() * 0.40;
      const rug = 0.11 + r() * 0.26, hollow = 0.16 + r() * 0.22;
      // each peak stands on its own ground, a little above its neighbour, so the row of feet never
      // settles into one straight bar the way a single base line does
      const by = baseY - r() * rows * 0.14;
      const apexY = by - h, seed = Math.round(ax) * 31 + b.seed, skip = r() < b.skip;
      const cx = ax;
      ax += w * 2 * (b.step * (0.72 + r() * 0.7));
      if (skip) continue;
      const x0 = Math.max(0, Math.floor(cx - wl)), x1 = Math.min(cols - 1, Math.ceil(cx + wr));
      // the crest as a function of x, so the slope at a column is known and the silhouette can be
      // drawn with the outline glyphs he uses, rather than stepped with blocks
      const crestAt = (xx: number) => {
        const dx = xx + 0.5 - cx, lit = dx < 0, u = dx / (lit ? wl : wr);
        if (Math.abs(u) > 1) return NaN;
        const flank = Math.pow(Math.abs(u), lit ? pl : pr);
        const main = apexY + flank * h;
        // the shoulder, a lower summit of its own; whichever of the two is higher owns the column
        const su = (xx + 0.5 - (cx + so * (so < 0 ? wl : wr))) / (sw * (so < 0 ? wl : wr));
        const side = Math.abs(su) > 1 ? Infinity : by - sh * h + Math.pow(Math.abs(su), 1.1) * sh * h;
        const noise = fbm(xx / Math.max(5, w * 0.4), seed) * 0.5 + fbm(xx / 2.6, seed + 3) * 0.3 + fbm(xx / 1.4, seed + 11) * 0.2;
        return Math.min(main, side) + noise * h * rug;
      };
      for (let x = x0; x <= x1; x++) {
        const dx = x + 0.5 - cx, lit = dx < 0;
        const u = dx / (lit ? wl : wr);
        if (Math.abs(u) > 1) continue;
        const cy = crestAt(x);
        const cl = crestAt(x - 1), cr = crestAt(x + 1);
        const g = (isNaN(cl) ? cy : cl) - (isNaN(cr) ? cy : cr); // positive: the ridge climbs to the right
        const ag = Math.abs(g);
        const mark = ag < 0.45 ? 4 : ag > 1.9 ? 3 : g > 0 ? 2 : 1;
        let top = true;
        const fy = by + fbm(x / 9, seed + 7) * rows * 0.035;
        for (let rr = Math.max(0, Math.floor(cy)); rr < rows; rr++) {
          const f = Math.max(0, Math.min(1, rr + 1 - cy));
          if (f <= 0) continue;
          let a = f;
          if (rr + 1 > fy - soft) a *= Math.max(0, Math.min(1, (fy - rr) / soft));
          if (a <= 0) break;
          if (a < 1 && h2(x, rr, 613 + i) > a * a) continue;
          const d0 = rr + 1 - cy;
          // his masses are not solid: whole patches are left open and the page shows through. Low
          // frequency, so these read as holes in a drawing rather than as dither
          // the holes sit in the upper body, where a drawing opens up; the core at the foot stays solid
          if (d0 > 2.2 && fy - rr > 3.5 && vn2(x / 5.5, rr / 3.2, 820 + i) < hollow * Math.exp(-d0 / 9)) continue;
          const k = rr * cols + x, d = d0;
          below[k] = l[k]; l[k] = i; cov[k] = f; alpha[k] = a;
          if (top) { edge[k] = mark; top = false; } else edge[k] = 0;
          // the two faces carry the picture: the left one catches the light, the right one falls away
          const coarse = vn2(x / 9, rr / 4.5, 700 + i), fine = vn2(x / 3.1, rr / 2.3, 710 + i);
          const face = lit ? 0.74 : 0.26, rim = Math.exp(-d / Math.max(2, rows * 0.16));
          shade[k] = face;
          tone[k] = Math.max(0, Math.min(1, 0.08 + face * 0.80 + 0.56 * (coarse - 0.5) + 0.16 * (fine - 0.5) + 0.26 * rim));
          accent[k] = h2(x, rr, 877 + i) > 0.9915 ? 1 : 0;
          // snow on the tall peaks at the back, a cap at the crest and nothing more
          if (b.snow && h > rows * 0.42 && d < h * 0.3) {
            const t = 1 - d / (h * 0.3), g = h2(x, rr, 991);
            if (g > 0.26) snow[k] = Math.min(1, t * 1.25) * (0.6 + 0.4 * g);
          }
        }
      }
    }
  });

  // stray strokes: a hand leaves marks outside the mass it is drawing, and his garland is full of them.
  // One lone outline glyph a little above the silhouette, on a few columns only
  for (let x = 0; x < cols; x++) {
    let top = -1;
    for (let rr = 0; rr < rows; rr++) if (l[rr * cols + x] >= 0) { top = rr; break; }
    if (top < 2 || h2(x, top, 1301) > 0.045) continue;
    const up = 1 + Math.floor(h2(x, top, 1303) * 2), rr = top - up;
    if (rr < 0) continue;
    const k = rr * cols + x;
    if (l[k] >= 0) continue;
    const i = l[top * cols + x];
    l[k] = i; cov[k] = 1; alpha[k] = 1; tone[k] = 0.3 + h2(x, rr, 1307) * 0.4;
    edge[k] = h2(x, rr, 1311) < 0.5 ? 1 : 2; // a slash, not a pipe: a stray pipe reads as rain
  }

  for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) tex[r * cols + x] = vn2(x / 6.5, r / 4.2, 404) * 0.62 + vn2(x / 2.6, r / 1.9, 405) * 0.38;
  return { cols, rows, layers: BANDS.map((b) => ({ depth: b.depth, cap: b.cap, tiles: true })), l, below, cov, shade, snow, mist, tex, alpha, tone, accent, edge };
}

export function paintScene(cols: number, rows: number, v: Variant): Scene {
  if (v === 'd') return peakScene(cols, rows);
  const S = specs(v), n = cols * rows;
  const l = new Int8Array(n).fill(-1), below = new Int8Array(n).fill(-1);
  const cov = new Float32Array(n), shade = new Float32Array(n), snow = new Float32Array(n), mist = new Float32Array(n), tex = new Float32Array(n);
  const alpha = new Float32Array(n), tone = new Float32Array(n), accent = new Uint8Array(n), edge = new Uint8Array(n);
  const crest: Float32Array[] = [], slope: Float32Array[] = [], high: Float32Array[] = [];
  S.forEach((s) => {
    const f = crestOf(s, cols, rows), c = new Float32Array(cols), sl = new Float32Array(cols), hi = new Float32Array(cols);
    for (let x = 0; x < cols; x++) c[x] = f(x + 0.5);
    const amp = Math.max(2.8, s.amp * rows), y0 = s.y * rows;
    for (let x = 0; x < cols; x++) {
      sl[x] = (c[Math.min(cols - 1, x + 1)] - c[Math.max(0, x - 1)]) / 2;
      hi[x] = Math.max(0, Math.min(1, (y0 - c[x]) / amp));
    }
    crest.push(c); slope.push(sl); high.push(hi);
  });

  // layers run far to near, so a nearer one takes the cell; the fractional cells keep what is behind them
  const fade = Math.max(2, rows * 0.13);
  S.forEach((s, i) => {
    const c = crest[i], sl = slope[i], hi = high[i];
    const band = Math.max(1.4, rows * 0.06);
    const fo = new Float32Array(cols);
    for (let x = 0; x < cols; x++) fo[x] = s.foot * rows + fbm(x / Math.max(14, 0.09 * cols), s.seed + 90) * s.footAmp * rows;
    for (let x = 0; x < cols; x++) {
      const cy = c[x], lit = Math.max(-1, Math.min(1, -sl[x] * 0.9));
      for (let r = Math.max(0, Math.floor(cy)); r < rows; r++) {
        const f = Math.max(0, Math.min(1, r + 1 - cy));
        if (f <= 0) continue;
        const k = r * cols + x, d = r + 1 - cy;
        // the foot: the body dissolves over the last rows instead of being cut off at the frame
        let a = f;
        if (s.foot < 1.2) {
          const fy = fo[x], soft = Math.max(1.6, rows * 0.085);
          if (r + 1 > fy - soft) a *= Math.max(0, Math.min(1, (fy - r) / soft));
          if (a <= 0) continue;
          if (a < 1 && h2(x, r, 613 + i) > a * a) continue; // dither the edge, so it breaks up rather than fades flat
        }
        below[k] = l[k]; l[k] = i; cov[k] = f; alpha[k] = a;
        shade[k] = 0.5 + 0.5 * lit * Math.exp(-d / fade);
        // tone: the lit face pale, the shadow face deep, broken up by the texture so the rock is speckled
        // coarse first: big lit and shadowed faces, the way his trees carry whole light and dark sides,
        // with only a little fine grain on top. Per-cell noise alone reads as static.
        const coarse = vn2(x / 13, r / 6.5, 700 + i), fine = vn2(x / 3.1, r / 2.3, 710 + i);
        tone[k] = Math.max(0, Math.min(1, 0.24 + 0.46 * shade[k] + 0.42 * (coarse - 0.5) + 0.13 * (fine - 0.5) + 0.24 * Math.exp(-d / fade)));
        accent[k] = h2(x, r, 877 + i) > 0.982 ? 1 : 0;
        // snow: a few lighter tiles on the crests of the high columns, nothing more
        if (s.snow && hi[x] > 0.52) {
          const t = 1 - d / (band * (hi[x] - 0.52) / 0.48 + 0.6), g = h2(x, r, 991);
          if (t > 0 && g > 0.3) snow[k] = Math.min(1, t) * (0.6 + 0.4 * g);
        }
      }
    }
  });

  // the two ends taper off, so the band has no left or right edge, the way a garland of objects has none
  if (S.some((s) => s.foot < 1.2)) {
    const run = Math.max(3, Math.round(cols * 0.07));
    for (let x = 0; x < cols; x++) {
      const e = Math.min(x, cols - 1 - x);
      if (e >= run) continue;
      const keep = (e / run) ** 1.5;
      for (let r = 0; r < rows; r++) {
        const k = r * cols + x;
        if (l[k] < 0) continue;
        if (h2(x, r, 421) > keep) { l[k] = -1; alpha[k] = 0; cov[k] = 0; }
      }
    }
  }

  // mist between the layers: thickest right above a crest, gone a few rows up. Never over the back range,
  // so the night sky above it stays clear.
  for (let i = 1; i < S.length; i++) {
    const mh = Math.max(1.5, rows * (0.085 - 0.02 * S[i].depth)), amp = 0.9 - 0.3 * S[i].depth, reach = Math.ceil(mh * 3.2);
    const c = crest[i];
    for (let x = 0; x < cols; x++) {
      const cy = c[x];
      for (let r = Math.max(0, Math.ceil(cy) - reach); r < Math.min(rows, Math.ceil(cy)); r++) {
        const k = r * cols + x;
        if (l[k] >= i) continue; // a layer in front of this one hides its mist
        const d = cy - (r + 1);
        if (d < 0) continue;
        const m = amp * Math.exp(-d / mh);
        if (m > mist[k]) mist[k] = m;
      }
    }
  }

  for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) tex[r * cols + x] = vn2(x / 6.5, r / 4.2, 404) * 0.62 + vn2(x / 2.6, r / 1.9, 405) * 0.38;

  return { cols, rows, layers: S.map((s) => ({ depth: s.depth, cap: s.cap, tiles: s.tiles })), l, below, cov, shade, snow, mist, tex, alpha, tone, accent, edge };
}
