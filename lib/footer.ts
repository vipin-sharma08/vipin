// Footer: the Himalaya as a coloured-pencil drawing that lives.
// The ranges are a shaded relief, not flat shapes: three ranges in aerial perspective (the farthest pale and blue,
// the front one crisp), each with a fractal crest of spires and notches. Under the crest, ridged noise stretched
// along the fall lines makes rock ribs and snow couloirs; each pixel is lit from the upper left by the slope it
// faces, snow lies above a ragged snowline and in the gullies, rock shows on the steep ribs, and the foot of every
// range sinks into haze. Pencil grain is streaked into the shadows and paper tooth knocked out at the end.
// In front: three rows of conifers, grown branch by branch, no two alike (see paintTreeInto).
// Alive: cloud wisps drift across the ranges, a plume of spindrift streams off the main summit, and the mid and
// near trees bend in the wind (sway plus gusts rolling left to right, piecewise shear so the crown bends most).
// The relief, far forest and floor are baked once per size and theme; ~30 fps while on screen, still under
// prefers-reduced-motion. Revealed left to right the first time the footer scrolls into view.

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };
type P = [number, number];
type RGB = [number, number, number];
type Pal = {
  snowLit: string; snowSh: string; rockLit: string; rockSh: string; crest: string; cloud: string; cloudA: number;
  rows: { body: string; shade: string; light: string; line: string }[]; trunk: string; mist: string; haze: string;
};

// day, night, monsoon. Day keeps the old footer's greens and snow; night is moonlit; monsoon is wetter and greyer
const PAL: Pal[] = [
  {
    snowLit: '#fbfcfe', snowSh: '#a3b2cc', rockLit: '#b3b1b2', rockSh: '#4d5670', crest: '#4b5469', cloud: '#ffffff', cloudA: 0.75,
    rows: [
      { body: '#a7c3bd', shade: '#87a9a6', light: '#cfe1da', line: '#7d9c98' },
      { body: '#5f9a7c', shade: '#3d775f', light: '#94c3a4', line: '#295847' },
      { body: '#3a6f4c', shade: '#1d442b', light: '#77ab64', line: '#0e2420' },
    ],
    trunk: '#4a3628', mist: '#f6f8f9', haze: '#eef2f6',
  },
  {
    snowLit: '#b9c5de', snowSh: '#323d60', rockLit: '#4c5269', rockSh: '#181d32', crest: '#8d9abb', cloud: '#7e8aad', cloudA: 0.35,
    rows: [
      { body: '#1f3340', shade: '#172734', light: '#33505a', line: '#2b4450' },
      { body: '#1b3a2c', shade: '#10261d', light: '#356450', line: '#0b1a14' },
      { body: '#173426', shade: '#0b1c14', light: '#3f7a5c', line: '#04100a' },
    ],
    trunk: '#2a2018', mist: '#05070d', haze: '#20283f',
  },
  {
    snowLit: '#f1f4f6', snowSh: '#a2aeba', rockLit: '#8c8f93', rockSh: '#515c68', crest: '#4a5560', cloud: '#f4f6f7', cloudA: 0.9,
    rows: [
      { body: '#a5b9b5', shade: '#8aa29f', light: '#c8d7d3', line: '#7b9290' },
      { body: '#5d8a76', shade: '#41695a', light: '#8db3a0', line: '#2c4d40' },
      { body: '#365f49', shade: '#1e3c2c', light: '#6c9a6a', line: '#10241a' },
    ],
    trunk: '#4e3a2c', mist: '#eef1f2', haze: '#e3e8eb',
  },
];
const REVEAL_S = 2.6;

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
function noise1(seed: number) {
  const r = rng(seed), v = Array.from({ length: 1024 }, r);
  return (x: number) => { const i = Math.floor(x), f = x - i, a = v[i & 1023], b = v[(i + 1) & 1023], u = f * f * (3 - 2 * f); return a + (b - a) * u; };
}
function noise2(seed: number) {
  const r = rng(seed), v = new Float32Array(65536); for (let i = 0; i < v.length; i++) v[i] = r();
  return (x: number, y: number) => {
    const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g);
    const i0 = i & 255, i1 = (i + 1) & 255, j0 = (j & 255) << 8, j1 = ((j + 1) & 255) << 8;
    const a = v[i0 + j0], b = v[i1 + j0], c = v[i0 + j1], d = v[i1 + j1];
    return a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w;
  };
}
const hx = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

