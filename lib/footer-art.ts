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

/* ---------- meadow, path ---------- */
function paintMeadow(P: Pix, W: number, top: number, seed: number) {
  for (let y = 0; y <= top; y++) {
    const d = y / top; // 0 near, 1 far
    for (let x = 0; x < W; x++) {
      // broad sunlit patches and darker hollows, then fine clusters
      const patch = vn2(x / 26, y / 7, seed), fine = h2(x >> 1, y, seed + 1);
      let i = Math.round(1 + d * 2.6 + (patch - 0.5) * 1.6);
      if (fine > 0.86) i += 1; else if (fine < 0.1) i -= 1;
      P.set(x, y, C.meadow[Math.max(0, Math.min(5, i))]);
    }
  }
  // grass tufts: bigger and darker near the front
  const r = rng(seed + 9);
  for (let n = 0; n < W * top * 0.035; n++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * top), d = y / top, hgt = d < 0.35 ? 3 : d < 0.7 ? 2 : 1;
    const base = Math.round(1 + d * 2.6);
    for (let k = 0; k < hgt; k++) { P.set(x - 1, y + k, C.meadow[Math.max(0, base - 1)]); P.set(x + 1, y + k, C.meadow[Math.max(0, base - 1)]); }
    P.set(x, y + hgt, C.meadow[Math.min(5, base + 2)]);
  }
}

export function paintPath(P: Pix, pts: number[][], w0: number, w1: number, seed: number) {
  const r = rng(seed);
  for (let i = 0; i < pts.length - 1; i++) {
    const [ax, ay] = pts[i], [bx, by] = pts[i + 1], n = Math.max(1, Math.ceil(Math.max(Math.abs(ay - by), Math.abs(ax - bx))));
    for (let k = 0; k <= n; k++) {
      const t = k / n, x = ax + (bx - ax) * t, y = Math.round(ay + (by - ay) * t), w = w1 + (w0 - w1) * (y / Math.max(1, pts[0][1]));
      const half = Math.max(1, Math.round(w / 2));
      for (let dx = -half - 1; dx <= half + 1; dx++) {
        const edge = Math.abs(dx) > half - 1, c = Math.abs(dx) > half ? C.path[0] : edge ? C.path[1] : h2(Math.round(x) + dx, y, seed) > 0.8 ? C.path[3] : C.path[2];
        P.set(Math.round(x) + dx, y, c);
      }
      if (r() < 0.25) P.set(Math.round(x + (r() - 0.5) * w), y, C.pebble);
    }
  }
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
          // volume, as in pen and ink: denser and darker at the centre by the trunk, lighter toward the tips
          if (u < 0.3) s -= 1; else if (u > 0.78 && rel > 0.3) s += 1;
          put(tx + sgn * d, y, Math.max(1, Math.min(5, s)));
        }
        // needle strokes break the edge: short spikes off the top and out past the tip, in a light tone
        if (u > 0.25 && h2(d, j * 3 + (sgn > 0 ? 1 : 0), seed + 21) > 0.62) put(tx + sgn * d, Math.ceil(top) + 1, 4);
        if (d === Math.floor(L)) { put(tx + sgn * (d + 1), Math.round(bot + (top - bot) * 0.5), 3); if (h2(j, sgn, seed + 5) > 0.5) put(tx + sgn * (d + 2), Math.round(bot + (top - bot) * 0.35), 3); }
        // spruce: curtains of branchlets hang under the branch
        if (kind === 'spruce' && d > 1 && d % 2 === 0 && u < 0.9) for (let k = 1; k <= 1 + (h2(d, j, seed) * 3 | 0); k++) { const xx = tx + sgn * d, yy = Math.floor(bot) - k; if (xx >= 0 && yy >= 0 && shade[yy * W + xx] < 0) put(xx, yy, 1); }
      }
    }
  }
  // the leader; a deodar's nods to one side
  for (let y = y1 - 2; y < hgt; y++) { const k = (y - y1 + 2) / (hgt - y1 + 2), x = ox + Math.round(lean) + (kind === 'deodar' && k > 0.6 ? 1 : 0); put(x, y, k > 0.5 ? 4 : 3); if (k < 0.5) put(x + 1, y, 2); }
  // no hard outline (pen and ink: never a hard line along foliage). Only a broken shadow under each tier,
  // a mid tone on about half the pixels, so the crown reads against the forest behind and the edge stays soft
  const out = new Uint8Array(W * H), fo = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && shade[y * W + x] >= 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (!fo(x, y) && fo(x, y + 1) && h2(x, y, seed + 9) > 0.45) out[y * W + x] = 1;
  // trunk: shows between whorls, lit on the left
  const tw = hgt > 60 ? 3 : 2;
  for (let y = 0; y < y1; y++) for (let k = 0; k < tw; k++) { const x = ox + Math.round(lean * (y / hgt)) + k - (tw >> 1); if (shade[y * W + x] < 0) m.set(x, y, k === 0 ? hexB[2] : k === tw - 1 ? hexB[0] : hexB[1]); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = shade[y * W + x]; if (s >= 0) m.set(x, y, c[s]); else if (out[y * W + x] && y > 0) m.set(x, y, c[1]); }
  return { p: m, ox };
}
const hexB = C.bark.slice(1) as RGB[];

