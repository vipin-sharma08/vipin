// The footer landscape, built the way a pixel landscape artist would: real terrain, lit by one sun.
// A small heightfield renderer ("voxel space"): for each screen column it marches into the scene front to
// back, samples the terrain height, and fills the pixels it newly reveals. So the Himalaya comes out with a
// dominant massif, ridges and saddles, forested foothills and a valley meadow, all from one height function.
// Snow settles where the ground is high and gentle, rock shows on steep faces, forest grows below the
// treeline. Far forest is drawn as cones in the heightfield (serrated ridgelines for free); near trees are the
// pen-and-ink conifer sprites, placed on the ground and scaled by distance. Aerial perspective and valley fog
// come in flat steps, never gradients. Every colour is picked from a small ramp: this is pixel art, not a render.
// The cabin sits in a clearing as the focal point, with a footpath running toward us in perspective.
import { Pix, rng, conifer, haze, cabin, type Sprite, type RGB } from './footer-art';

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ramp = (...h: string[]) => h.map(hex);
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const S = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- gradient noise, fbm and ridged multifractal ---------- */
function noise2(seed: number) {
  const r = rng(seed), perm = Array.from({ length: 256 }, (_, i) => i);
  for (let i = 255; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [perm[i], perm[j]] = [perm[j], perm[i]]; }
  const p = new Uint8Array(512); for (let i = 0; i < 512; i++) p[i] = perm[i & 255];
  const GX = [1, -1, 1, -1, 1.41, -1.41, 0, 0], GY = [1, 1, -1, -1, 0, 0, 1.41, -1.41];
  const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);
  return (x: number, y: number) => {
    const X = Math.floor(x), Y = Math.floor(y), xf = x - X, yf = y - Y, xi = X & 255, yi = Y & 255;
    const a = p[p[xi] + yi] & 7, b = p[p[xi + 1] + yi] & 7, c = p[p[xi] + yi + 1] & 7, d = p[p[xi + 1] + yi + 1] & 7;
    const u = fade(xf), v = fade(yf);
    const n00 = GX[a] * xf + GY[a] * yf, n10 = GX[b] * (xf - 1) + GY[b] * yf, n01 = GX[c] * xf + GY[c] * (yf - 1), n11 = GX[d] * (xf - 1) + GY[d] * (yf - 1);
    const x1 = n00 + u * (n10 - n00), x2 = n01 + u * (n11 - n01);
    return (x1 + v * (x2 - x1)) * 0.75;
  };
}
const N1 = noise2(11), N2 = noise2(29), N3 = noise2(47), N4 = noise2(83);
const fbm = (n: (x: number, y: number) => number, x: number, y: number, o: number) => { let s = 0, a = 1, f = 1, m = 0; for (let i = 0; i < o; i++) { s += a * n(x * f, y * f); m += a; a *= 0.5; f *= 2.03; } return s / m; };
const fbm01 = (n: (x: number, y: number) => number, x: number, y: number, o: number) => fbm(n, x, y, o) * 0.5 + 0.5;
const ridged = (n: (x: number, y: number) => number, x: number, y: number, o: number) => {
  let s = 0, a = 1, f = 1, m = 0, w = 1;
  for (let i = 0; i < o; i++) { let v = 1 - Math.abs(n(x * f, y * f)) * 1.35; v = Math.max(0, v); v *= v; v *= w; w = Math.min(1, v * 1.6); s += v * a; m += a; a *= 0.5; f *= 2.1; }
  return s / m;
};
const h2 = (x: number, y: number, s: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };

/* ---------- palette: four steps per material, lit to shadow ---------- */
const P = {
  snow: ramp('#ffffff', '#e6ebf5', '#c1cae0', '#98a2c2'),
  rock: ramp('#9c97a3', '#7a7486', '#5a566c', '#403e55'),
  alpine: ramp('#9a9b88', '#80826f', '#676958', '#505244'),
  canopy: ramp('#5f9160', '#4a7d52', '#386846', '#285237'),
  floor: ramp('#4a7a45', '#3c6a3c', '#305b33', '#244a29'),
  meadow: ramp('#a3c374', '#88ad5f', '#6f964d', '#577c3d'),
  dirt: ramp('#d5bb8c', '#bb9d6d', '#9a7d55', '#7b6343'),
  haze: hex('#e2e9f3'),
};
const L = (() => { const v = [-0.82, 0.52, -0.3], m = Math.hypot(v[0], v[1], v[2]); return v.map((x) => x / m); })();

