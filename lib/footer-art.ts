// The grove footer, painted one pixel at a time. No three.js here: every function writes into a Pix buffer
// (y up, one entry per art pixel) and lib/footer.ts turns each pixel into one tile plus one glyph.
// The page shows through wherever nothing is painted, so the grove floats on white. Everything in it is
// a thing you can name: broadleaf trees with a trunk and forked limbs, bushes, a hill house with a gabled
// roof, flowers on stems, grass tufts and fallen leaves.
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

/* ---------- one mass of leaves: a ragged disc, lit from the upper left ---------- */
function leafMass(P: Pix, cx: number, cy: number, rad: number, cols: RGB[], seed: number, haze = 0, floorY = -1e9) {
  const R = Math.max(2.2, rad);
  for (let y = Math.floor(cy - R - 1); y <= Math.ceil(cy + R + 1); y++) for (let x = Math.floor(cx - R - 1); x <= Math.ceil(cx + R + 1); x++) {
    if (!P.in(x, y) || y < floorY) continue;
    const ux = (x - cx) / R, uy = (y - cy) / R, d = Math.hypot(ux, uy);
    if (d > 1) continue;
    if (d > 0.58 && h2(x, y, seed) < 0.44) continue; // the rim breaks into separate leaves
    const lum = -0.55 * ux + 0.8 * uy;
    let sv = 3.2 + lum * 1.7;
    const fl = h2(x >> 1, y >> 1, seed + 3);
    if (fl > 0.8) sv += 1; else if (fl < 0.24) sv -= 1;
    if (d > 0.82) sv -= uy < -0.1 || ux > 0.35 ? 2 : 0; // dark under the mass and along its right
    P.set(x, y, mixc(cols[Math.max(0, Math.min(5, Math.round(sv)))], LITTER[2], haze));
  }
}

/* ---------- a broadleaf tree: trunk, forked limbs, a dome of leaf masses ---------- */
export function tree(P: Pix, x: number, base: number, h: number, cols: RGB[], seed: number, haze = 0) {
  const r = rng(seed), trunkH = Math.max(3, Math.round(h * (0.24 + r() * 0.1))), lean = (r() - 0.5) * 0.26;
  for (let i = 0; i <= trunkH; i++) {
    const tx = x + lean * i, w = h > 20 ? 2 : 1;
    for (let k = 0; k < w; k++) P.set(tx + k, base + i, mixc(k === 0 ? BRANCH[0] : BRANCH[1], LITTER[2], haze));
  }
  // the crown: masses set round a dome, small ones low and at the sides, the big ones on top
  const tx0 = x + lean * trunkH, ty0 = base + trunkH;
  const R = h * (0.36 + r() * 0.08), cx = tx0 + lean * 3, cy = ty0 + R * 0.62;
  const n = 7 + Math.floor(r() * 3), masses: [number, number, number][] = [[cx, cy + R * 0.2, R * 0.44]];
  for (let i = 0; i < n; i++) {
    // right round the crown: the masses low down are smaller and tucked in, so the foot of it is scalloped
    const a = Math.PI * 2 * ((i + 0.5) / n) + (r() - 0.5) * 0.3, down = Math.max(0, -Math.sin(a));
    const rr = R * (0.74 - down * 0.26 + r() * 0.16);
    masses.push([cx + Math.cos(a) * rr, cy + Math.sin(a) * rr * 0.86, R * (0.44 - down * 0.16) * (0.9 + r() * 0.3)]);
  }
  for (const [mx, my] of masses) { // a limb reaches from the top of the trunk into every mass
    const L = Math.hypot(mx - tx0, my - ty0), ang = Math.atan2(my - ty0, mx - tx0);
    for (let d = 0; d < L; d++) P.set(tx0 + Math.cos(ang) * d, ty0 + Math.sin(ang) * d, mixc(BRANCH[d > L * 0.55 ? 1 : 0], LITTER[2], haze));
  }
  masses.forEach(([mx, my, mr], i) => leafMass(P, mx, my, mr, cols, seed + i * 31, haze));
}

