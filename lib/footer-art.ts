// The Himalaya footer, painted one pixel at a time. No three.js here: every function writes into a Pix buffer
// (y up, one entry per art pixel) and the renderer turns each buffer into a texture shown 1:1.
// Craft rules: 4 to 6 hue-shifted shades per material (cool shadows, warm lights), selective outlines
// (dark bottoms and right edges, lit tops), texture as small clusters, never noise; flat steps, never gradients.
// Light comes from the upper left.

export type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ramp = (...h: string[]) => h.map(hex);
const mixc = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

/* ---------- pixel buffer ---------- */
export class Pix {
  d: Uint8ClampedArray;
  constructor(public w: number, public h: number) { this.d = new Uint8ClampedArray(w * h * 4); }
  i(x: number, y: number) { return ((this.h - 1 - y) * this.w + x) * 4; }
  in(x: number, y: number) { return x >= 0 && y >= 0 && x < this.w && y < this.h; }
  set(x: number, y: number, c: RGB, a = 255) { x = Math.round(x); y = Math.round(y); if (!this.in(x, y)) return; const o = this.i(x, y); this.d[o] = c[0]; this.d[o + 1] = c[1]; this.d[o + 2] = c[2]; this.d[o + 3] = a; }
  has(x: number, y: number) { return this.in(x, y) && this.d[this.i(x, y) + 3] > 0; }
  get(x: number, y: number): RGB { const o = this.i(x, y); return [this.d[o], this.d[o + 1], this.d[o + 2]]; }
  blend(x: number, y: number, c: RGB, t: number) { if (!this.has(x, y)) return; this.set(x, y, mixc(this.get(x, y), c, t)); }
  rect(x: number, y: number, w: number, h: number, c: RGB) { for (let j = 0; j < h; j++) for (let k = 0; k < w; k++) this.set(x + k, y + j, c); }
  canvas() { const cv = document.createElement('canvas'); cv.width = this.w; cv.height = this.h; cv.getContext('2d')!.putImageData(new ImageData(this.d as unknown as Uint8ClampedArray<ArrayBuffer>, this.w, this.h), 0, 0); return cv; }
}

/* ---------- seeded noise: the layout never shifts between visits ---------- */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const h2 = (x: number, y: number, s: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const h1 = (x: number, s: number) => h2(x, 0, s);
export const vn = (x: number, s: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return h1(i, s) * (1 - u) + h1(i + 1, s) * u; };
const vn2 = (x: number, y: number, s: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h2(i, j, s) * (1 - u) + h2(i + 1, j, s) * u) * (1 - v) + (h2(i, j + 1, s) * (1 - u) + h2(i + 1, j + 1, s) * u) * v;
};

