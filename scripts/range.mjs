// npm run range: bakes the footer's source pictures, the way the header sky's own pictures are baked.
// 1. a height field of Himalayan peaks, carved by simulated rain (droplet erosion), lit by a low sun from the left,
//    with cast shadows, snow where it can lie, bare rock where the face is too steep, and haze with depth
// 2. a conifer forest grown branch by branch and needle by needle, row behind row, paler and bluer with distance
// Out: public/range/peaks.webp and public/range/forest.webp, 2400 px wide, both wrap sideways without a seam.
import sharp from 'sharp';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const W = 2400, H = 520, SS = 2; // final size in CSS px; drawn at 2x and averaged down
const OUT = process.env.OUT || 'public/range';
mkdirSync(OUT, { recursive: true });

const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const wrap = (x, n) => ((x % n) + n) % n;
const rng = (seed) => { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const h2 = (x, y, s) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
// value noise that wraps in x every W: cells of size s, s must divide W
const noise = (x, y, s, seed) => {
  const n = Math.round(W / s), fx = x / s, fy = y / s, i = Math.floor(fx), j = Math.floor(fy), f = fx - i, g = fy - j;
  const u = f * f * f * (f * (f * 6 - 15) + 10), v = g * g * g * (g * (g * 6 - 15) + 10), a = wrap(i, n), b = wrap(i + 1, n);
  return lerp(lerp(h2(a, j, seed), h2(b, j, seed), u), lerp(h2(a, j + 1, seed), h2(b, j + 1, seed), u), v);
};
const fbm = (x, y, s, seed, oct = 5) => { let v = 0, a = 0.5, t = 0; for (let i = 0; i < oct; i++) { v += a * noise(x, y, s, seed + i * 17); t += a; a *= 0.5; s /= 2; } return v / t; };
const ridged = (x, y, s, seed, oct = 5) => { let v = 0, a = 0.5, t = 0, w = 1; for (let i = 0; i < oct; i++) { const n = 1 - Math.abs(noise(x, y, s, seed + i * 13) * 2 - 1); v += a * n * n * w; w = clamp(n * 1.6); t += a; a *= 0.5; s /= 2; } return v / t; };

/* ---------- the terrain ---------- */
const D = 640; // depth of the field
// x, depth, height, footprint: the great peak stands at the centre so that phones, which show the middle, get it
const PEAKS = [
  [1200, 400, 330, 330], [1075, 440, 236, 200], [1345, 430, 262, 230], [1530, 380, 214, 220], [900, 420, 250, 240],
  [720, 390, 196, 220], [540, 430, 278, 270], [350, 400, 205, 230], [150, 430, 252, 260], [2330, 410, 214, 230],
  [2130, 430, 286, 280], [1930, 400, 208, 220], [1740, 440, 258, 250], [1000, 270, 128, 180], [1420, 270, 132, 190], [620, 260, 120, 190], [1830, 260, 124, 200], [260, 260, 118, 200], [2230, 270, 126, 200],
  // the pale range behind
  [1660, 590, 200, 170], [820, 595, 190, 170], [430, 590, 176, 160], [2040, 590, 186, 170], [40, 595, 190, 170], [2300, 590, 170, 160], [1240, 600, 210, 180],
];
function terrain() {
  const cache = process.env.CACHE;
  if (cache && existsSync(cache)) return new Float32Array(readFileSync(cache).buffer.slice(0));
  const h = new Float32Array(W * D);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    // bend the space so that no ridge runs straight
    const wx = x + (fbm(x, z, 150, 1, 4) - 0.5) * 110, wz = z + (fbm(x, z, 150, 2, 4) - 0.5) * 110;
    let top = 0;
    for (const [px, pz, ph, pr] of PEAKS) {
      let dx = Math.abs(wx - px); if (dx > W / 2) dx = W - dx;
      const dz = wz - pz, d = Math.hypot(dx, dz * 0.9) / pr;
      if (d >= 1.6) continue;
      // arms: every peak throws a few spurs, between them the faces hang back
      const sx = wx - px > W / 2 ? wx - px - W : wx - px < -W / 2 ? wx - px + W : wx - px, ang = Math.atan2(dz, sx);
      const arm = 0.5 + 0.5 * Math.cos(ang * 5 + px), e = d * (1.18 - 0.36 * arm);
      const v = ph * Math.pow(clamp(1 - Math.sqrt(e * e + 0.006) / 1.5), 1.42) * 1.04;
      const k = 14, q = clamp(0.5 + (0.5 * (v - top)) / k); top = lerp(top, v, q) + k * q * (1 - q) * 0.6;
    }
    const r = ridged(wx, wz, 120, 5, 5);
    // the ground sinks away towards the viewer, so the range never ends in a wall
    h[z * W + x] = (top * (0.74 + 0.42 * r) + r * 22 + fbm(x, z, 30, 9, 3) * 5) * smooth(-20, 210, z) - 60 * smooth(130, 0, z);
  }
  erode(h, Number(process.env.DROPS || 900000));
  // rain leaves needles where two gullies meet: ease them down
  for (let pass = 0; pass < 2; pass++) {
    const o = h.slice();
    for (let z = 1; z < D - 1; z++) for (let x = 0; x < W; x++) {
      const l = o[z * W + wrap(x - 1, W)], q = o[z * W + wrap(x + 1, W)], u = o[(z - 1) * W + x], d = o[(z + 1) * W + x], c = o[z * W + x], m = (l + q + u + d) / 4;
      h[z * W + x] = lerp(c, m, c > m ? 0.7 : 0.15);
    }
  }
  if (cache) writeFileSync(cache, Buffer.from(h.buffer));
  return h;
}
function erode(h, drops) {
  const r = rng(77), R = 2, brush = [];
  let sum = 0;
  for (let j = -R; j <= R; j++) for (let i = -R; i <= R; i++) { const w = Math.max(0, R + 0.5 - Math.hypot(i, j)); if (w) { brush.push([i, j, w]); sum += w; } }
  brush.forEach((b) => { b[2] /= sum; });
  for (let n = 0; n < drops; n++) {
    let x = r() * W, z = r() * (D - 2), dx = 0, dz = 0, sp = 1, wat = 1, sed = 0;
    for (let life = 0; life < 48; life++) {
      const i = Math.floor(x), j = Math.floor(z), f = x - i, g = z - j, i0 = wrap(i, W), i1 = wrap(i + 1, W);
      const a = h[j * W + i0], b = h[j * W + i1], c = h[(j + 1) * W + i0], d = h[(j + 1) * W + i1];
      const gx = (b - a) * (1 - g) + (d - c) * g, gz = (c - a) * (1 - f) + (d - b) * f, h0 = a * (1 - f) * (1 - g) + b * f * (1 - g) + c * (1 - f) * g + d * f * g;
      dx = dx * 0.06 - gx * 0.94; dz = dz * 0.06 - gz * 0.94;
      const l = Math.hypot(dx, dz); if (l < 1e-5) break; dx /= l; dz /= l;
      const nx = x + dx, nz = z + dz; if (nz < 0 || nz >= D - 1.01) break;
      const I = Math.floor(nx), J = Math.floor(nz), F = nx - I, G = nz - J, I0 = wrap(I, W), I1 = wrap(I + 1, W);
      const h1 = h[J * W + I0] * (1 - F) * (1 - G) + h[J * W + I1] * F * (1 - G) + h[(J + 1) * W + I0] * (1 - F) * G + h[(J + 1) * W + I1] * F * G, dh = h1 - h0;
      const cap = Math.max(-dh * sp * wat * 3.2, 0.01);
      if (sed > cap || dh > 0) {
        const m = dh > 0 ? Math.min(dh, sed) : (sed - cap) * 0.25; sed -= m;
        h[j * W + i0] += m * (1 - f) * (1 - g); h[j * W + i1] += m * f * (1 - g); h[(j + 1) * W + i0] += m * (1 - f) * g; h[(j + 1) * W + i1] += m * f * g;
      } else {
        const m = Math.min((cap - sed) * 0.28, -dh); sed += m;
        for (const [bi, bj, bw] of brush) { const q = j + bj; if (q >= 0 && q < D) h[q * W + wrap(i + bi, W)] -= m * bw; }
      }
      sp = Math.sqrt(Math.max(0.01, sp * sp - dh * 3)); if (sp > 6) sp = 6; wat *= 0.985; x = wrap(nx, W); z = nz;
    }
  }
}