/* ---------- sprites: broadleaf (walnut) and rhododendron ---------- */
export function broadleaf(kind: 'walnut' | 'rhodo', hgt: number, seed: number): Sprite {
  const r = rng(seed), c = LEAF[kind], R = hgt * (kind === 'rhodo' ? 0.34 : 0.26);
  const pad = 4, W = Math.ceil(R * 2.6) + pad * 2, H = hgt + 3, ox = Math.floor(W / 2);
  const m = new Pix(W, H), shade = new Int8Array(W * H).fill(-1);
  // trunk and two forks
  const trunkTop = Math.round(hgt * (kind === 'rhodo' ? 0.35 : 0.45));
  for (let y = 0; y < trunkTop + 4; y++) { m.set(ox, y, C.bark[2]); m.set(ox + 1, y, C.bark[1]); if (kind === 'walnut' && y < 2) m.set(ox - 1, y, C.bark[1]); }
  // crown: clusters, each a small sphere lit from the upper left
  const n = kind === 'rhodo' ? 7 : 9, blobs: number[][] = [];
  for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2 + r(), d = R * (0.25 + r() * 0.5); blobs.push([ox + Math.cos(a) * d * 1.15, hgt - R * 1.05 + Math.sin(a) * d * 0.8, R * (0.42 + r() * 0.22)]); }
  blobs.push([ox, hgt - R * 0.95, R * 0.6]);
  blobs.sort((a, b) => a[1] - b[1]);
  for (const [bx, by, br] of blobs) for (let y = Math.floor(by - br); y <= Math.ceil(by + br); y++) for (let x = Math.floor(bx - br); x <= Math.ceil(bx + br); x++) {
    const nx = (x - bx) / br, ny = (y - by) / br, dd = nx * nx + ny * ny; if (dd > 1 || x < 0 || y < 0 || x >= W || y >= H) continue;
    const nz = Math.sqrt(1 - dd), l = -nx * 0.55 + ny * 0.6 + nz * 0.58;
    let s = l > 0.85 ? 5 : l > 0.6 ? 4 : l > 0.32 ? 3 : l > 0.05 ? 2 : 1;
    const fl = h2(x >> 1, y, seed); if (fl > 0.9) s = Math.min(5, s + 1); else if (fl < 0.08) s = Math.max(1, s - 1);
    shade[y * W + x] = s;
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const s = shade[y * W + x];
    if (s >= 0) m.set(x, y, c[s]);
    else if ((y + 1 < H && shade[(y + 1) * W + x] >= 0) || (x > 0 && shade[y * W + x - 1] >= 0)) m.set(x, y, c[0]);
  }
  if (kind === 'rhodo') {
    // blossoms: little clusters, mostly on the sunlit side
    for (let i = 0; i < Math.round(R * 1.6); i++) {
      const x = Math.round(ox + (r() - 0.6) * R * 1.8), y = Math.round(hgt - R + (r() - 0.3) * R * 1.4);
      if (shade[y * W + x] < 2) continue;
      m.set(x, y, C.flower[3]); m.set(x + 1, y, C.flower[2]); m.set(x, y + 1, C.flower[4]);
    }
  }
  return { p: m, ox };
}