/* ---------- the ranges: a shaded relief ---------- */
type Relief = { w: number; h: number; mask: Uint8Array; lit: Float32Array; snow: Float32Array; air: Float32Array; grain: Float32Array; crests: P[][]; summit: P };

function relief(W: number, H: number): Relief {
  const w = Math.ceil(W), h = Math.ceil(H), n = w * h, phone = W < 640;
  const mask = new Uint8Array(n), lit = new Float32Array(n), snow = new Float32Array(n), air = new Float32Array(n), grain = new Float32Array(n);
  const R = rng(21), rid = noise2(31), gr = noise2(32), crests: P[][] = [];
  let summit: P = [W / 2, H * 0.1];
  // front to back, so every pixel is shaded once, by the nearest range
  const ranges = [
    { d: 0, base: H * 0.74, n: phone ? 3 : Math.max(4, Math.round(W / 300)), top: [0.1, 0.3], k: [0.75, 1.15] },
    { d: 1, base: H * 0.7, n: Math.max(3, Math.round(W / 250)), top: [0.16, 0.3], k: [0.6, 0.95] },
    { d: 2, base: H * 0.66, n: Math.max(4, Math.round(W / 170)), top: [0.24, 0.36], k: [0.5, 0.8] },
  ];
  for (const rg of ranges) {
    const nz = noise1(100 + rg.d * 17), pk = Array.from({ length: rg.n }, (_, i) => {
      const main = rg.d === 0 && i === Math.floor(rg.n / 2);
      return {
        cx: ((i + (rg.d === 1 ? 0.05 : rg.d === 2 ? 0.3 : 0.5)) / rg.n) * W + (R() - 0.5) * (W / rg.n) * 0.4,
        sy: H * (main ? rg.top[0] * 0.8 : rg.top[0] + R() * (rg.top[1] - rg.top[0])),
        kl: rg.k[0] + R() * (rg.k[1] - rg.k[0]), kr: rg.k[0] + R() * (rg.k[1] - rg.k[0]), main,
        ar: -0.3 + R() * 0.75, pl: 0.75 + R() * 0.5, pr: 0.75 + R() * 0.5,
      };
    });
    const top = new Float32Array(w), dom = new Float32Array(w), domY = new Float32Array(w), domA = new Float32Array(w), env = new Float32Array(w), crest: P[] = [];
    for (let x = 0; x < w; x++) {
      let e = Infinity, c = 0, cy = 0, ca = 0;
      for (const p of pk) {
        // each face is a little convex or concave, never a ruled line
        const dx = x < p.cx ? p.cx - x : x - p.cx, k = x < p.cx ? p.kl : p.kr, pw = x < p.cx ? p.pl : p.pr, S = 120;
        const y = p.sy + Math.pow(dx / S, pw) * S * k;
        if (y < e) { e = y; c = p.cx; cy = p.sy; ca = p.ar; }
      }
      const D = Math.max(0, rg.base - e), near = Math.min(1, Math.abs(x - c) / 30);
      // a fractal crest: shoulders, spires and notches, calmer right at the summit so it stays a point
      const jag = ((nz(x / 70) - 0.5) * 0.7 + (nz(x / 23 + 50) - 0.5) * 0.3 + (nz(x / 7 + 90) - 0.5) * 0.18 + (nz(x / 2.2 + 140) - 0.5) * 0.05) * D * near + (nz(x / 2.5 + 200) - 0.5) * 3;
      top[x] = Math.min(rg.base + 30, Math.max(e - 2, e + jag)); dom[x] = c; domY[x] = cy; domA[x] = ca; env[x] = e;
      crest.push([x, top[x]]);
    }
    crests.push(crest);
    void 0;
    if (rg.d === 0) { const m = pk.find((p) => p.main) || pk[0]; summit = [m.cx, top[Math.max(0, Math.min(w - 1, Math.round(m.cx)))]]; }
    const sl = noise1(300 + rg.d);
    for (let x = 0; x < w; x++) {
      const slope = (top[Math.min(w - 1, x + 3)] - top[Math.max(0, x - 3)]) / 6; // crest slope: >0 descends right
      for (let y = Math.max(0, Math.floor(top[x])); y < h; y++) {
        const i = y * w + x; if (mask[i]) continue;
        const depth = Math.max(0, y - env[x]), alt = (rg.base - y) / (H * 0.6);
        // the arete runs down from the summit at a slant and wanders, so light and shadow meet along a ridge
        const side = x < dom[x] + (y - domY[x]) * domA[x] + (nz(y / 18 + 400) - 0.5) * 16 ? -1 : 1;
        // fall-line coords: ribs and couloirs run down and away from the crest
        const u = x + side * depth * 0.55, v = y;
        let N = 0, a = 0.5, f = 1, prev = 1;
        for (let o = 0; o < 3; o++) { let q = 1 - Math.abs(rid((u * f) / 13, (v * f) / 70 + rg.d * 9) * 2 - 1); q *= q; N += q * a * prev; prev = q; a *= 0.5; f *= 2.1; }
        mask[i] = rg.d + 1; lit[i] = N; // N for now; turned into light below
        const snowline = 0.3 + (sl(x / 140) - 0.5) * 0.2 + rg.d * 0.05;
        let s = ss(snowline - 0.06, snowline + 0.08, alt) * (1 - ss(0.6, 0.8, N) * (alt > 0.85 ? 0.4 : 0.85));
        s = Math.max(s, ss(0.32, 0.12, N) * ss(snowline - 0.3, snowline, alt)); // snow down the gullies
        snow[i] = s;
        air[i] = rg.d * 0.34 + (rg.d ? 0.08 : 0) + ss(rg.base - (rg.base - top[x]) * 0.4, rg.base + 10, y) * 0.85;
        grain[i] = side * 0.45 - Math.max(-1, Math.min(1, slope)) * 0.15; // facing: <0 toward the light
        void a;
      }
    }
  }
  // light: the face's facing plus the ribs' own relief (difference of N across x), light from the upper left
  const out = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i]) continue;
    const l = x > 0 && mask[i - 1] === mask[i] ? lit[i - 1] : lit[i], r = x < w - 1 && mask[i + 1] === mask[i] ? lit[i + 1] : lit[i];
    const up = y > 0 && mask[i - w] === mask[i] ? lit[i - w] : lit[i];
    out[i] = Math.min(1, Math.max(0, 0.62 - grain[i] + (l - r) * 3.2 + (up - lit[i]) * 1.2));
    grain[i] = gr((x * 0.9 - y * 0.45) / 1.3, (x * 0.45 + y * 0.9) / 9); // pencil strokes, streaked down the slope
  }
  // soften the seams where one face meets the next: a small blur of the light within each range
  const soft = new Float32Array(n);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (!mask[i]) continue;
    let sum = 0, cnt = 0;
    for (let k = -3; k <= 3; k++) { const j = i + k; if (x + k >= 0 && x + k < w && mask[j] === mask[i]) { sum += out[j]; cnt++; } }
    soft[i] = sum / cnt;
  }
  return { w, h, mask, lit: soft, snow, air, grain, crests, summit };
}

