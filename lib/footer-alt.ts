// Footer subject previews (?foot=sea|dunes|city), painted for the same tile mosaic as the header.
// Each returns a Pix (y up, one entry per art pixel) that lib/footer.ts turns into tiles and glyphs.
import { Pix, rng, vn, type RGB } from './footer-art';

const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const cl = (v: number) => Math.min(1, Math.max(0, v));

// the sea at the foot of the sky: a low sun on the horizon, its glitter path, waves in rows that tighten with distance
export function paintSea(W: number, H: number) {
  const P = new Pix(W, H), hY = Math.round(H * 0.6), sx = W * 0.62, sr = Math.max(4, H * 0.1), R = rng(7);
  const far = hex('#c9d9e6'), mid = hex('#6f9cc0'), near = hex('#1f4f7a'), glow = hex('#fbe3b8'), sun = hex('#f7c47c'), glit = hex('#fff4dc');
  // a warm haze just above the horizon, and the sun half set into it
  for (let y = hY; y < Math.min(H, hY + H * 0.22); y++) for (let x = 0; x < W; x++) {
    const up = (y - hY) / (H * 0.22), d = Math.hypot((x - sx) / 2.2, y - hY) / (H * 0.5);
    const a = (1 - up) * (0.55 + 0.45 * cl(1 - d)); // a flat top edge: the page fade softens it
    P.set(x, y, mix(hex('#eef2f6'), glow, a * 0.8));
  }
  for (let y = hY; y < hY + sr; y++) for (let x = Math.floor(sx - sr); x <= sx + sr; x++) if (Math.hypot(x - sx, (y - hY + sr * 0.25) * 1) < sr) P.set(x, y, sun, 254); // alpha 254 marks sun and glitter: they turn to moonlight at night
  for (let y = 0; y < hY; y++) {
    const t = (hY - y) / hY; // 0 at the horizon, 1 at the bottom edge
    const base = t < 0.4 ? mix(far, mid, t / 0.4) : mix(mid, near, (t - 0.4) / 0.6);
    for (let x = 0; x < W; x++) {
      // swells: long crests that tighten towards the horizon
      const w = vn(x / (3 + t * 14) + y * 0.7, 11 + y) * 0.6 + vn(x / (1.5 + t * 6), 99 + y) * 0.4;
      let c = mix(base, w > 0.62 ? glow : near, w > 0.62 ? 0.18 : (0.5 - w) * 0.25);
      // the glitter path under the sun, widening towards the viewer
      const g = Math.abs(x - sx) / (sr * 0.7 + t * W * 0.12);
      if (g < 1 && R() < (1 - g) * 0.75 && w > 0.42) { P.set(x, y, mix(c, glit, 0.85 - g * 0.4), 254); continue; }
      P.set(x, y, c);
    }
  }
  return P;
}

// desert dunes (the Thar at the end of the day): crests sharp, one face lit, the other in cool shadow, wind ripples
export function paintDunes(W: number, H: number) {
  const P = new Pix(W, H);
  const layers = [
    { base: 0.62, amp: 0.16, lit: '#f3d9b5', sh: '#d9b9a3', s: 3 },
    { base: 0.46, amp: 0.2, lit: '#eec08a', sh: '#c99478', s: 5 },
    { base: 0.28, amp: 0.22, lit: '#e3a463', sh: '#a8705a', s: 7 },
    { base: 0.1, amp: 0.24, lit: '#d48b48', sh: '#8a5443', s: 9 },
  ];
  const top = (L: typeof layers[0], x: number) => {
    // an asymmetric dune profile: a long gentle windward slope, a steep slip face
    const p = (x / W) * (2.2 + L.s * 0.15) + vn(x / 40, L.s) * 0.8, f = p - Math.floor(p), k = f < 0.72 ? f / 0.72 : (1 - f) / 0.28;
    return (L.base + L.amp * (0.35 + 0.65 * Math.pow(k, 1.4)) + (vn(x / 13, L.s + 5) - 0.5) * 0.03) * H;
  };
  for (const L of layers) for (let x = 0; x < W; x++) {
    const yt = top(L, x);
    for (let y = 0; y < yt; y++) {
      // light is read from the slope a little upwind as we go down the face, so the shadow edge runs on a diagonal
      const depth = (yt - y) / H, xs = x - (yt - y) * 0.9, sl = top(L, xs + 1.5) - top(L, xs - 1.5), lit = cl(0.5 + sl / (H * 0.012));
      const rip = vn(x / 2.2 + y * 0.9, L.s + 20);
      let c = mix(hex(L.sh), mix(hex(L.lit), hex(L.sh), cl(depth * 0.6)), lit);
      c = mix(c, rip > 0.6 ? hex('#fff1dc') : hex(L.sh), rip > 0.6 ? 0.18 : (0.6 - rip) * 0.2);
      P.set(x, y, c);
    }
  }
  return P;
}

// Bengaluru after dark: towers and old low-rises in dusk blue, windows lit at random, a warm glow behind
export function paintCity(W: number, H: number) {
  const P = new Pix(W, H), R = rng(3);
  for (let y = Math.round(H * 0.3); y < H * 0.55; y++) for (let x = 0; x < W; x++) {
    const a = 1 - (y - H * 0.3) / (H * 0.25); if (a < 0.2) continue; P.set(x, y, mix(hex('#eef2f6'), hex('#f2c7a2'), a * 0.7));
  }
  const rows = [
    { h: [0.35, 0.62], w: [5, 12], col: '#8d9bb6', win: 0.25, dark: 0.3 },
    { h: [0.2, 0.42], w: [6, 16], col: '#4c5a7a', win: 0.45, dark: 0.1 },
    { h: [0.08, 0.24], w: [8, 20], col: '#28324a', win: 0.55, dark: 0 },
  ];
  for (const r of rows) {
    let x = -R() * 6;
    while (x < W) {
      const bw = Math.round(r.w[0] + R() * (r.w[1] - r.w[0])), bh = Math.round(H * (r.h[0] + R() * (r.h[1] - r.h[0]))), step = R() < 0.3;
      const body = hex(r.col);
      for (let k = 0; k < bw; k++) for (let y = 0; y < bh; y++) {
        if (step && k > bw * 0.6 && y > bh * 0.85) continue; // a stepped roof now and then
        let c = body;
        if (k > 0 && k < bw - 1 && k % 2 === 1 && y % 2 === 1 && y < bh - 2 && R() < r.win) c = mix(hex('#ffd98a'), body, r.dark);
        if (k === bw - 1) c = mix(c, hex('#000000'), 0.15);
        P.set(Math.round(x) + k, y, c);
      }
      x += bw + (r.dark > 0.2 && R() < 0.25 ? Math.round(R() * 4) : 0); // gaps only in the far row
    }
  }
  return P;
}