/* ---------- clouds and smoke ---------- */
export function cloud(w: number, seed: number): Pix {
  const r = rng(seed), h = Math.max(4, Math.round(w * 0.22)), m = new Pix(w, h + 1);
  const bumps = [[0.25, 0.55], [0.5, 0.95], [0.75, 0.6]].map(([f, k]) => [w * (f + (r() - 0.5) * 0.08), h * k]);
  for (let y = 0; y <= h; y++) for (let x = 0; x < w; x++) {
    const inside = y <= 1 ? x > 1 && x < w - 2 : bumps.some(([bx, bh]) => ((x - bx) / (bh * 1.7)) ** 2 + (y / bh) ** 2 < 1);
    if (!inside) continue;
    m.set(x, y, y === 0 ? C.cloud[3] : y === 1 ? C.cloud[2] : y < h * 0.5 ? C.cloud[1] : C.cloud[0]);
  }
  return m;
}
export function puff(): Pix {
  const m = new Pix(5, 5);
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { const d = (x - 2) ** 2 + (y - 2) ** 2; if (d <= 5) m.set(x, y, d > 2 && (x > 2 || y < 2) ? hex('#c3c9d2') : hex('#e6e9ee')); }
  return m;
}

/* ---------- homes ---------- */
// a kath-kuni house: stone courses laced with timber beams, a projecting timber upper floor with a balcony,
// a hipped slate roof with a deep eave that throws a shadow, a stone chimney, flower boxes and warm windows
export function house(P: Pix, E: Pix, x0: number, y0: number, W: number, seed: number) {
  const r = rng(seed);
  const window = (wx: number, wy: number, ww: number, wh: number, box: boolean) => {
    for (let y = 0; y < wh; y++) for (let x = 0; x < ww; x++) {
      const frame = x === 0 || y === 0 || x === ww - 1 || y === wh - 1, mull = x === (ww >> 1) || y === (wh >> 1);
      if (frame) P.set(wx + x, wy + y, C.wood[1]);
      else if (mull) P.set(wx + x, wy + y, C.wood[2]);
      else { P.set(wx + x, wy + y, y > wh / 2 ? C.glass[2] : C.glass[1]); E.set(wx + x, wy + y, C.glass[3]); }
    }
    P.set(wx, wy + wh, C.wood[3]); for (let x = 0; x < ww; x++) P.set(wx + x, wy + wh, x === 0 ? C.wood[4] : C.wood[3]);
    if (box) { for (let x = -1; x <= ww; x++) P.set(wx + x, wy - 1, C.wood[1]); for (let x = -1; x <= ww; x++) P.set(wx + x, wy, h2(x, wy, seed) > 0.5 ? C.flower[3] : h2(x, wy, seed + 1) > 0.5 ? C.flower[2] : C.meadow[3]); }
  };
  // plinth
  for (let x = -1; x <= W; x++) { P.set(x0 + x, y0, C.stone[0]); P.set(x0 + x, y0 + 1, C.stone[1]); }
  // ground floor: two stone rows, then a timber beam, repeated
  const gf = 12;
  for (let y = 2; y < 2 + gf; y++) {
    const course = (y - 2) % 3;
    if (course === 2) { for (let x = 0; x < W; x++) P.set(x0 + x, y0 + y, x === W - 1 ? C.wood[1] : h2(x >> 2, y, seed) > 0.5 ? C.wood[3] : C.wood[2]); continue; }
    let x = -((y >> 1) % 2) * 2;
    while (x < W) {
      const sw = 3 + Math.floor(h2(x, y >> 1, seed) * 3), tone = 2 + Math.floor(h2(x, y >> 1, seed + 3) * 2);
      for (let k = 0; k < sw && x + k < W; k++) {
        if (x + k < 0) continue;
        const c = k === sw - 1 ? C.mortar : course === 1 && k === 0 ? C.stone[4] : course === 1 ? C.stone[tone + 1 > 4 ? 4 : tone + 1] : C.stone[tone];
        P.set(x0 + x + k, y0 + y, x + k === W - 1 ? C.stone[1] : c);
      }
      x += sw;
    }
  }
  // door with a stone step and a lantern
  const dx = x0 + Math.round(W * 0.58), dw = 6, dh = 9;
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) P.set(dx + x, y0 + 2 + y, x === 0 || x === dw - 1 || y === dh - 1 ? C.wood[0] : x % 2 ? C.wood[2] : C.wood[3]);
  P.set(dx + dw - 2, y0 + 6, C.glass[2]);
  for (let x = -1; x <= dw; x++) P.set(dx + x, y0 + 1, C.stone[3]);
  P.set(dx + dw + 1, y0 + 8, C.wood[0]); P.set(dx + dw + 1, y0 + 7, C.glass[3]); E.set(dx + dw + 1, y0 + 7, C.glass[3]); P.set(dx + dw + 1, y0 + 6, C.glass[1]); E.set(dx + dw + 1, y0 + 6, C.glass[2]);
  window(x0 + 4, y0 + 6, 7, 6, true);
  window(x0 + W - 9, y0 + 6, 6, 6, false);
  // upper floor: timber, projecting a pixel each side, posts every four
  const uf0 = y0 + 2 + gf, uf = 10;
  for (let y = 0; y < uf; y++) for (let x = -1; x <= W; x++) {
    const post = (x + 1) % 5 === 0, edge = x === W;
    P.set(x0 + x, uf0 + y, edge ? C.wood[1] : post ? C.wood[1] : y === uf - 1 ? C.wood[1] : (h2(x, y >> 1, seed + 5) > 0.7 ? C.wood[4] : C.wood[3]));
  }
  // floor beam with brackets
  for (let x = -2; x <= W + 1; x++) P.set(x0 + x, uf0, C.wood[0]);
  P.set(x0 - 1, uf0 - 1, C.wood[1]); P.set(x0 + W, uf0 - 1, C.wood[1]);
  window(x0 + 5, uf0 + 3, 7, 6, true);
  window(x0 + W - 12, uf0 + 3, 7, 6, true);
  // roof: hipped slate, tiles staggered, lit on the left, a dark eave line and a cast shadow on the wall
  const rb = uf0 + uf, ov = 5, rh = Math.round(W * 0.34);
  for (let y = 0; y < rh; y++) {
    const inset = Math.round((y / rh) * (W * 0.36 + ov)), L = x0 - ov + inset, R = x0 + W - 1 + ov - inset, row = y >> 1;
    for (let x = L; x <= R; x++) {
      const lx = x - L + (row % 2) * 2, tileEdge = lx % 4 === 3, lit = x < x0 + W * 0.45;
      let i = y % 2 === 1 ? 3 : 2; if (tileEdge) i = 1; if (!lit) i -= 1; if (x === L || x === R) i = 0; if (y === 0) i = 0;
      if (h2(x, row, seed + 8) > 0.92) i = Math.min(4, i + 1);
      P.set(x, rb + y, C.slate[Math.max(0, i)]);
    }
  }
  const rL = x0 - ov + Math.round(W * 0.36 + ov) - 1, rR = x0 + W + ov - Math.round(W * 0.36 + ov);
  for (let x = rL; x <= rR; x++) { P.set(x, rb + rh, C.slate[0]); P.set(x, rb + rh - 1, C.slate[4]); }
  for (let y = 1; y <= 2; y++) for (let x = 0; x < W; x++) if (P.has(x0 + x, rb - y)) P.set(x0 + x, rb - y, mixc(P.get(x0 + x, rb - y), [20, 16, 24], y === 1 ? 0.45 : 0.25));
  // chimney
  const cx = x0 + 4, ct = rb + rh + 3;
  for (let y = rb + Math.round(rh * 0.3); y <= ct; y++) for (let x = 0; x < 4; x++) P.set(cx + x, y, x === 3 ? C.stone[1] : (y + (x >> 1)) % 3 === 0 ? C.mortar : C.stone[3 - (x === 0 ? 0 : 1)]);
  for (let x = -1; x < 5; x++) P.set(cx + x, ct + 1, C.slate[1]);
  void r;
  return [cx + 2, ct + 2];
}