/* ---------- light ---------- */
const SUN = (() => { const v = [-0.72, 0.52, -0.46], l = Math.hypot(...v); return v.map((c) => c / l); })();
const HAZE = hex('#c9dcea');
function paintPeaks() {
  const h = terrain(), at = (x, z) => { const i = Math.floor(x), j = clamp(Math.floor(z), 0, D - 2), f = x - i, g = clamp(z - j), a = wrap(i, W), b = wrap(i + 1, W); return lerp(lerp(h[j * W + a], h[j * W + b], f), lerp(h[(j + 1) * W + a], h[(j + 1) * W + b], f), g); };
  // colour every point of the ground once, then look at it from the front
  const col = new Float32Array(W * D * 3);
  for (let z = 0; z < D; z++) for (let x = 0; x < W; x++) {
    const y = at(x, z), nx = at(x - 1, z) - at(x + 1, z), nz = at(x, z - 1) - at(x, z + 1), l = Math.hypot(nx, 2, nz), N = [nx / l, 2 / l, nz / l];
    // broad normal: the lie of the whole slope, so the big faces read as light and shade
    const bx = (at(x - 7, z) - at(x + 7, z)) / 7, bz = (at(x, z - 7) - at(x, z + 7)) / 7, bl = Math.hypot(bx, 2, bz);
    const fine = Math.max(0, N[0] * SUN[0] + N[1] * SUN[1] + N[2] * SUN[2]), broad = Math.max(0, (bx * SUN[0] + 2 * SUN[1] + bz * SUN[2]) / bl);
    let sh = 1; for (let s = 2; s < 150; s += 1 + s * 0.05) { const d = at(x + SUN[0] * s, z + SUN[2] * s) - (y + SUN[1] * s); if (d > 0) { sh = Math.min(sh, 1 - clamp(d / 3)); if (sh <= 0) break; } }
    const lit = (0.72 * fine + 0.28 * broad) * (0.12 + 0.88 * sh);
    // hollows are darker, crests lighter
    const cur = clamp(0.5 + (y - (at(x - 5, z) + at(x + 5, z) + at(x, z - 5) + at(x, z + 5)) / 4) * 0.09);
    const jag = (fbm(x, z, 24, 31, 3) - 0.5), line = 88 + (fbm(x, z, 100, 33, 3) - 0.5) * 60;
    const flat = N[1] + jag * 0.34;
    const snow = smooth(line - 16, line + 26, y) * smooth(0.3, 0.42, flat + clamp((y - 130) / 800, 0, 0.26));
    const strata = 0.9 + 0.2 * noise(x, y * 5 + z, 12, 35);
    let rock = mix(hex('#343a4c'), hex('#a0948b'), clamp(lit * 1.25)).map((c) => c * strata * (0.72 + 0.5 * cur));
    const sn = mix(mix(hex('#6c8abb'), hex('#a3bbe0'), cur), mix(hex('#f3eee9'), hex('#fffdf8'), cur), smooth(0.08, 0.62, lit));
    // below the snow: high meadow and dark forest on the lower slopes
    const green = mix(hex('#2c4a4a'), hex('#7d9a72'), clamp(lit * 1.2)).map((c) => c * (0.8 + 0.35 * noise(x, z, 4, 37)));
    rock = mix(rock, green, smooth(line - 10, line - 52, y) * smooth(0.28, 0.5, flat));
    let c = mix(rock, sn, snow);
    c = mix(c, HAZE, clamp(0.04 + smooth(330, 640, z) * 0.45 + smooth(110, -20, y) * 0.42));
    col.set(c, (z * W + x) * 3);
  }
  const w = W * SS, hh = H * SS, out = new Float32Array(w * hh * 4), BASE = 132, SC = 0.9, TILT = 0.1;
  for (let sx = 0; sx < w; sx++) {
    const x = sx / SS; let top = 0;
    for (let z = 0; z < D - 1 && top < hh; z += 0.5) {
      const y = Math.round((BASE + at(x, z) * SC + z * TILT) * SS);
      if (y <= top) continue;
      const i = Math.floor(x), f = x - i, j = Math.floor(z), a = (j * W + wrap(i, W)) * 3, b = (j * W + wrap(i + 1, W)) * 3;
      const c = [0, 1, 2].map((k) => lerp(col[a + k], col[b + k], f));
      for (let q = top; q < y && q < hh; q++) { const o = ((hh - 1 - q) * w + sx) * 4; out[o] = c[0]; out[o + 1] = c[1]; out[o + 2] = c[2]; out[o + 3] = 255; }
      top = y;
    }
  }
  return out;
}

