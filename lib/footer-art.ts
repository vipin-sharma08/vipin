// The grove footer, painted one pixel at a time. No three.js here: every function writes into a Pix buffer
// (y up, one entry per art pixel) and lib/footer.ts turns each pixel into one tile plus one glyph.
// The page shows through wherever nothing is painted, so the grove floats on white: clumps of broadleaf
// foliage, pale sunlit earth masses, bare branches, scattered litter and a few warm accents.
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
// every ramp: outline, deep shadow, shadow, mid, light, highlight.
// Kept pale on purpose: the tile carries the colour and the glyph sits a step darker on top of it,
// so a light tile with a dark glyph reads as a leaf, a dark tile as a wall of ink.
const LEAF: Record<string, RGB[]> = {
  oak: ramp('#4d7a31', '#6a9545', '#89b063', '#a8c786', '#c6dbad', '#e2edd4'),
  maple: ramp('#55792c', '#739540', '#92b05f', '#b0c883', '#cbdcab', '#e5eed3'),
  olive: ramp('#4a6b33', '#688548', '#879f66', '#a6b98a', '#c5d2b0', '#e2e8d4'),
};
// the sunlit clay mass: warm light, cool shadow, never far from the page
const EARTH = ramp('#8a7a66', '#a89783', '#c2b6a3', '#d7cec0', '#eae5db', '#f7f4ef');
const DARKEN = ramp('#6c5c4a', '#80705d', '#958472'); // the deep pockets inside the mass
const BRANCH = ramp('#5a4738', '#786552', '#95836d', '#b2a28c');
const LITTER = ramp('#cfdcc0', '#e0e7d6', '#ece9e1');
const ACCENT = { warm: hex('#e08a2b'), warmLight: hex('#f2b45f'), cool: hex('#3b7fd4') };

/* ---------- a broadleaf clump: small leaf masses strung along a few branches ---------- */
type Blob = [number, number, number, number]; // x, y, radius, tone bias

export function foliage(P: Pix, cx: number, cy: number, rw: number, rh: number, cols: RGB[], seed: number, haze = 0) {
  const r = rng(seed), k = Math.max(0.35, rw / Math.max(1, rh));
  const blobs: Blob[] = [];
  const arms = 4 + Math.floor(r() * 4);
  // the branches: they fan out and up from the base of the clump, leaves bunched along each one
  for (let i = 0; i < arms; i++) {
    const a = -0.35 + (i / Math.max(1, arms - 1)) * (Math.PI + 0.7) + (r() - 0.5) * 0.35;
    const L = 0.6 + r() * 0.55, tone = (r() - 0.5) * 1.1;
    const bx = cx + Math.cos(a) * rw * 0.18, by = cy - rh * 0.5;
    for (let t = 0.15; t <= L; t += 0.16) {
      const x = bx + Math.cos(a) * rw * t, y = by + Math.sin(a) * rh * t * 1.5 + rh * 0.35;
      blobs.push([x, y, rw * (0.3 - 0.13 * t) * (0.8 + r() * 0.5), tone + (r() - 0.5) * 0.6]);
    }
    if (r() < 0.4) limb(P, bx, by, rw * L * 0.8, a, 1, seed + i * 31);
  }
  blobs.push([cx, cy, rw * 0.34, -0.2]);
  for (const [bx, by, br, tone] of blobs) {
    const x0 = Math.floor(bx - br - 1), x1 = Math.ceil(bx + br + 1), y0 = Math.floor(by - br / k - 1), y1 = Math.ceil(by + br / k + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!P.in(x, y)) continue;
      const ux = (x - bx) / br, uy = ((y - by) * k) / br, d = Math.hypot(ux, uy);
      if (d > 1) continue;
      // ragged edges: whole leaves missing, never single stray pixels
      if (d > 0.62 && vn2(x / 2.4, y / 2.4, seed + 5) < 0.42) continue;
      // light from the upper left, across the leaf mass and across the clump as a whole
      const lum = -0.58 * ux + 0.76 * uy + ((y - cy) / rh) * 0.4 - ((x - cx) / rw) * 0.22;
      let sv = 3.1 + lum * 1.9 + tone;
      const fl = vn2(x / 1.8, y / 1.8, seed + 7);
      if (fl > 0.76) sv += 1; else if (fl < 0.22) sv -= 1;
      const s = Math.max(1, Math.min(5, Math.round(sv)));
      P.set(x, y, mixc(cols[s], LITTER[2], haze));
    }
  }
  outline(P, Math.floor(cx - rw * 1.6), Math.floor(cy - rh * 1.8), Math.ceil(cx + rw * 1.6), Math.ceil(cy + rh * 1.8), cols, haze);
}