export function hut(P: Pix, E: Pix, x0: number, y0: number, W: number, seed: number) {
  const hh = 9;
  for (let y = 0; y < hh; y++) {
    let x = -((y >> 1) % 2) * 2;
    while (x < W) { const sw = 3 + Math.floor(h2(x, y >> 1, seed) * 2), tone = 1 + Math.floor(h2(x, y >> 1, seed + 3) * 3);
      for (let k = 0; k < sw && x + k < W; k++) if (x + k >= 0) P.set(x0 + x + k, y0 + y, x + k === W - 1 ? C.stone[0] : k === sw - 1 || y % 2 === 1 && k === 0 ? C.mortar : C.stone[tone]);
      x += sw; }
  }
  const dx = x0 + Math.round(W * 0.55);
  for (let y = 0; y < 6; y++) for (let x = 0; x < 4; x++) P.set(dx + x, y0 + y, x === 0 || x === 3 || y === 5 ? C.wood[0] : C.wood[2]);
  for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { const fr = x === 0 || y === 0 || x === 3 || y === 3; P.set(x0 + 3 + x, y0 + 3 + y, fr ? C.wood[1] : C.glass[2]); if (!fr) E.set(x0 + 3 + x, y0 + 3 + y, C.glass[3]); }
  const rb = y0 + hh, ov = 3, rh = 7;
  for (let y = 0; y < rh; y++) { const inset = Math.round((y / rh) * (W * 0.35 + ov)), L = x0 - ov + inset, R = x0 + W - 1 + ov - inset;
    for (let x = L; x <= R; x++) { let i = y % 2 ? 3 : 2; if ((x - L + (y >> 1) * 2) % 4 === 3) i = 1; if (x > x0 + W * 0.5) i -= 1; if (x === L || x === R || y === 0) i = 0; P.set(x, rb + y, C.slate[i]); } }
  for (let x = 0; x < W; x++) P.set(x0 + x, rb - 1, mixc(P.get(x0 + x, rb - 1), [20, 16, 24], 0.4));
  // woodpile: log ends under a lean-to
  const wx = x0 + W + 1;
  for (let row = 0; row < 3; row++) for (let i = 0; i < 4 - row; i++) { const lx = wx + i * 2 + row, ly = y0 + row * 2; P.set(lx, ly, C.wood[3]); P.set(lx + 1, ly, C.wood[2]); P.set(lx, ly + 1, hex('#d0a46e')); P.set(lx + 1, ly + 1, C.wood[3]); }
  for (let x = -1; x < 9; x++) P.set(wx + x, y0 + 6 + (x > 6 ? 0 : 1), C.slate[1]);
  return [x0 + 3, rb + rh];
}