export type TreeSpot = { s: Sprite; x: number; y: number; z: number; amp: number; ph: number };
export type Land = { img: Pix; home: Pix; glow: Pix; back: TreeSpot[]; front: TreeSpot[]; chimney: number[] };

// A generator so the page can build it a slice at a time between frames: it never blocks for long.
export function* buildLand(W: number, H: number): Generator<void, Land> {
  const f = H * 1.15, hz = H * 0.66, camH = 26; // focal length, horizon (screen y from the top), eye height
  const proj = (x: number, z: number, h: number) => [W / 2 + (x * f) / z, hz - ((h - camH) * f) / z];
  const worldX = (frac: number, z: number) => ((frac - 0.5) * W * z) / f;

  // the cabin and its clearing; the footpath runs from its door toward us
  const zc = 128, xc = worldX(W < 300 ? 0.3 : 0.36, zc), cabinGround = 6 * fbm(N1, xc / 80, zc / 80, 3);
  const pathX = (z: number) => xc + 5 + 9 * Math.sin((zc - z) / 22);
  // Three ranges, each farther one taller on screen than the one before: forested hills, then rocky
  // snow-capped peaks, then the giants. Every peak is a true pyramid (flat faces, knife-edge aretes, a sharp
  // summit), rotated a little; peaks join by taking the higher of them, so saddles form between them.
  // Positions are fractions of a virtual width so a phone shows the middle of the same composition.
  const Wv = Math.max(W, 380), vx = (frac: number, z: number) => ((frac - 0.5) * Wv * z) / f;
  const RANGES: [number, number[][]][] = [
    [340, [[-0.02, 84], [0.14, 96], [0.3, 76], [0.5, 92], [0.68, 80], [0.85, 98], [1.02, 82]]],
    [520, [[0.04, 186], [0.27, 214], [0.46, 172], [0.72, 220], [0.96, 190]]],
    [780, [[0.03, 312], [0.22, 392], [0.41, 334], [0.62, 446], [0.88, 380]]],
  ];
  const peaks = RANGES.flatMap(([z0, list], ri) => list.flatMap(([fr, hp], i) => {
    const r = rng(500 + ri * 50 + i), z = z0 + (r() - 0.5) * 60, a = (r() - 0.5) * 1.1, w = hp * (0.82 + r() * 0.3);
    const main = { x: vx(fr, z), z, hp, w, c: Math.cos(a), s: Math.sin(a) };
    if (ri === 0) return [main];
    // shoulders on the flanks break the perfect pyramid into a real massif
    const side = r() < 0.5 ? -1 : 1, b = a + (r() - 0.5) * 0.8;
    const sh = { x: main.x + side * w * (0.42 + r() * 0.16), z: z + (r() - 0.3) * w * 0.4, hp: hp * (0.62 + r() * 0.14), w: w * (0.5 + r() * 0.12), c: Math.cos(b), s: Math.sin(b) };
    return r() < 0.55 ? [main, sh, { ...sh, x: main.x - side * w * (0.36 + r() * 0.12), hp: hp * (0.5 + r() * 0.12), w: w * 0.45 }] : [main, sh];
  }));
  const pyramid = (x: number, z: number) => {
    let best = 0;
    for (const p of peaks) {
      const dx = x - p.x, dz = z - p.z; if (Math.abs(dx) > p.w * 1.5 || Math.abs(dz) > p.w * 1.5) continue;
      const u = dx * p.c + dz * p.s, v = -dx * p.s + dz * p.c, t = 1 - (Math.abs(u) / p.w + Math.abs(v) / (p.w * 0.8));
      if (t <= 0) continue;
      const hgt = p.hp * t ** 1.12;
      if (hgt > best) best = hgt;
    }
    // gullies and rock ribs: a little ridged detail, strongest high up
    return best > 0 ? best + best * 0.06 * (ridged(N4, x / 38, z / 38, 3) - 0.4) : 0;
  };

  const ground = (x: number, z: number) => 6 * fbm(N1, x / 80, z / 80, 3);
  function base(x: number, z: number) {
    let h = ground(x, z);
    // forested ridges, one behind another, with real valleys between them for the mist to settle in
    h += S(170, 300, z) * (2 + 12 * ridged(N2, x / 190 + 7, z / 150, 3)); // a low, gently rolling forested valley floor
    if (z > 200) h = Math.max(h, pyramid(x, z));
    const dc = Math.hypot((x - xc) / 30, (z - zc) / 20);
    if (dc < 1.4) h += (cabinGround - h) * S(1.4, 0.7, dc); // the clearing is level
    return h;
  }
  const treeline = (x: number, z: number) => 128 + 22 * fbm(N2, x / 90, z / 90, 2);
  function forest(x: number, z: number, h: number) {
    let d = fbm01(N3, x / 70 + 11, z / 70, 3);
    if (z < 130) { const sxn = 0.5 + (x * f) / (z * W); d -= Math.max(0, 1 - Math.abs(sxn - 0.42) / 0.26) * 0.9; } // the meadow in front opens in the middle
    const dc = Math.hypot((x - xc) / 30, (z - zc) / 20); if (dc < 1.9) d -= (1.9 - dc) * 0.9;
    return d > 0.4 && h < treeline(x, z);
  }
  // far forest: each tree a cone in the heightfield, one per jittered cell
  let lastCone = 0, lastTh = 1, lastForest = false;
  function height(x: number, z: number) {
    const h = base(x, z); lastCone = 0; lastForest = false;
    if (z < 190) { lastForest = forest(x, z, h); return h; }
    if (!forest(x, z, h)) return h;
    lastForest = true;
    const cs = 11, cx = Math.floor(x / cs), cz = Math.floor(z / cs);
    let best = 0, th = 1;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const gx = cx + i, gz = cz + j, px = (gx + 0.2 + h2(gx, gz, 1) * 0.6) * cs, pz = (gz + 0.2 + h2(gx, gz, 2) * 0.6) * cs;
      const t = 15 + h2(gx, gz, 3) * 9, rad = t / 2.7, d = Math.hypot(x - px, (z - pz) * 0.8);
      if (d < rad) { const c = t * (1 - d / rad); if (c > best) { best = c; th = t; } }
    }
    lastCone = best; lastTh = th;
    return h + best;
  }

  const img = new Pix(W, H), zb = new Float32Array(W * H).fill(1e9);
  const ybuf = new Int32Array(W).fill(H);
  const pick = (r: RGB[], i: number) => r[Math.max(0, Math.min(3, i))];
  function shade(x: number, z: number, h: number): RGB {
    const cone = lastCone, th = lastTh, isForest = lastForest;
    const e = Math.max(0.5, z * 0.004);
    const nx = -(height(x + e, z) - h) / e, nz = -(height(x, z + e) - h) / e, inv = 1 / Math.hypot(nx, 1, nz);
    const ny = inv, d = nx * inv * L[0] + ny * L[1] + nz * inv * L[2], slope = 1 - ny;
    let lvl = d > 0.72 ? 0 : d > 0.5 ? 1 : d > 0.18 ? 2 : 3;
    const groundH = h - cone;
    let c: RGB;
    const snowline = (z > 640 ? 176 : z > 430 ? 150 : 205) + 30 * fbm(N1, x / 90, z / 90, 3);
    if (z < zc - 4 && z > 40 && Math.abs(x - pathX(z)) < 1.3 + (zc - z) * 0.012) c = pick(P.dirt, lvl);
    else if (groundH > snowline && slope < 0.6 || groundH > snowline + 70 && slope < 0.78) c = pick(P.snow, lvl);
    else if (isForest && cone > 0) { const fr = cone / th; if (fr < 0.28) lvl += 1; else if (fr > 0.86) lvl -= 1; c = pick(P.canopy, lvl); }
    else if (isForest) c = pick(P.floor, lvl);
    else if (groundH > treeline(x, z) + 10 || slope > 0.6) c = groundH > treeline(x, z) + 45 || slope > 0.6 ? pick(P.rock, lvl) : pick(P.alpine, lvl);
    else if (z > 200) c = pick(P.alpine, lvl + 1);
    else { const patch = fbm01(N2, x / 14, z / 9, 2); c = pick(P.meadow, lvl + (patch > 0.62 ? -1 : patch < 0.4 ? 1 : 0) + (h2(Math.floor(x * 2), Math.floor(z * 3), 9) > 0.86 ? 1 : 0)); }
    // aerial perspective and valley fog, in flat steps
    // many small flat steps: every ridge comes out one shade paler than the one in front of it
    let a = Math.floor(Math.min(1, Math.max(0, (z - 175) / 560)) ** 0.75 * 7) * 0.055;
    if (P.snow.includes(c)) a *= 0.3; else if (P.rock.includes(c)) a *= 0.75; // snow and rock keep their light and shadow
    // valley fog: low ground fills with mist, more of it the farther away
    const fogTop = z < 260 ? -1 : z < 400 ? 34 : z < 560 ? 62 : 80;
    if (groundH < fogTop) a += groundH < fogTop - 16 ? 0.26 : 0.14;
    if (z > 560 && groundH < 150) a += groundH < 110 ? 0.24 : 0.14; // the foot of the range sinks into valley mist
    return a > 0 ? mix(c, P.haze, Math.min(0.72, a)) : c;
  }

  /* render: march each column front to back, filling only what nothing nearer has covered */
  for (let sx = 0; sx < W; sx++) {
    for (let z = 40; z < 1600 && ybuf[sx] > 0; z += Math.max(0.35, z * (z > 400 ? 0.0032 : 0.0055))) {
      const yb = ybuf[sx];
      const x = ((sx + 0.5 - W / 2) * z) / f, h = height(x, z);
      let sy = Math.floor(hz - ((h - camH) * f) / z);
      if (sy >= yb) continue;
      if (sy < 0) sy = 0;
      const c = shade(x, z, h);
      for (let y = sy; y < yb; y++) { img.set(sx, H - 1 - y, c); zb[y * W + sx] = z; }
      ybuf[sx] = sy;
    }
    if (sx % 12 === 11) yield;
  }

  /* near trees: conifer sprites on the ground where the forest is, scaled by distance; variants are shared */
  const r = rng(97), cache = new Map<string, Sprite>(), spots: TreeSpot[] = [];
  const kinds = ['spruce', 'deodar', 'fir', 'bluepine', 'deodar', 'spruce'] as const;
  const addTree = (x: number, z: number, th: number, force = false) => {
    const h = base(x, z);
    if (!force && !forest(x, z, h)) return;
    const [sx, sy] = proj(x, z, h), ph = Math.round((th * f) / z);
    if (ph < 9 || sx < -ph || sx > W + ph) return;
    const bx = Math.round(sx), by = Math.floor(sy) - 1;
    if (!force && by >= 0 && by < H && bx >= 0 && bx < W && zb[by * W + bx] < z * 0.85) return; // hidden behind nearer ground
    const kind = kinds[Math.floor(r() * kinds.length)], hq = Math.max(9, Math.round(ph / 3) * 3), hl = z < 105 ? 0 : z < 150 ? 1 : 2, v = Math.floor(r() * 3);
    const key = `${kind}${hq}${hl}${v}`;
    let s = cache.get(key);
    if (!s) { s = conifer(kind, hq, hq * 31 + v * 7 + kind.length); haze(s.p, [0, 0.07, 0.15][hl]); cache.set(key, s); }
    spots.push({ s, x: bx, y: H - 1 - Math.floor(sy), z, amp: Math.max(1, Math.round(ph / 34)), ph: r() * 6.28 });
  };
  const cell = 11;
  for (let gz = 52; gz < 196; gz += cell * 0.75) {
    const span = ((W / 2) * gz) / f + 30;
    for (let gx = -span; gx < span; gx += cell) addTree(gx + (r() - 0.5) * cell * 0.9, gz + (r() - 0.5) * cell * 0.6, 20 + r() * 14);
    yield;
  }
  // two big trees frame the ends
  addTree(worldX(0.03, 50), 50, 30, true); addTree(worldX(0.975, 54), 54, 28, true);
  spots.sort((a, b) => b.z - a.z);

  /* the cabin, drawn only where no nearer ground covers it */
  const [csx, csy] = proj(xc, zc, cabinGround), s = 1;
  const tmp = new Pix(W, H), tg = new Pix(W, H), home = new Pix(W, H), glow = new Pix(W, H);
  const chim = cabin(tmp, tg, Math.round(csx - 27 * s), H - 1 - Math.floor(csy), s);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!tmp.has(x, y) || zb[(H - 1 - y) * W + x] < zc - 6) continue;
    home.set(x, y, tmp.get(x, y)); if (tg.has(x, y)) glow.set(x, y, tg.get(x, y));
  }
  return { img, home, glow, back: spots.filter((t) => t.z > zc), front: spots.filter((t) => t.z <= zc), chimney: chim };
}