/* ---------- palette ---------- */
const C = {
  // snow, lit face to deep shadow; rock the same
  snow: ramp('#ffffff', '#eef2f9', '#d5dcec', '#b4bdd6'), rock: ramp('#a3a8bd', '#858aa2', '#666b85', '#4c5069'),
  far: ramp('#d3d2e6', '#c2c1db', '#adadcc', '#e9e8f3'),
  mist: hex('#e3e9ee'),
  ridgeA: ramp('#9db5b2', '#8ba7a3', '#7a9893'), ridgeB: ramp('#7ca48d', '#6a957c', '#59846c'), wall: ramp('#5a915f', '#3f774c', '#2e623d', '#214e30'),
  meadow: ramp('#33681f', '#3f7a27', '#4e8c30', '#61a03a', '#78b347', '#93c459'),
  path: ramp('#8c6d45', '#a8875a', '#c2a373', '#d6bc8d'), pebble: hex('#8f8474'),
  stone: ramp('#5b5853', '#7c7872', '#9a958d', '#b7b2a8', '#cfcac0'), mortar: hex('#6a665f'),
  wood: ramp('#3a2416', '#55351f', '#704729', '#8c5c35', '#a87444'),
  slate: ramp('#262a33', '#343a46', '#454c5a', '#596171', '#707a8b'),
  glass: ramp('#c98a3c', '#f0b85a', '#ffd98a', '#fff0c4'),
  bark: ramp('#2e1d12', '#4a2f1d', '#66432a', '#835a39'),
  cloud: ramp('#ffffff', '#f1f4fa', '#dfe5f0', '#c6cfe0'),
  boulder: ramp('#4b4f55', '#666b72', '#848990', '#a4a9ae', '#c4c8cb'), moss: ramp('#5f7d34', '#7d9a45', '#9bb55a'),
  flower: ramp('#ffffff', '#f5d64a', '#e7577a', '#c42e4f', '#f6a6b8'),
};
// conifer ramps: outline, deep shadow, shadow, mid, light, highlight
const CONIFER: Record<string, RGB[]> = {
  deodar: ramp('#0e2420', '#1a3d32', '#295847', '#3d775f', '#5f9a7c', '#94c3a4'),
  bluepine: ramp('#11281f', '#21443a', '#336052', '#4d806e', '#74a690', '#a9d0bd'),
  spruce: ramp('#08190f', '#122d1d', '#1d442b', '#2c5f3a', '#48834e', '#77ab64'),
  fir: ramp('#0a1d12', '#153621', '#214c30', '#31683f', '#4e8a55', '#7fb36c'),
};
const LEAF: Record<string, RGB[]> = {
  walnut: ramp('#26401a', '#365a22', '#4b772b', '#659536', '#86b448', '#b0d466'),
  rhodo: ramp('#1f3a1d', '#2b4f26', '#3b6731', '#4f803c', '#6a9b4c', '#8db863'),
};

/* ---------- mountains ---------- */
type Peak = { cx: number; top: number; base: number; sl: number; sr: number; seed: number; snowT: number; rs: number };

function paintPeak(P: Pix, p: Peak) {
  const r = rng(p.seed), H = p.top - p.base;
  const xl: number[] = [], xr: number[] = [], rx: number[] = [];
  let jl = 0, jr = 0, jx = 0;
  for (let y = p.top; y >= p.base; y--) {
    const d = p.top - y, k = d / H;
    // shoulders: the slope eases off now and then, so the outline is not a straight line
    jl += (r() - 0.5) * 1.1; jr += (r() - 0.5) * 1.1; jl *= 0.92; jr *= 0.92;
    const sL = p.sl * (1 + 0.35 * Math.sin(k * 5 + p.seed)), sR = p.sr * (1 + 0.35 * Math.sin(k * 4.3 + p.seed * 2));
    xl[y] = Math.round(p.cx - d * sL + jl); xr[y] = Math.round(p.cx + d * sR + jr);
    if (y < p.top && xl[y] > xl[y + 1]) xl[y] = xl[y + 1];
    if (y < p.top && xr[y] < xr[y + 1]) xr[y] = xr[y + 1];
    jx += (r() - 0.5) * 0.8; jx *= 0.9;
    rx[y] = Math.round(p.cx + d * p.rs + jx);
    rx[y] = Math.max(xl[y] + 1, Math.min(xr[y] - 1, rx[y]));
  }
  for (let y = p.base; y <= p.top; y++) {
    const t = (y - p.base) / H, fall = p.top - y;
    for (let x = xl[y]; x <= xr[y]; x++) {
      const lit = x < rx[y];
      // fall lines run parallel to each face: gullies and ribs streak down them
      const u = lit ? x + fall * 0.75 : x - fall * 0.75;
      const g = vn(u / 2.2, p.seed + 11), G = vn(u / 6.5, p.seed + 13);
      const edge = p.snowT + (vn(x / 7, p.seed + 3) - 0.5) * 0.16;
      let snow: boolean;
      if (t > edge) snow = !(g > 0.64 && G > 0.3 && t < 0.94);
      else snow = g < 0.2 + 0.3 * G && t > edge - 0.38 * G;
      let i: number;
      if (lit) i = snow ? (g > 0.5 && t < 0.9 ? 1 : 0) : (g > 0.78 ? 0 : 1);
      else i = snow ? (g > 0.58 ? 3 : 2) : (g > 0.48 ? 3 : 2);
      let c = (snow ? C.snow : C.rock)[i];
      // the arete catches the light
      if (snow && x === rx[y] - 1) c = C.snow[0];
      // the silhouette on the shadow side gets a one-pixel darker rim
      if (!lit && x === xr[y]) c = (snow ? C.snow : C.rock)[3];
      // aerial perspective in two flat steps at the foot
      if (t < 0.22) c = mixc(c, C.mist, t < 0.11 ? 0.5 : 0.25);
      P.set(x, y, c);
    }
  }
}