export function bush(P: Pix, cx: number, by: number, rr: number, flowers: boolean, seed: number) {
  const r = rng(seed), c = LEAF.rhodo;
  for (let y = by; y <= by + rr * 1.4; y++) for (let x = Math.floor(cx - rr * 1.5); x <= cx + rr * 1.5; x++) {
    const nx = (x - cx) / (rr * 1.5), ny = (y - by) / (rr * 1.4); if (nx * nx + ny * ny > 1 || h2(x, y, seed) > 0.93 && ny > 0.6) continue;
    const l = -nx * 0.6 + ny * 0.8; P.set(x, y, c[l > 0.55 ? 5 : l > 0.2 ? 4 : l > -0.2 ? 3 : 2]);
  }
  if (flowers) for (let i = 0; i < rr * 2.5; i++) { const x = Math.round(cx + (r() - 0.55) * rr * 2.4), y = Math.round(by + 1 + r() * rr * 1.2); if (P.has(x, y)) { P.set(x, y, C.flower[r() < 0.5 ? 2 : 3]); if (r() < 0.4) P.set(x + 1, y, C.flower[4]); } }
}

export function boulder(P: Pix, cx: number, by: number, rw: number, rh: number, seed: number) {
  for (let y = by; y <= by + rh * 2; y++) for (let x = Math.floor(cx - rw); x <= Math.ceil(cx + rw); x++) {
    const nx = (x - cx) / rw, ny = (y - by - rh) / rh; const dd = nx * nx + ny * ny; if (dd > 1 || y < by) continue;
    const nz = Math.sqrt(1 - dd), l = -nx * 0.5 + ny * 0.6 + nz * 0.62;
    let i = l > 0.95 ? 4 : l > 0.7 ? 3 : l > 0.42 ? 2 : l > 0.15 ? 1 : 0;
    if (h2(x >> 1, y, seed) > 0.85) i = Math.max(0, i - 1);
    let c = C.boulder[i];
    if (ny > 0.35 && vn2(x / 2.5, y / 2, seed) > 0.55) c = C.moss[i > 2 ? 2 : 1];
    if (dd > 0.8 && (nx > 0.2 || ny < -0.2)) c = C.boulder[0];
    P.set(x, y, c);
  }
  // grass tucked around the foot
  for (let x = Math.floor(cx - rw - 1); x <= cx + rw + 1; x++) if (h2(x, by, seed) > 0.4) { P.set(x, by, C.meadow[1]); if (h2(x, by, seed + 2) > 0.6) P.set(x, by + 1, C.meadow[3]); }
}