/* ---------- a bush: two or three leaf masses sitting on the ground ---------- */
export function bush(P: Pix, x: number, base: number, w: number, h: number, cols: RGB[], seed: number, haze = 0) {
  const r = rng(seed), n = 2 + Math.floor(r() * 2);
  leafMass(P, x, base + h * 0.72, h * 0.78, cols, seed, haze, base);
  for (let i = 0; i < n; i++) {
    const side = i % 2 ? 1 : -1, cx = x + side * w * (0.3 + r() * 0.2), rad = h * (0.46 + r() * 0.2);
    leafMass(P, cx, base + rad * 0.78, rad, cols, seed + i * 17, haze, base);
  }
  for (let i = 0; i < n * 2; i++) P.set(x + (r() - 0.5) * w, base - 1 + Math.round(r()), mixc(cols[1], LITTER[2], haze)); // a dark line of shade at its foot
}

/* ---------- a hill house: clay walls in courses, a gabled roof, a door and two windows ---------- */
export function house(P: Pix, x: number, base: number, w: number, h: number, seed: number, haze = 0) {
  const r = rng(seed), wall = Math.max(4, Math.round(h * 0.62)), roof = Math.max(3, Math.round(h - wall)), half = w / 2;
  const put = (px: number, py: number, c: RGB) => P.set(px, py, mixc(c, LITTER[2], haze));
  for (let y = 0; y <= wall; y++) for (let k = 0; k <= w; k++) {
    let c = k < w * 0.24 ? EARTH[5] : k > w * 0.76 ? EARTH[3] : EARTH[4];
    if (y % 3 === 0) c = EARTH[Math.max(1, (k < w * 0.24 ? 5 : 4) - 1)]; // the courses of clay
    if (h2(k, y, seed) > 0.9) c = EARTH[5];
    put(x + k, base + y, c);
  }
  const dw = Math.max(2, Math.round(w * 0.16)), dh = Math.max(3, Math.round(wall * 0.62)), dx = Math.round(x + w * 0.3);
  for (let y = 0; y < dh; y++) for (let k = 0; k < dw; k++) put(dx + k, base + y, DARKEN[y === dh - 1 ? 2 : 0]);
  for (let i = 0; i < 2; i++) {
    const wx = Math.round(x + w * (0.6 + i * 0.22)), wy = Math.round(base + wall * 0.45);
    for (let y = 0; y < 2; y++) for (let k = 0; k < 2; k++) put(wx + k, wy + y, DARKEN[1]);
  }
  for (let j = 0; j <= roof; j++) {
    const spread = (half + 2) * (1 - j / (roof + 0.6));
    for (let k = -Math.round(spread); k <= Math.round(spread); k++) put(x + half + k, base + wall + j, j === roof || k === -Math.round(spread) ? DARKEN[0] : k < 0 ? EARTH[1] : k > spread * 0.5 ? DARKEN[0] : DARKEN[2]);
  }
  for (let k = -Math.round(half + 2); k <= Math.round(half + 2); k++) { put(x + half + k, base + wall, DARKEN[0]); if (k > -half && k < half) put(x + half + k, base + wall - 1, EARTH[2]); } // the eave line and its shadow on the wall
  const cx = Math.round(x + w * (0.66 + r() * 0.12)); // chimney
  for (let j = 0; j < 3; j++) for (let k = 0; k < 2; k++) put(cx + k, base + wall + roof - 1 + j, k ? DARKEN[1] : EARTH[2]);
}

/* ---------- a flower on a stem, and a tuft of grass ---------- */
export function flower(P: Pix, x: number, base: number, h: number, head: RGB, seed: number) {
  for (let i = 0; i < h; i++) P.set(x, base + i, LEAF.olive[1]);
  const t = base + h, pale = mixc(head, [255, 255, 255], 0.4), deep = mixc(head, [0, 0, 0], 0.2);
  P.set(x, t, head); P.set(x, t + 1, pale); P.set(x - 1, t, pale); P.set(x + 1, t, pale);
  P.set(x - 1, t + 1, deep); P.set(x + 1, t + 1, deep); P.set(x, t + 2, pale);
  P.set(x - 1, t - 1, LEAF.olive[1]); P.set(x + 1, t - 1, LEAF.olive[2]); // two leaves on the stem
}
export function tuft(P: Pix, x: number, base: number, cols: RGB[], seed: number, haze = 0) {
  const r = rng(seed);
  for (let i = 0; i < 2 + Math.floor(r() * 3); i++) {
    const bx = x + i - 1, hh = 1 + Math.floor(r() * 3);
    for (let y = 0; y < hh; y++) P.set(bx, base + y, mixc(cols[y === hh - 1 ? 3 : 2], LITTER[2], haze));
  }
}