/* dark under the clump and on its right, one lit pixel along the top left: the silhouette reads at tile size */
function outline(P: Pix, x0: number, y0: number, x1: number, y1: number, cols: RGB[], haze = 0) {
  const edge: [number, number, number][] = [];
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!P.has(x, y)) continue;
    const dn = !P.has(x, y - 1), rt = !P.has(x + 1, y), up = !P.has(x, y + 1), lf = !P.has(x - 1, y);
    if (dn || rt) edge.push([x, y, 0]); else if (up || lf) edge.push([x, y, 4]);
  }
  for (const [x, y, i] of edge) P.set(x, y, mixc(cols[i], LITTER[2], haze));
}

/* ---------- bare branches: a trunk and a few forks, one pixel wide ---------- */
function limb(P: Pix, x: number, y: number, len: number, ang: number, depth: number, seed: number) {
  const r = rng(seed);
  let px = x, py = y, a = ang;
  for (let i = 0; i < len; i++) {
    a += (r() - 0.5) * 0.14;
    px += Math.cos(a); py += Math.sin(a);
    P.set(px, py, BRANCH[Math.min(3, Math.floor((i / len) * 2.2) + depth)]);
    if (depth < 2 && i > len * 0.35 && r() < 0.14) limb(P, px, py, len * (0.4 + r() * 0.3), a + (r() < 0.5 ? -1 : 1) * (0.5 + r() * 0.5), depth + 1, seed + i * 7);
  }
}

/* ---------- the clay mass: sunlit earth, flat stepped, with hard dark pockets ---------- */
export function mass(P: Pix, cx: number, cy: number, rw: number, rh: number, seed: number) {
  const r = rng(seed), k = Math.max(0.35, rw / Math.max(1, rh));
  const blobs: Blob[] = [[cx, cy, rw * 0.5, 0]];
  for (let i = 0; i < 5 + Math.floor(r() * 4); i++) {
    const a = r() * Math.PI * 2, t = 0.3 + r() * 0.7;
    blobs.push([cx + Math.cos(a) * rw * t, cy + Math.sin(a) * rh * t * 0.9, rw * (0.2 + r() * 0.22), (r() - 0.5) * 0.9]);
  }
  for (const [bx, by, br, tone] of blobs) {
    const x0 = Math.floor(bx - br - 1), x1 = Math.ceil(bx + br + 1), y0 = Math.floor(by - br / k - 1), y1 = Math.ceil(by + br / k + 1);
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      if (!P.in(x, y)) continue;
      const ux = (x - bx) / br, uy = ((y - by) * k) / br, d = Math.hypot(ux, uy);
      if (d > 1) continue;
      if (d > 0.72 && vn2(x / 2.8, y / 2.8, seed + 5) < 0.3) continue; // the edge crumbles away
      const lum = -0.5 * ux + 0.72 * uy + ((y - cy) / rh) * 0.3;
      let sv = 3.6 + lum * 1.7 + tone;
      const fl = vn2(x / 2.1, y / 2.1, seed + 9);
      if (fl > 0.8) sv += 1; else if (fl < 0.2) sv -= 1;
      P.set(x, y, EARTH[Math.max(1, Math.min(5, Math.round(sv)))]);
    }
  }
  // pockets: small, flat, hard edged, the way the shaded hollows read in the drawing
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
    const px = cx + (r() - 0.5) * rw * 1.2, py = cy + (r() - 0.5) * rh * 1.2, pr = rw * (0.06 + r() * 0.08), tone = Math.floor(r() * 3);
    for (let y = Math.floor(py - pr / k - 1); y <= Math.ceil(py + pr / k + 1); y++) for (let x = Math.floor(px - pr - 1); x <= Math.ceil(px + pr + 1); x++) {
      if (!P.has(x, y)) continue;
      const ux = (x - px) / pr, uy = ((y - py) * k) / pr;
      if (ux * ux + uy * uy > 1 + (h2(x, y, seed + 4) - 0.5) * 0.5) continue;
      P.set(x, y, DARKEN[Math.min(2, tone + (h2(x, y, seed + 6) > 0.7 ? 1 : 0))]);
    }
  }
  outline(P, Math.floor(cx - rw * 1.6), Math.floor(cy - rh * 1.8), Math.ceil(cx + rw * 1.6), Math.ceil(cy + rh * 1.8), [DARKEN[0], EARTH[1], EARTH[2], EARTH[3], EARTH[5]]);
}