function paintRelief(rf: Relief, pal: Pal, dpr: number): HTMLCanvasElement {
  const img = new ImageData(rf.w, rf.h), d = img.data;
  const sL = hx(pal.snowLit), sS = hx(pal.snowSh), rL = hx(pal.rockLit), rS = hx(pal.rockSh), hz = hx(pal.haze);
  for (let i = 0; i < rf.mask.length; i++) {
    if (!rf.mask[i]) continue;
    const l = rf.lit[i], s = rf.snow[i], a = Math.min(0.92, rf.air[i]), g = 1 - (rf.grain[i] - 0.5) * 0.18 * (1 - l);
    const ls = Math.pow(l, 0.8);
    for (let c = 0; c < 3; c++) {
      const sn = sS[c] + (sL[c] - sS[c]) * ls, rk = rS[c] + (rL[c] - rS[c]) * l;
      const v = (rk + (sn - rk) * s) * g;
      d[i * 4 + c] = v + (hz[c] - v) * a;
    }
    d[i * 4 + 3] = 255;
  }
  const small = document.createElement('canvas'); small.width = rf.w; small.height = rf.h; small.getContext('2d')!.putImageData(img, 0, 0);
  const cv = document.createElement('canvas'); cv.width = Math.round(rf.w * dpr); cv.height = Math.round(rf.h * dpr);
  const ctx = cv.getContext('2d')!; ctx.imageSmoothingQuality = 'high'; ctx.drawImage(small, 0, 0, cv.width, cv.height);
  // a fine graphite line along the two nearer crests, crisp at device resolution
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.lineJoin = 'round';
  rf.crests.forEach((cr, k) => {
    if (k > 0) return; // only the front crest gets a line; behind it the ranges are drawn by light alone
    ctx.strokeStyle = pal.crest; ctx.globalAlpha = k ? 0.3 : 0.6; ctx.lineWidth = k ? 0.7 : 0.9;
    // only where this range is the one you see: never across a nearer range
    ctx.beginPath(); let on = false;
    cr.forEach(([x, y]) => {
      const yy = Math.min(rf.h - 1, Math.max(0, Math.ceil(y) + 1)), vis = rf.mask[yy * rf.w + x] === k + 1;
      if (vis && on) ctx.lineTo(x, y + 0.3); else if (vis) ctx.moveTo(x, y + 0.3);
      on = vis;
    });
    ctx.stroke();
  });
  ctx.globalAlpha = 1;
  return cv;
}