function paintFarRange(P: Pix, W: number, base: number, top: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < Math.ceil(W / 60) + 2; i++) {
    const cx = (i - 0.5) * 60 + r() * 30, h = (top - base) * (0.45 + r() * 0.55), pt = Math.round(base + h);
    let jl = 0, jr = 0;
    for (let y = pt; y >= base; y--) {
      const d = pt - y; jl += (r() - 0.5) * 0.8; jr += (r() - 0.5) * 0.8; jl *= 0.9; jr *= 0.9;
      const L = Math.round(cx - d * 1.5 + jl), R = Math.round(cx + d * 1.6 + jr), rxp = Math.round(cx + d * 0.25);
      for (let x = L; x <= R; x++) { const snow = y > pt - h * 0.22 && x < rxp + 1; P.set(x, y, snow ? C.far[3] : x < rxp ? C.far[0] : C.far[1]); }
    }
  }
}

/* a forested ridgeline: a solid body with a serrated top of small conifer crowns, each lit left and dark right */
function paintRidge(P: Pix, W: number, base: number, amp: number, from: number, cols: RGB[], tw: number[], seed: number, hl?: RGB) {
  const r = rng(seed), ry = (x: number) => Math.round(base + (vn(x / 70, seed) - 0.5) * amp * 2 + (vn(x / 19, seed + 5) - 0.5) * amp * 0.6);
  for (let x = 0; x < W; x++) for (let y = from; y <= ry(x); y++) P.set(x, y, cols[1]);
  let x = -4;
  while (x < W + 4) {
    const w = tw[0] + Math.floor(r() * (tw[1] - tw[0] + 1)), hh = Math.round(w * (1.3 + r() * 0.7)), y0 = ry(x) - 1;
    for (let dy = 0; dy <= hh; dy++) {
      const half = Math.round(((hh - dy) / hh) * (w / 2) + (dy < hh * 0.6 && h2(x, dy, seed) > 0.75 ? 1 : 0));
      for (let dx = -half; dx <= half; dx++) P.set(x + dx, y0 + dy, dx < 0 ? cols[0] : dx === 0 ? cols[1] : cols[2]);
      if (hl && dx0(dy, hh)) P.set(x - half, y0 + dy, hl);
    }
    // the shadow side of each crown runs down into the body as a darker column
    for (let dy = 1; dy < 3 + Math.floor(r() * 4); dy++) P.set(x + 1, y0 - dy, cols[2]);
    x += Math.max(2, w - 1 + Math.floor(r() * 2));
  }
}
const dx0 = (dy: number, hh: number) => dy > hh * 0.35 && dy < hh * 0.8;

function mistBand(P: Pix, W: number, y0: number, y1: number) {
  // flat stepped mist, thickest at the bottom of the band
  for (let y = y0; y <= y1; y++) { const t = (y - y0) / Math.max(1, y1 - y0), a = t < 0.34 ? 0.55 : t < 0.67 ? 0.35 : 0.18; for (let x = 0; x < W; x++) P.blend(x, y, C.mist, a); }
}

/* ---------- sprites: conifers ---------- */
export type Sprite = { p: Pix; ox: number }; // ox: trunk column within the sprite