export function tuft(P: Pix, x: number, y: number, w: number, seed: number) {
  for (let k = -w; k <= w; k++) { const hh = 1 + Math.floor(h2(x + k, y, seed) * 3); for (let j = 0; j < hh; j++) P.set(x + k, y + j, j === hh - 1 ? C.meadow[4] : C.meadow[2]); }
}

export function flowers(P: Pix, W: number, top: number, seed: number) {
  const r = rng(seed);
  for (let n = 0; n < W * 0.25; n++) {
    const x = Math.floor(r() * W), y = Math.floor(r() * top * 0.85), k = r(), c = k < 0.55 ? C.flower[0] : k < 0.8 ? C.flower[1] : C.flower[4];
    P.set(x, y, c); if (y < top * 0.4 && r() < 0.5) { P.set(x + 1, y + 1, c); P.set(x, y - 1, C.meadow[1]); }
  }
}

export function stars(P: Pix, W: number, H: number, from: number, seed: number) {
  const r = rng(seed);
  for (let n = 0; n < W / 9; n++) { const x = Math.floor(r() * W), y = from + Math.floor(r() * (H - from)); P.set(x, y, [235, 240, 255]); if (r() < 0.08) { P.set(x + 1, y, [160, 170, 210]); P.set(x - 1, y, [160, 170, 210]); P.set(x, y + 1, [160, 170, 210]); P.set(x, y - 1, [160, 170, 210]); } }
}

/* ---------- the cabin: one cozy log cabin in three-quarter view ----------
   A gable end faces us, the long side recedes to the right (oblique depth, k rows up per column).
   Logs: light top, dark underside, notched log ends at the corners; a stone foundation; a slate roof
   with snow along the ridge; a stone chimney; warm windows, a plank door and a lantern (E is the glow layer). */