/* ---------- the forest ---------- */
// ramps from the dark heart of the tree to the sunlit tips
const KINDS = {
  deodar: { ramp: ['#0b1d1c', '#17352f', '#2a5346', '#4d7d66', '#86ad86', '#c3d6a4'], wide: 0.25, droop: 0.34, lift: 0.1, gap: 1.0, hang: 0.9 },
  pine: { ramp: ['#0c1f1a', '#1a3a2a', '#305a38', '#567f47', '#8fae5c', '#cfd88a'], wide: 0.2, droop: 0.12, lift: 0.34, gap: 1.25, hang: 0.7 },
  spruce: { ramp: ['#081813', '#122c21', '#21482f', '#3d6c3f', '#6c9553', '#aebf74'], wide: 0.17, droop: 0.5, lift: 0.02, gap: 0.8, hang: 1.25 },
};
for (const k of Object.values(KINDS)) k.ramp = k.ramp.map(hex);
const shade = (ramp, t) => { const p = clamp(t) * (ramp.length - 1.001), i = Math.floor(p); return mix(ramp[i], ramp[i + 1], p - i); };

function paintForest() {
  const w = W * SS, hh = H * SS, buf = new Float32Array(w * hh * 4);
  const dot = (x, y, c, a) => {
    const yy = hh - 1 - Math.floor(y); if (yy < 0 || yy >= hh) return;
    const o = (yy * w + wrap(Math.floor(x), w)) * 4, A = buf[o + 3] / 255, na = a + A * (1 - a);
    for (let k = 0; k < 3; k++) buf[o + k] = (c[k] * a + buf[o + k] * A * (1 - a)) / na; buf[o + 3] = na * 255;
  };
  const stroke = (x0, y0, x1, y1, c, a) => { const n = Math.ceil(Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0))) || 1; for (let i = 0; i <= n; i++) dot(lerp(x0, x1, i / n), lerp(y0, y1, i / n), c, a); };
  let sun = 0; // how much light this part of the slope gets
  function tree(kind, X, Y, height, seed, haze, tone) {
    const r = rng(seed), K = KINDS[kind], T = height * SS, x0 = X * SS, y0 = Y * SS, lean = (r() - 0.5) * 0.05 * T;
    const tn = tone.map((v) => v * (1 + sun * 0.75)), tint = (c) => mix(c, tn, haze), px = (t) => x0 + lean * t * t;
    const thick = Math.max(1, T * 0.022);
    for (let y = 0; y < T * 0.97; y++) { const t = y / T, hw = thick * (1 - t) * 0.5 + 0.4; for (let x = -hw; x <= hw; x++) dot(px(t) + x, y0 + y, tint(mix(hex('#6b5442'), hex('#1f1713'), clamp((x / hw + 1) / 2 + h2(x * 3, y / 3, seed) * 0.3 - 0.1))), 1); }
    const from = 0.05 + r() * 0.08, whorls = Math.round(clamp(T / 11, 7, 46) / K.gap), full = 0.72 + r() * 0.5, age = (r() - 0.5) * 0.12, thin = 0.03 + r() * 0.14;
    for (let i = 0; i < whorls; i++) {
      const t = from + (1 - from) * Math.pow(i / whorls, 0.92), up = 1 - t;
      const reach = T * K.wide * full * Math.pow(up, 0.82) * (t < from + 0.1 ? 0.8 : 1) + T * 0.008, n = 6 + Math.round(3 * up + r() * 2);
      const arms = Array.from({ length: n }, (_, k) => (k / n) * Math.PI * 2 + r() * 1.1).sort((a, b) => Math.sin(a) - Math.sin(b)); // far side first
      for (const ph of arms) {
        const len = reach * (0.62 + r() * 0.5), cx = Math.cos(ph), near = Math.sin(ph); if (r() < thin) continue;
        const by = y0 + (t + (r() - 0.5) * 0.02) * T, steps = Math.max(3, Math.ceil(len / 1.6));
        for (let s = 0; s <= steps; s++) {
          const u = s / steps, x = px(t) + cx * len * u, y = by + len * (K.lift * u - K.droop * u * u + (kind === 'deodar' ? 0 : 0.12 * u * u * u)) - near * len * 0.24 * u;
          // sun from the left; tips and the near side catch it, the heart of the tree stays dark
          const light = age + sun + 0.06 + 0.3 * u + 0.3 * clamp(-cx) * (0.35 + u) - 0.17 * clamp(cx) + 0.1 * near + 0.1 * t;
          const spray = (0.34 + 0.66 * Math.sin(Math.PI * clamp(u * 0.8 + 0.16))) * Math.min(len * 0.26, 3 + T * 0.022), m = 2 + (T > 160 ? 1 : 0);
          for (let q = 0; q < m; q++) {
            const side = r() * 2 - 1, dn = -(0.25 + r() * 0.75) * spray * K.hang, ox = side * spray * 0.7 + cx * spray * 0.45;
            stroke(x, y, x + ox, y + dn, tint(shade(K.ramp, light + (r() - 0.55) * 0.26 - 0.06)), 0.9);
          }
          // the lit upper edge of the bough
          dot(x, y + 1, tint(shade(K.ramp, light + 0.2 + r() * 0.2)), 0.9);
          if (r() < 0.5) dot(x + (r() - 0.5) * spray, y + r() * spray * 0.35, tint(shade(K.ramp, light + 0.12 + r() * 0.25)), 0.85);
        }
      }
    }
    stroke(px(1), y0 + T * 0.95, px(1), y0 + T * 1.015, tint(K.ramp[3]), 1);
  }
  const R = rng(4242), pick = (list) => list[Math.floor(R() * list.length)];
  // forested hillsides, far to near: trees stand all over the slope, planted from the crest down
  const hills = [
    { base: 176, amp: 46, s: 400, seed: 64, size: [5, 8], step: 2.4, drop: 3, depth: 126, haze: 0.66, tone: hex('#a4c0d4') },
    { base: 142, amp: 52, s: 300, seed: 61, size: [9, 15], step: 3.6, drop: 4, depth: 152, haze: 0.5, tone: hex('#8fb1c2') },
    { base: 106, amp: 50, s: 400, seed: 68, size: [17, 29], step: 6.4, drop: 7, depth: 156, haze: 0.32, tone: hex('#7ba2ae') },
    { base: 62, amp: 40, s: 300, seed: 63, size: [30, 54], step: 12, drop: 12, depth: 96, haze: 0.17, tone: hex('#7a9da6') },
  ];
  for (const l of hills) {
    const crest = (x) => l.base + (noise(x, 0, l.s, l.seed) - 0.5) * 2 * l.amp + (noise(x, 0, l.s / 4, l.seed + 1) - 0.5) * l.amp * 0.5;
    for (let sx = 0; sx < w; sx++) { const top = (crest(sx / SS) + l.size[0] * 0.25) * SS; for (let y = 0; y < top; y++) dot(sx, y, mix(hex('#17332b'), l.tone, l.haze * 0.8), 1); }
    for (let d = 0; d < l.depth; d += l.drop) for (let x = R() * l.step; x < W; x += l.step * (0.7 + R() * 0.7)) {
      const X = x + (R() - 0.5) * 3, light = noise(X, d, 60, l.seed + 9);
      sun = (ridged(X + d * 0.5, d * 0.35, 120, l.seed + 21, 3) - 0.42) * 0.5 * (l.haze > 0.2 ? 1 : 0.5);
      tree(pick(['deodar', 'spruce', 'spruce', 'pine']), X, crest(X) - d + (R() - 0.5) * l.drop, lerp(l.size[0], l.size[1], R()) * (0.85 + 0.3 * light), Math.floor(R() * 1e9), clamp(l.haze - d / 700), l.tone);
    }
  }
  sun = 0;
  // the wood in front: middling trees everywhere, tall ones in stands, leaving the great peak open in the middle
  const stand = (x) => { const d = Math.abs(x - 1200); return clamp(0.25 + 0.75 * smooth(50, 230, d)) * (0.35 + 0.85 * noise(x, 0, 120, 71)); };
  for (let x = 0; x < W; x += 17 + R() * 15) tree(pick(['pine', 'deodar', 'spruce']), x, -8 - R() * 14, 62 + R() * 40, Math.floor(R() * 1e9), 0.09, hex('#6f929c'));
  for (let x = 10; x < W; x += 30 + R() * 34) tree(pick(['deodar', 'pine', 'spruce', 'deodar']), x, -26 - R() * 22, 95 + 175 * stand(x) * (0.75 + R() * 0.4), Math.floor(R() * 1e9), 0, HAZE);
  return buf;
}

async function save(buf, name, opts) {
  const w = W * SS, hh = H * SS, out = Buffer.alloc(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const o = ((y * SS + j) * w + x * SS + i) * 4, A = buf[o + 3]; r += buf[o] * A; g += buf[o + 1] * A; b += buf[o + 2] * A; a += A; }
    const o = (y * W + x) * 4; if (a) { out[o] = r / a; out[o + 1] = g / a; out[o + 2] = b / a; } out[o + 3] = a / (SS * SS);
  }
  const info = await sharp(out, { raw: { width: W, height: H, channels: 4 } }).webp(opts).toFile(`${OUT}/${name}.webp`);
  console.log(name, Math.round(info.size / 1024) + ' KB');
}
const only = process.env.ONLY;
if (only !== 'forest') await save(paintPeaks(), 'peaks', { quality: 80, alphaQuality: 90, effort: 6 });
if (only !== 'peaks') await save(paintForest(), 'forest', { quality: 72, alphaQuality: 80, effort: 6 });