/* ---------- weather: cloud wisps and the summit plume ---------- */
function puff(pal: Pal, wc: number, hc: number, dpr: number, seed: number, plume = false): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = Math.ceil(wc * dpr); cv.height = Math.ceil(hc * dpr);
  const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const R = rng(seed), c = hx(pal.cloud), N = plume ? 60 : 90;
  for (let k = 0; k < N; k++) {
    // plume: a stream thinning out to the right; cloud: a long low wisp, denser in the middle
    const t = plume ? Math.pow(R(), 0.7) : R(), x = plume ? t * wc : wc * (0.1 + t * 0.8);
    const y = plume ? hc * 0.35 + t * hc * 0.35 + (R() - 0.5) * hc * 0.3 * t : hc / 2 + (R() - 0.5) * hc * 0.45 * Math.sin(Math.PI * t);
    const rx = (plume ? 6 + t * 30 : 18 + R() * 40), ry = rx * (plume ? 0.35 : 0.3), a = (plume ? (1 - t) * 0.22 : 0.1 * Math.sin(Math.PI * t)) * (0.6 + R() * 0.8);
    const g = ctx.createRadialGradient(x, y, 0, x, y, rx);
    g.addColorStop(0, `rgba(${c[0]},${c[1]},${c[2]},${a})`); g.addColorStop(1, `rgba(${c[0]},${c[1]},${c[2]},0)`);
    ctx.save(); ctx.translate(x, y); ctx.scale(1, ry / rx); ctx.translate(-x, -y); ctx.fillStyle = g; ctx.fillRect(x - rx, y - rx, rx * 2, rx * 2); ctx.restore();
  }
  return cv;
}

/* ---------- the forest rows ---------- */
type Tree = { cx: number; base: number; top: number; h: number; w: number; row: number; seed: number };
function forest(W: number, H: number): Tree[] {
  const R = rng(5), phone = W < 640, trees: Tree[] = [];
  const rows = [
    { gap: phone ? 9 : 11, h: [H * 0.1, H * 0.17], top: [H * 0.62, H * 0.7] },
    { gap: phone ? 13 : 17, h: [H * 0.2, H * 0.32], top: [H * 0.66, H * 0.8] },
    { gap: phone ? 46 : 64, h: [H * 0.4, H * 0.62], top: [H * 0.3, H * 0.55] },
  ];
  rows.forEach((row, ri) => {
    let x = -20 - R() * row.gap;
    while (x < W + 30) {
      const edge = Math.abs(x / W - 0.5) * 2;
      // the near row frames the edges and thins out in the middle so the big peak shows
      if (ri === 2 && edge < 0.4 && R() < 0.75) { x += row.gap * 0.9; continue; }
      const hh = row.h[0] + (row.h[1] - row.h[0]) * (ri === 2 ? 0.35 + edge * 0.65 : R()) * (0.8 + R() * 0.3);
      const top = ri === 2 ? H - hh * 0.92 : row.top[0] + (row.top[1] - row.top[0]) * R();
      trees.push({ cx: x, base: H + 6, top, h: H + 6 - top, w: 0, row: ri, seed: Math.floor(R() * 1e6) });
      x += row.gap * (0.55 + R() * 0.8);
    }
  });
  return trees;
}