export function cabin(P: Pix, E: Pix, x0: number, y0: number, s = 1) {
  const FW = Math.round(22 * s), WH = Math.round(15 * s), SW = Math.round(26 * s), GH = Math.round(FW * 0.5), ov = Math.max(2, Math.round(3 * s)), k = 0.42;
  const logEnd = hex('#d4a872'), logRing = hex('#9c6a3e'), found = 3;
  const logs = (y: number, side: boolean) => { const r = y - found; const lit = (r & 1) === 1; return C.wood[(lit ? 3 : 2) - (side ? 1 : 0)]; };
  const stone = (x: number, y: number, side: boolean) => { const t = h2((x + (y & 1) * 2) >> 2, y, 77) > 0.5 ? 3 : 2; return (x + (y & 1) * 2) % 4 === 3 ? C.mortar : C.stone[t - (side ? 1 : 0)]; };
  const glass = (x: number, y: number, ww: number, wh: number, fx: number, fy: number) => {
    const fr = fx === 0 || fy === 0 || fx === ww - 1 || fy === wh - 1, mull = fx === (ww >> 1) || fy === (wh >> 1);
    if (fr) P.set(x, y, C.wood[1]); else if (mull) P.set(x, y, C.wood[2]); else { P.set(x, y, fy > wh / 2 ? C.glass[2] : C.glass[1]); E.set(x, y, C.glass[3]); }
  };
  // the long side wall, receding (one step darker: it faces away from the light)
  for (let d = 0; d < SW; d++) {
    const x = x0 + FW + d, dy = Math.round(d * k);
    for (let y = 0; y < WH; y++) {
      let c = y < found ? stone(d, y, true) : logs(y, true);
      if (d === SW - 1) c = C.wood[0];
      P.set(x, y0 + dy + y, c);
    }
    // two windows along the side
    for (const [a, b] of [[4, 9], [14, 19]]) if (d >= a && d < b) for (let y = 6; y < 11; y++) glass(x, y0 + dy + y, b - a, 5, d - a, y - 6);
  }
  // the gable end: foundation, logs with notched log ends at both corners
  for (let x = 0; x < FW; x++) for (let y = 0; y < WH; y++) {
    let c = y < found ? stone(x, y, false) : logs(y, false);
    if (y >= found && (x === 0 || x === FW - 1)) c = ((y - found) & 1) ? logEnd : logRing;
    P.set(x0 + x, y0 + y, c);
  }
  // door, step and lantern
  const dx = x0 + Math.round(FW * 0.56), dw = 5, dh = 8;
  for (let y = 0; y < dh; y++) for (let x = 0; x < dw; x++) P.set(dx + x, y0 + found + y, x === 0 || x === dw - 1 || y === dh - 1 ? C.wood[0] : x % 2 ? C.wood[1] : C.wood[2]);
  P.set(dx + dw - 2, y0 + found + 3, C.glass[2]);
  for (let x = -1; x <= dw; x++) P.set(dx + x, y0 + found - 1, C.stone[4]);
  const lx = dx - 2; P.set(lx, y0 + found + 7, C.wood[0]); P.set(lx, y0 + found + 6, C.glass[3]); E.set(lx, y0 + found + 6, C.glass[3]); P.set(lx, y0 + found + 5, C.glass[1]); E.set(lx, y0 + found + 5, C.glass[2]);
  // front window
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) glass(x0 + 3 + x, y0 + 7 + y, 5, 5, x, y);
  // gable triangle: vertical boards, a small glowing attic window
  const ax = x0 + (FW - 1) / 2;
  for (let y = 0; y < GH; y++) { const half = ((FW - 1) / 2) * (1 - y / GH); for (let x = Math.ceil(ax - half); x <= Math.floor(ax + half); x++) P.set(x, y0 + WH + y, (x - x0) % 2 ? C.wood[1] : C.wood[2]); }
  for (let y = 0; y < 3; y++) for (let x = 0; x < 3; x++) { const X = Math.round(ax) - 1 + x, Y = y0 + WH + 3 + y; if (x === 1 && y === 1) { P.set(X, Y, C.glass[2]); E.set(X, Y, C.glass[3]); } else P.set(X, Y, C.wood[0]); }
  // the roof plane over the long side: shingles of slate in rows parallel to the ridge, snow along the ridge
  const apx = ax, apy = y0 + WH + GH, ex = x0 + FW - 1 + ov, ey = y0 + WH - 2;
  const len = Math.hypot(ex - apx, apy - ey), n = Math.ceil(len * 2);
  for (let i = 0; i <= n; i++) {
    const u = i / n, bx = apx + (ex - apx) * u, by = apy + (ey - apy) * u, row = Math.floor(u * len / 2);
    for (let v = 0; v <= SW + ov; v++) {
      const X = Math.round(bx + v), Y = Math.round(by + v * k);
      const snow = u < 0.3 + (h2(v, 3, 91) - 0.5) * 0.12 || (u > 0.93 && h2(v, 5, 92) > 0.6);
      let c = snow ? (u < 0.12 ? C.snow[0] : C.snow[1]) : ((Math.floor(v + row * 1.5) % 3 === 0) ? C.slate[1] : (Math.floor(u * len) % 2 ? C.slate[3] : C.slate[2]));
      if (v === 0 || u > 0.97) c = snow ? C.snow[2] : C.slate[0];
      P.set(X, Y, c);
    }
  }
  // the gable's front edge: bargeboards along both slopes, snow-capped, overhanging the wall
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    for (const side of [-1, 1]) {
      const X = Math.round(apx + side * ((ex - apx) * u)), Y = Math.round(apy + (ey - apy) * u);
      P.set(X, Y, C.slate[0]); P.set(X, Y - 1, C.wood[1]); P.set(X, Y + 1, C.snow[1]);
    }
  }
  // the chimney: stone, rising through the roof at the back
  const cv = Math.round(SW * 0.72), cu = 0.32, cxb = Math.round(apx + (ex - apx) * cu + cv), cyb = Math.round(apy + (ey - apy) * cu + cv * k);
  const ctop = Math.round(apy + cv * k) + 5;
  for (let y = cyb - 2; y <= ctop; y++) for (let x = 0; x < 4; x++) P.set(cxb + x, y, x === 3 ? C.stone[1] : (y + (x >> 1)) % 3 === 0 ? C.mortar : C.stone[x === 0 ? 4 : 3]);
  for (let x = -1; x < 5; x++) { P.set(cxb + x, ctop + 1, C.slate[1]); P.set(cxb + x, ctop + 2, C.snow[1]); }
  // a little cleared ground around the foot
  // a ragged strip of grass along the foot of both walls, thinning out at the ends
  for (let x = x0 - 5; x < x0 + FW + SW + 4; x++) {
    const d = Math.max(0, x - x0 - FW), foot = y0 + Math.round(Math.min(d, SW) * k), edge = Math.min(x - x0 + 5, x0 + FW + SW + 4 - x);
    const depth = Math.min(3, edge) + (h2(x, 1, 93) > 0.5 ? 1 : 0);
    for (let y = foot - depth; y < foot; y++) if (!P.has(x, y)) P.set(x, y, h2(x, y, 94) > 0.75 ? C.meadow[2] : C.meadow[0]);
    if (edge > 1 && h2(x, 2, 95) > 0.55) P.set(x, foot, C.meadow[1]);
  }
  return [cxb + 2, ctop + 3];
}