/* ---------- the scene: a grove on the white of the page ---------- */
export function paintScene(W: number, H: number) {
  const P = new Pix(W, H);
  const narrow = W < 120;
  const kinds = [LEAF.oak, LEAF.maple, LEAF.olive, LEAF.maple, LEAF.olive, LEAF.oak];
  // a stand is a group of two or three clumps; stands sit far apart so the page shows between them
  const pitch = H * (narrow ? 0.42 : 0.41);

  // back: one pale clay mass per two stands, with bare branches rising out of it
  const mr = rng(41);
  for (let x = -pitch; x < W + pitch; x += pitch * (narrow ? 1.9 + mr() * 1.1 : 2.8 + mr() * 1.8)) {
    const cx = x + mr() * pitch * 0.5, cy = H * (0.3 + mr() * 0.18);
    mass(P, cx, cy, H * (0.24 + mr() * 0.12), H * (0.19 + mr() * 0.12), 700 + Math.round(cx) * 3);
    const br = rng(900 + Math.round(cx));
    if (br() < 0.6) for (let b = 0; b < 1 + Math.floor(br() * 2); b++) limb(P, cx + (br() - 0.5) * H * 0.3, cy - H * 0.04, H * (0.1 + br() * 0.08), Math.PI / 2 + (br() < 0.5 ? -1 : 1) * (0.35 + br() * 0.4), 0, 1200 + Math.round(cx) + b * 17);
  }

  // the stands: a tall clump with one or two smaller ones leaning on it, some running off the bottom edge
  const sr = rng(13);
  for (let x = -pitch * 0.6; x < W + pitch; x += pitch * (0.9 + sr() * 0.7)) {
    const base = sr(), cols = kinds[Math.floor(sr() * kinds.length)];
    const cx = x + sr() * pitch * 0.3, cy = H * (base < 0.45 ? 0.08 + sr() * 0.2 : 0.36 + sr() * 0.36);
    const rw = H * (0.17 + sr() * 0.12), rh = H * (0.15 + sr() * 0.1), haze = cy > H * 0.5 ? 0.18 : 0;
    foliage(P, cx, cy, rw, rh, cols, 3000 + Math.round(cx) * 7, haze);
    for (let j = 0; j < 1 + Math.floor(sr() * 2); j++) {
      const a = sr() * Math.PI * 2;
      foliage(P, cx + Math.cos(a) * rw * 1.25, cy + Math.sin(a) * rh * 1.1, rw * (0.5 + sr() * 0.3), rh * (0.5 + sr() * 0.3), cols, 4100 + Math.round(cx) * 11 + j, haze);
    }
  }

  // litter: single pale pixels drifting off the clumps, the dotted texture of the drawing
  const lr = rng(5);
  for (let i = 0; i < Math.round(W * H * 0.05); i++) {
    const x = Math.floor(lr() * W), y = Math.floor(lr() * H);
    if (P.has(x, y)) continue;
    let near = false;
    for (let d = 1; d <= 3 && !near; d++) near = P.has(x + d, y) || P.has(x - d, y) || P.has(x, y + d) || P.has(x, y - d);
    if (near && lr() < 0.35) P.set(x, y, LITTER[Math.floor(lr() * 3)]);
  }

  // accents: a few warm sparks low in the grove, one cool one, the way the drawing marks a flower or two
  const ar = rng(29);
  for (let x = Math.round(pitch); x < W; x += Math.round(pitch * (2.5 + ar() * 2.5))) {
    const ax = x + Math.round(ar() * pitch * 0.5), ay = Math.round(H * (0.14 + ar() * 0.34));
    const c = ar() < 0.22 ? ACCENT.cool : ar() < 0.6 ? ACCENT.warm : ACCENT.warmLight;
    P.set(ax, ay, c); P.set(ax, ay + 1, mixc(c, EARTH[5], 0.45));
  }
  return P;
}