export function conifer(kind: 'deodar' | 'bluepine' | 'spruce' | 'fir', hgt: number, seed: number): Sprite {
  const r = rng(seed), c = CONIFER[kind];
  const spec = { deodar: [0.34, 6, 0.18, 0.95], bluepine: [0.29, 6, 0.17, 1.05], spruce: [0.25, 8, 0.12, 0.85], fir: [0.15, 9, 0.08, 0.9] }[kind];
  const [wk, nk, droopK, thickK] = spec;
  const maxHalf = Math.ceil(hgt * wk) + 3, pad = 4, W = maxHalf * 2 + 1 + pad * 2, H = hgt + 3, ox = maxHalf + pad;
  const m = new Pix(W, H), shade = new Int8Array(W * H).fill(-1);
  // later (higher) whorls paint over lower ones, so every tier's dark underside shows over the tier below
  const put = (x: number, y: number, s: number) => { if (x < 0 || y < 0 || x >= W || y >= H) return; shade[y * W + x] = s; };
  const N = nk + Math.floor(r() * 2), y0 = Math.round(hgt * (kind === 'bluepine' ? 0.12 : 0.2)), y1 = hgt - 2, step = (y1 - y0) / N;
  const lean = (r() - 0.5) * 2;
  for (let j = 0; j < N; j++) {
    const f = j / (N - 1);
    for (const sgn of [-1, 1]) {
      if (j > 0 && j < N - 1 && r() < 0.07) continue; // a missing branch: a gap in the silhouette
      const L = Math.max(2, (hgt * wk * (1 - f) ** 0.95 + 1.5) * (0.72 + r() * 0.5));
      const yb = y0 + j * step + (sgn > 0 ? step * (0.3 + r() * 0.3) : r() * step * 0.2);
      const thick = Math.max(2, step * thickK * (0.9 + r() * 0.35)), droop = step * droopK * 2.2 + L * droopK * 0.35;
      const tx = ox + Math.round(lean * f);
      for (let d = 0; d <= L; d++) {
        const u = d / L, lift = Math.sin(Math.PI * Math.min(1, u * 1.3)) * thick * 0.25;
        const top = yb + thick * (1 - 0.5 * u) + lift - droop * u * u + (h2(d, j * 2 + (sgn > 0 ? 1 : 0), seed) > 0.7 ? 1 : 0);
        const bot = yb - droop * u * u + thick * 0.15 * u;
        for (let y = Math.floor(bot); y <= Math.ceil(top); y++) {
          const rel = (y - bot) / Math.max(1, top - bot);
          // shade by height within the branch: lit top, mid, dark underside; the light side one step brighter
          let s = rel > 0.78 ? 4 : rel > 0.5 ? 3 : rel > 0.22 ? 2 : 1;
          if (sgn < 0 && rel > 0.5) s += 1; if (sgn > 0 && s > 1) s -= 0.5 > h2(d, y, seed) ? 1 : 0;
          // needle clusters: two-pixel flecks one step lighter or darker
          const fl = h2((tx + sgn * d) >> 1, y, seed + 7); if (fl > 0.88) s += 1; else if (fl < 0.08) s -= 1;
          put(tx + sgn * d, y, Math.max(1, Math.min(5, s)));
        }
        // spruce: curtains of branchlets hang under the branch
        if (kind === 'spruce' && d > 1 && d % 2 === 0 && u < 0.9) for (let k = 1; k <= 1 + (h2(d, j, seed) * 3 | 0); k++) { const xx = tx + sgn * d, yy = Math.floor(bot) - k; if (xx >= 0 && yy >= 0 && shade[yy * W + xx] < 0) put(xx, yy, 1); }
      }
    }
  }
  // the leader; a deodar's nods to one side
  for (let y = y1 - 2; y < hgt; y++) { const k = (y - y1 + 2) / (hgt - y1 + 2), x = ox + Math.round(lean) + (kind === 'deodar' && k > 0.6 ? 1 : 0); put(x, y, k > 0.5 ? 4 : 3); if (k < 0.5) put(x + 1, y, 2); }
  // outline: dark below and to the right of the crown, light pixels stay on top edges
  const out = new Uint8Array(W * H), fo = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && shade[y * W + x] >= 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (fo(x, y)) continue;
    if (fo(x, y + 1) || fo(x - 1, y)) out[y * W + x] = 1; // below the crown or to its right: darkest
    else if (fo(x, y - 1) || fo(x + 1, y)) out[y * W + x] = 2; // above or to its left: one step up
  }
  // trunk: shows between whorls, lit on the left
  const tw = hgt > 60 ? 3 : 2;
  for (let y = 0; y < y1; y++) for (let k = 0; k < tw; k++) { const x = ox + Math.round(lean * (y / hgt)) + k - (tw >> 1); if (shade[y * W + x] < 0) m.set(x, y, k === 0 ? hexB[2] : k === tw - 1 ? hexB[0] : hexB[1]); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = shade[y * W + x]; if (s >= 0) m.set(x, y, c[s]); else if (out[y * W + x] && y > 0) m.set(x, y, c[out[y * W + x] === 1 ? 0 : 1]); }
  return { p: m, ox };
}
const hexB = C.bark.slice(1) as RGB[];