/* ---------- the whole background, back to front ---------- */
export function paintBackground(W: number, H: number, gt: number) {
  const P = new Pix(W, H), mb = gt + Math.round(H * 0.2);
  paintFarRange(P, W, mb, Math.round(H * 0.76), 5);
  // a phone gets fewer, bigger peaks; a wide screen the whole range
  const PEAKS = W < 320 ? [[0.12, 0.62], [0.4, 0.78], [0.7, 1], [0.97, 0.58]] : [[0.05, 0.55], [0.17, 0.74], [0.3, 0.58], [0.43, 0.7], [0.58, 1], [0.71, 0.66], [0.84, 0.8], [0.96, 0.58]];
  const room = H - 3 - mb;
  PEAKS.map(([f, k], i) => ({ f, k, i })).sort((a, b) => b.k - a.k).forEach(({ f, k, i }) => {
    const r = rng(300 + i * 31), top = Math.round(mb + room * k);
    paintPeak(P, { cx: Math.round(f * W + (r() - 0.5) * 16), top, base: mb - 4, sl: 1.15 + r() * 0.45, sr: 1.2 + r() * 0.5, seed: 300 + i * 31, snowT: k > 0.85 ? 0.34 : k > 0.68 ? 0.42 : 0.52, rs: (r() - 0.35) * 0.5 });
  });
  mistBand(P, W, mb - 4, mb + Math.round(H * 0.07));
  paintRidge(P, W, gt + Math.round(H * 0.25), H * 0.05, gt, C.ridgeA, [2, 4], 61);
  mistBand(P, W, gt + Math.round(H * 0.14), gt + Math.round(H * 0.22));
  paintRidge(P, W, gt + Math.round(H * 0.17), H * 0.045, gt, C.ridgeB, [3, 5], 67);
  mistBand(P, W, gt + Math.round(H * 0.06), gt + Math.round(H * 0.12));
  paintRidge(P, W, gt + Math.round(H * 0.08), H * 0.03, gt - 2, C.wall.slice(1), [4, 8], 71, C.wall[0]);
  // the forest floor: dark under the trees, so no page shows between trunks
  for (let x = 0; x < W; x++) for (let y = 0; y <= gt + 2; y++) P.set(x, y, h2(x >> 1, y, 82) > 0.85 ? C.wall[2] : C.wall[3]);
  return P;
}

/* fade a sprite toward the valley mist: aerial perspective for far rows */
export function haze(p: Pix, amt: number) {
  if (amt <= 0) return p;
  for (let y = 0; y < p.h; y++) for (let x = 0; x < p.w; x++) if (p.has(x, y)) p.set(x, y, mixc(p.get(x, y), C.mist, amt));
  return p;
}