/* ---------- pencil ---------- */
function pathOf(ctx: CanvasRenderingContext2D, pts: P[]) { ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]); for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]); ctx.closePath(); }
// hatching: parallel strokes at an angle over a box, each a little uneven in length, weight and pressure
function hatch(ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number, ang: number, gap: number, col: string, alpha: number, width: number, R: () => number) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, rad = Math.hypot(x1 - x0, y1 - y0) / 2 + 4;
  ctx.strokeStyle = col; ctx.lineWidth = width; ctx.lineCap = 'round';
  for (let pass = 0; pass < 2; pass++) {
    ctx.globalAlpha = alpha * (pass ? 0.55 : 1); ctx.beginPath();
    for (let o = -rad + (pass ? gap / 2 : 0); o < rad; o += gap * (0.8 + R() * 0.4)) {
      const bx = cx + nx * o, by = cy + ny * o, a = -rad * (0.6 + R() * 0.4), b = rad * (0.6 + R() * 0.4), j = (R() - 0.5) * 0.8;
      ctx.moveTo(bx + dx * a + nx * j, by + dy * a + ny * j); ctx.lineTo(bx + dx * b - nx * j, by + dy * b - ny * j);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/* ---------- trees, grown branch by branch ---------- */
type Sprite = { cv: HTMLCanvasElement; ox: number; hc: number; tree: Tree };
const TREE_W = [0.3, 0.32, 0.34]; // half width as a share of height, per row

function paintTreeInto(ctx: CanvasRenderingContext2D, t: Tree, pal: Pal, ox: number, oy: number) {
  // local coords: x from the trunk, y down from the top of the sprite; (ox, oy) is where the tree's top sits
  const R = rng(t.seed), c = pal.rows[t.row], far = t.row === 0, near = t.row === 2;
  const h = t.h, w = h * TREE_W[t.row] * (0.8 + R() * 0.35), lean = (R() - 0.5) * w * 0.25;
  const crown = near ? h * (0.78 + R() * 0.1) : h * 0.95; // the near trees show a bit of bare trunk at the foot
  const trunkX = (y: number) => ox + lean * Math.pow(1 - y / h, 2); // the leader bends near the top
  // the trunk
  if (!far) { ctx.strokeStyle = pal.trunk; ctx.lineCap = 'round'; ctx.globalAlpha = 0.8; ctx.lineWidth = Math.max(1, w * (near ? 0.06 : 0.045));
  ctx.beginPath(); ctx.moveTo(trunkX(0), oy); for (let y = 0; y <= h + 10; y += 6) ctx.lineTo(trunkX(y), oy + y); ctx.stroke(); ctx.globalAlpha = 1; }
  // branches, top to bottom, each side on its own
  const n = far ? 7 + Math.floor(R() * 3) : near ? 13 + Math.floor(R() * 5) : 10 + Math.floor(R() * 3);
  const step = crown / n;
  let y = h * 0.02;
  while (y < crown) {
    const f = Math.min(1, y / crown), th = step * (0.75 + R() * 0.5);
    for (const s of R() < 0.5 ? [-1, 1] : [1, -1]) {
      if (f > 0.12 && R() < (near ? 0.12 : 0.06)) continue; // a missing branch
      const L = w * (0.12 + 0.88 * Math.pow(f, 0.85)) * (0.6 + R() * 0.6), a = 0.12 + 0.5 * f + R() * 0.18;
      const x0 = trunkX(y), y0 = oy + y, x1 = x0 + s * L * Math.cos(a), y1 = y0 + L * Math.sin(a);
      const mx = (x0 + x1) / 2, my = (y0 + y1) / 2 - L * 0.08 * (1 - f); // young branches arch up, old ones sag
      const P = (u: number): P => [(1 - u) * (1 - u) * x0 + 2 * (1 - u) * u * mx + u * u * x1, (1 - u) * (1 - u) * y0 + 2 * (1 - u) * u * my + u * u * y1];
      const hang = th * (far ? 0.9 : near ? 0.95 + R() * 0.4 : 0.8 + R() * 0.35), steps = far ? 4 : near ? 10 : 7;
      const top: P[] = [], bot: P[] = [];
      for (let k = 0; k <= steps; k++) {
        const u = k / steps, [px, py] = P(u);
        top.push([px, py - th * 0.18 * (1 - u)]);
        // the hanging needles: a ragged lower edge, longer near the trunk, a few long tufts
        const rag = (k % 2 ? 0.55 : 1) * (0.7 + R() * 0.6);
        bot.push([px + s * (R() - 0.5) * th * 0.3, py + hang * (1 - u * 0.75) * rag]);
      }
      const poly = [...top, ...bot.reverse()];
      ctx.save(); pathOf(ctx, poly);
      ctx.fillStyle = c.body; ctx.globalAlpha = far ? 0.85 : 0.95; ctx.fill(); ctx.globalAlpha = 1;
      if (!far) {
        ctx.clip();
        // needle strokes: hanging, a little outward; dark near the trunk and on the shadow side, body elsewhere
        const cnt = Math.ceil((L * hang) / (near ? 9 : 14));
        ctx.lineWidth = near ? 1 : 0.85;
        for (const [col, alpha, bias] of [[c.shade, 0.85, 0.35], [c.line, 0.55, 0.15]] as [string, number, number][]) {
          ctx.strokeStyle = col; ctx.globalAlpha = alpha; ctx.beginPath();
          for (let k = 0; k < cnt * (s > 0 ? 1.5 : 1); k++) {
            const u = Math.pow(R(), s > 0 ? 1.2 : 1 / bias + 0.5) * (s > 0 ? 1 : 0.8), [px, py] = P(u);
            const yy = py + R() * hang * (1 - u * 0.7), len = 2 + R() * th * 0.35;
            ctx.moveTo(px, yy); ctx.lineTo(px + s * len * 0.3, yy + len);
          }
          ctx.stroke();
        }
        // light along the top of the branch, mostly on the side facing the light
        ctx.strokeStyle = c.light; ctx.globalAlpha = s < 0 ? 0.9 : 0.45; ctx.beginPath();
        for (let k = 0; k < Math.ceil(L / (s < 0 ? 3 : 6)); k++) {
          const u = 0.15 + R() * 0.85, [px, py] = P(u), len = 2 + R() * 4;
          ctx.moveTo(px, py - th * 0.1); ctx.lineTo(px + s * len, py - th * 0.1 + len * 0.6);
        }
        ctx.stroke(); ctx.globalAlpha = 1;
      }
      ctx.restore();
    }
    y += th * (near ? 0.45 : 0.55);
  }
  // the leader: a fine pointed tip above the top branches
  ctx.strokeStyle = c.line; ctx.lineWidth = far ? 0.8 : 1; ctx.globalAlpha = 0.8;
  ctx.beginPath(); ctx.moveTo(trunkX(0), oy - h * 0.02); ctx.lineTo(trunkX(h * 0.06), oy + h * 0.06); ctx.stroke(); ctx.globalAlpha = 1;
  return w;
}

function tooth(ctx: CanvasRenderingContext2D, wpx: number, hpx: number, dpr: number, seed: number, density = 40) {
  ctx.save(); ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out'; ctx.fillStyle = '#000';
  const R = rng(seed), t = Math.max(1, Math.round(dpr));
  for (let k = 0; k < (wpx * hpx) / (density * t * t); k++) { ctx.globalAlpha = 0.12 + R() * 0.22; ctx.fillRect(Math.floor(R() * wpx), Math.floor(R() * hpx), t, t); }
  ctx.restore();
}

function sprite(t: Tree, pal: Pal, dpr: number, mist: number): Sprite {
  const wMax = t.h * TREE_W[t.row] * 1.3 + 8, pad = 6, wc = wMax * 2 + pad * 2, hc = t.h + pad;
  const cv = document.createElement('canvas'); cv.width = Math.ceil(wc * dpr); cv.height = Math.ceil(hc * dpr);
  const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  paintTreeInto(ctx, t, pal, wc / 2, pad);
  if (mist) { ctx.globalCompositeOperation = 'source-atop'; ctx.globalAlpha = mist; ctx.fillStyle = pal.mist; ctx.fillRect(0, 0, wc, hc); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
  tooth(ctx, cv.width, cv.height, dpr, t.seed);
  return { cv, ox: wc / 2, hc, tree: t };
}

type Layers = { range: HTMLCanvasElement; far: HTMLCanvasElement; floor: HTMLCanvasElement; mid: Sprite[]; near: Sprite[]; clouds: HTMLCanvasElement[]; plume: HTMLCanvasElement; summit: P };

function paintLayers(W: number, H: number, dpr: number, pal: Pal, rf: Relief): Layers {
  const mk = () => { const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d')!; x.setTransform(dpr, 0, 0, dpr, 0, 0); return { cv, x }; };
  const range = paintRelief(rf, pal, dpr), trees = forest(W, H);
  // the far forest is too far away to see the wind: baked, in haze, rising out of a soft band of mist
  const far = mk(), ctx = far.x;
  const g = ctx.createLinearGradient(0, H * 0.52, 0, H * 0.8);
  g.addColorStop(0, pal.haze + '00'); g.addColorStop(0.6, pal.haze + 'c0'); g.addColorStop(1, pal.haze + '00');
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.52, W, H * 0.28);
  trees.filter((t) => t.row === 0).forEach((t) => { ctx.save(); ctx.translate(t.cx, t.top); paintTreeInto(ctx, t, pal, 0, 0); ctx.restore(); });
  const m = ctx.createLinearGradient(0, H * 0.58, 0, H);
  m.addColorStop(0, pal.haze + '00'); m.addColorStop(0.2, pal.haze + '70'); m.addColorStop(1, pal.haze + '10'); ctx.fillStyle = m; ctx.fillRect(0, H * 0.58, W, H * 0.42);
  // the forest floor in deep shade, between the mid and near rows
  const fl = mk(), fr = rng(9), c = pal.rows[1];
  fl.x.beginPath(); fl.x.moveTo(0, H);
  for (let x = 0; x <= W; x += 3) fl.x.lineTo(x, H * 0.935 - (x % 2 ? fr() * H * 0.05 : fr() * H * 0.012)); // undergrowth, spiky
  fl.x.lineTo(W, H); fl.x.closePath(); fl.x.fillStyle = c.shade; fl.x.globalAlpha = 0.9; fl.x.fill(); fl.x.globalAlpha = 1; fl.x.clip();
  hatch(fl.x, 0, H * 0.82, W, H, 1.2, 1.8, pal.rows[2].shade, 0.6, 0.9, fr);
  tooth(fl.x, fl.cv.width, fl.cv.height, dpr, 78);
  // paper tooth over the ranges and far forest together
  tooth(range.getContext('2d')!, range.width, range.height, dpr, 77);
  return {
    range, far: far.cv, floor: fl.cv,
    mid: trees.filter((t) => t.row === 1).map((t) => sprite(t, pal, dpr, 0.12)),
    near: trees.filter((t) => t.row === 2).map((t) => sprite(t, pal, dpr, 0)),
    clouds: [0, 1, 2].map((k) => puff(pal, W * (0.35 + k * 0.08), H * 0.14, dpr, 500 + k)),
    plume: puff(pal, H * 0.55, H * 0.16, dpr, 600, true), summit: rf.summit,
  };
}

// one tree, bent by the wind: k is how far the crown moves, as a share of the tree's height
function drawBent(ctx: CanvasRenderingContext2D, s: Sprite, k: number, dpr: number, bands: number) {
  const t = s.tree, hc = s.hc, off = (hh: number) => k * hh * hh / t.h; // the bend grows with height squared
  for (let b = 0; b < bands; b++) {
    const y0 = (hc * b) / bands, y1 = (hc * (b + 1)) / bands; // heights above the foot
    const c = (off(y1) - off(y0)) / (y1 - y0), o0 = off(y0);
    ctx.setTransform(dpr, 0, -c * dpr, dpr, dpr * (t.cx + o0 - c * y0), dpr * t.base);
    // sprite rows for this band, 1 device px of overlap so no seam shows
    const r0 = Math.max(0, Math.floor(s.cv.height * (1 - y1 / hc)) - 1), r1 = Math.min(s.cv.height, Math.ceil(s.cv.height * (1 - y0 / hc)) + 1);
    ctx.drawImage(s.cv, 0, r0, s.cv.width, r1 - r0, -s.ox, -hc + r0 / dpr, s.cv.width / dpr, (r1 - r0) / dpr);
  }
}

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ctx = cv.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, rf: Relief | null = null, cache: (Layers | null)[] = [null, null, null], started = reduce, t = reduce ? REVEAL_S : 0;
  let vis = false, T = 0, last = -1, theme = -1;
  const gust = noise1(404), flick = noise1(405);
  const layers = (i: number) => (cache[i] ||= paintLayers(W, H, dpr, PAL[i], (rf ||= relief(W, H))));

  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    if (bw === W && bh === H) return;
    dpr = Math.min(devicePixelRatio || 1, 3); W = bw; H = bh;
    cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
    rf = null; cache = [null, null, null]; last = -1; onDirty();
  }
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { vis = es[0].isIntersecting; if (vis && !started) started = true; if (vis) { last = -1; onDirty(); } }, { threshold: 0.2 });
  io.observe(cv);

  // the wind at a point: a slow sway everywhere, plus gusts that roll across from the left
  const wind = (x: number, seed: number) => Math.sin(T * 1.1 + x * 0.006 + (seed % 100) * 0.06) * 0.35 + (gust(x / 260 - T * 0.32) - 0.45) * 1.6;

  return {
    render(now, dt, w) {
      if (!W || !vis) return;
      const th = w.indexOf(Math.max(...w));
      if (th !== theme) { theme = th; last = -1; }
      if (started && t < REVEAL_S) t = Math.min(REVEAL_S, t + dt);
      if (!reduce) T += dt;
      if (!reduce || t < REVEAL_S) onDirty();
      if (last >= 0 && ((reduce && t >= REVEAL_S) || now - last < 33)) return; // ~30 fps is plenty for wind
      last = now;
      const L = layers(theme), pal = PAL[theme];
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(L.range, 0, 0); ctx.globalCompositeOperation = 'source-over';
      // spindrift off the main summit: it streams, thins and gathers again with the wind
      const [sx, sy] = L.summit, pw = L.plume.width / dpr, ph = L.plume.height / dpr, gs = reduce ? 0.5 : flick(T * 0.6);
      ctx.globalAlpha = 0.45 + gs * 0.55;
      ctx.setTransform(dpr * (0.8 + gs * 0.45), 0, 0, dpr, dpr * (sx - 2), dpr * (sy - ph * 0.38));
      ctx.drawImage(L.plume, 0, 0, pw, ph);
      // cloud wisps drifting across the ranges, slow, wrapping round
      L.clouds.forEach((c, k) => {
        const cw = c.width / dpr, sp = 5 + k * 3, x = ((k * 0.37 * (W + cw) + T * sp) % (W + cw)) - cw;
        ctx.globalAlpha = pal.cloudA; ctx.setTransform(dpr, 0, 0, dpr, dpr * x, dpr * H * (0.3 + k * 0.1));
        ctx.drawImage(c, 0, 0, cw, c.height / dpr);
      });
      ctx.globalAlpha = 1; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.far, 0, 0);
      for (const s of L.mid) drawBent(ctx, s, reduce ? 0 : 0.014 * wind(s.tree.cx, s.tree.seed), dpr, 3);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.drawImage(L.floor, 0, 0);
      for (const s of L.near) drawBent(ctx, s, reduce ? 0 : 0.022 * wind(s.tree.cx, s.tree.seed), dpr, 6);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      const p = t / REVEAL_S, e = 1 - (1 - p) ** 3;
      if (e < 1) {
        // the reveal: a soft edge sweeping left to right
        const X = e * cv.width * 1.25, soft = cv.width * 0.25, g = ctx.createLinearGradient(X - soft, 0, X, 0);
        g.addColorStop(0, '#000'); g.addColorStop(1, '#0000');
        ctx.globalCompositeOperation = 'destination-in'; ctx.fillStyle = g; ctx.fillRect(0, 0, cv.width, cv.height);
        ctx.globalCompositeOperation = 'source-over';
      }
    },
    stop() { ro.disconnect(); io.disconnect(); },
  };
}