/* ---------- the scene: the range, then a dense conifer forest down to the bottom edge ---------- */
export function paintScene(W: number, H: number) {
  const P = new Pix(W, H), mb = Math.round(H * 0.3);
  paintFarRange(P, W, mb, Math.round(H * 0.8), 5);
  const PEAKS = W < 120 ? [[0.12, 0.62], [0.42, 0.78], [0.72, 1], [0.98, 0.6]] : [[0.05, 0.55], [0.17, 0.74], [0.3, 0.58], [0.43, 0.7], [0.58, 1], [0.71, 0.66], [0.84, 0.8], [0.96, 0.58]];
  const room = H - 2 - mb;
  PEAKS.map(([f, k], i) => ({ f, k, i })).sort((a, b) => b.k - a.k).forEach(({ f, k, i }) => {
    const r = rng(300 + i * 31), top = Math.round(mb + room * k);
    paintPeak(P, { cx: Math.round(f * W + (r() - 0.5) * 10), top, base: mb - 3, sl: 1.1 + r() * 0.4, sr: 1.15 + r() * 0.45, seed: 300 + i * 31, snowT: k > 0.85 ? 0.36 : k > 0.68 ? 0.44 : 0.54, rs: (r() - 0.35) * 0.5 });
  });
  mistBand(P, W, mb - 3, mb + Math.round(H * 0.1));
  // the forest, far to near (trunks left out: at tile size they only read as noise): each row paler and bluer with distance, crowns spaced so the row behind shows
  // between them; under the farthest row a band of its own darkest tone so no page shows through
  const rowsSpec: number[][] = [
    // base, min h, max h, min gap, max gap, haze
    [Math.round(H * 0.3), 0.12, 0.2, 3, 5, 0.58],
    [Math.round(H * 0.2), 0.16, 0.26, 5, 8, 0.36],
    [Math.round(H * 0.08), 0.26, 0.38, 8, 13, 0.16],
    [-Math.round(H * 0.08), 0.42, 0.58, 13, 20, 0],
  ];
  const kinds: ('deodar' | 'bluepine' | 'spruce' | 'fir')[] = ['spruce', 'deodar', 'fir', 'bluepine', 'spruce', 'deodar'];
  rowsSpec.forEach(([yb, h0, h1r, g0, g1, hz], ri) => {
    const r = rng(500 + ri * 13);
    if (ri === 0) for (let x = 0; x < W; x++) for (let y = 0; y <= yb - 2 + Math.round(vn(x / 3, 8) * 3); y++) P.set(x, y, mixc(C.wall[2], C.mist, hz));
    const sc = W < 120 ? 1.35 : 1; // phones: fewer, more widely spaced crowns
    for (let x = -3 - Math.floor(r() * g1); x < W + 6; x += Math.round((g0 + Math.floor(r() * (g1 - g0 + 1))) * sc)) {
      const hgt = Math.max(5, Math.round(H * (h0 + r() * (h1r - h0)))), sp = conifer(kinds[Math.floor(r() * kinds.length)], hgt, 9000 + ri * 500 + x);
      const y0 = yb + Math.floor(r() * 3) - 1;
      for (let y = 0; y < sp.p.h; y++) for (let k = 0; k < sp.p.w; k++) if (sp.p.has(k, y) && sp.p.get(k, y)[0] <= sp.p.get(k, y)[1] + 6) P.set(x - sp.ox + k, y0 + y, hz ? mixc(sp.p.get(k, y), C.mist, hz) : sp.p.get(k, y));
    }
  });
  return P;
}