/* ---------- the scene: a grove on the white of the page ---------- */
// Everything is placed along the band by its own width, with a gap after it, so no two things merge
// into one blob: a far row of small pale trees and bushes, a near row of full trees, bushes and the odd
// hill house, flowers and grass at their feet, and the nearest bushes cut off by the bottom edge.
export function paintScene(W: number, H: number) {
  const P = new Pix(W, H);
  const narrow = W < 120;
  const kinds = [LEAF.oak, LEAF.maple, LEAF.olive];
  const farY = Math.round(H * 0.5), nearY = Math.round(H * 0.12);
  const S = narrow ? 0.62 : 1; // phones hold the same grove, at two thirds the size, so whole trees fit

  // the far row: small and hazy, filling the top of the band between the near crowns
  const br = rng(91);
  for (let x = -10; x < W + 12;) {
    const cols = kinds[Math.floor(br() * kinds.length)], k = br();
    if (k < 0.45) { const hh = H * S * (0.19 + br() * 0.1); tree(P, x + hh * 0.4, farY, hh, cols, 100 + x * 7, 0.4); x += hh * 0.9 + H * S * (0.1 + br() * 0.14); }
    else { const w = H * S * (0.1 + br() * 0.06), hh = H * S * (0.08 + br() * 0.05); bush(P, x + w, farY, w, hh, cols, 200 + x * 5, 0.4); x += w * 2.4 + H * S * (0.08 + br() * 0.12); }
  }

  // the near row: full trees, bushes, a hill house now and then
  const fr = rng(17);
  let sinceHouse = 2;
  for (let x = -12; x < W + 14;) {
    const cols = kinds[Math.floor(fr() * kinds.length)], k = fr();
    let w: number;
    if (sinceHouse >= 4 || (sinceHouse > 2 && k < 0.3)) {
      w = H * S * (0.34 + fr() * 0.12); house(P, x, nearY, w, H * S * (0.42 + fr() * 0.12), 400 + x * 3); sinceHouse = 0;
      if (fr() < 0.5) { const w2 = w * 0.62; house(P, x + w + 2, nearY, w2, H * S * (0.3 + fr() * 0.06), 460 + x * 5); w += w2 + 2; } // a second roof beside it
    }
    else if (k < 0.68) { const hh = H * S * (0.5 + fr() * 0.3); w = hh * 0.78; tree(P, x + w / 2, nearY, hh, cols, 500 + x * 11); sinceHouse++; }
    else { w = H * S * (0.2 + fr() * 0.1); bush(P, x + w / 2, nearY, w * 0.6, H * S * (0.15 + fr() * 0.08), cols, 600 + x * 13); sinceHouse++; }
    const gap = H * S * (0.1 + fr() * 0.18);
    if (fr() < 0.6) tuft(P, x + w + gap * 0.4, nearY, cols, 700 + x);
    if (fr() < 0.75) flower(P, x + w + gap * 0.6, nearY, 3 + Math.floor(fr() * 4), fr() < 0.25 ? ACCENT.cool : fr() < 0.7 ? ACCENT.warm : ACCENT.warmLight, 800 + x);
    x += w + gap;
  }

  // the nearest bushes, cut off by the bottom edge of the page
  const nr = rng(53);
  for (let x = -6; x < W + 10;) {
    const w = H * S * (0.16 + nr() * 0.1);
    if (nr() < 0.8) bush(P, x + w, -Math.round(H * S * (0.03 + nr() * 0.06)), w, H * S * (0.18 + nr() * 0.1), kinds[Math.floor(nr() * kinds.length)], 900 + x * 19);
    x += w * 2 + H * S * (0.1 + nr() * 0.22);
  }

  // fallen leaves along the foot of the grove
  const lr = rng(5);
  for (let i = 0; i < Math.round(W * 0.5); i++) {
    const x = Math.floor(lr() * W), y = nearY - 1 + Math.floor(lr() * lr() * 4);
    if (!P.has(x, y)) P.set(x, y, LITTER[Math.floor(lr() * 3)]);
  }
  return P;
}
