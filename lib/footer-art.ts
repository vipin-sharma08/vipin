// The footer range: mountain ridge layers, far to near, worked out one cell at a time.
// Nothing is painted pixel by pixel here. Each cell of the header's mosaic grid gets the layer it
// belongs to, the fractional coverage of the ridgeline crossing it, snow, mist and a texture value,
// and lib/footer.ts turns those into coloured tiles and glyphs.
// Craft rules: smooth value-noise silhouettes, flat fills, no outlines, no per-cell picture detail.
// Texture comes only from glyph density. Coverage is fractional, so ridgelines never step.
// Light reads from the upper left: a face that rises to the right is lit, one that falls is in shadow.

export type Variant = 'a' | 'b' | 'c';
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
};

/* ---------- seeded noise: the range never shifts between visits ---------- */
const h2 = (x: number, y: number, s: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
export const hash2 = h2;
const h1 = (x: number, s: number) => h2(x, 0, s);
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
type Spec = { y: number; amp: number; wl: number; seed: number; pk: number; depth: number; cap: number; tiles: boolean; snow: boolean };
const spec = (y: number, amp: number, wl: number, seed: number, pk: number, depth: number, cap: number, tiles = true, snow = false): Spec => ({ y, amp, wl, seed, pk, depth, cap, tiles, snow });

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

export function paintScene(cols: number, rows: number, v: Variant): Scene {
  const S = specs(v), n = cols * rows;
  const l = new Int8Array(n).fill(-1), below = new Int8Array(n).fill(-1);
  const cov = new Float32Array(n), shade = new Float32Array(n), snow = new Float32Array(n), mist = new Float32Array(n), tex = new Float32Array(n);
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
    for (let x = 0; x < cols; x++) {
      const cy = c[x], lit = Math.max(-1, Math.min(1, -sl[x] * 0.9));
      for (let r = Math.max(0, Math.floor(cy)); r < rows; r++) {
        const f = Math.max(0, Math.min(1, r + 1 - cy));
        if (f <= 0) continue;
        const k = r * cols + x, d = r + 1 - cy;
        below[k] = l[k]; l[k] = i; cov[k] = f;
        shade[k] = 0.5 + 0.5 * lit * Math.exp(-d / fade);
        // snow: a few lighter tiles on the crests of the high columns, nothing more
        if (s.snow && hi[x] > 0.52) {
          const t = 1 - d / (band * (hi[x] - 0.52) / 0.48 + 0.6), g = h2(x, r, 991);
          if (t > 0 && g > 0.3) snow[k] = Math.min(1, t) * (0.6 + 0.4 * g);
        }
      }
    }
  });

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

  return { cols, rows, layers: S.map((s) => ({ depth: s.depth, cap: s.cap, tiles: s.tiles })), l, below, cov, shade, snow, mist, tex };
}
