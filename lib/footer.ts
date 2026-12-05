// Footer: the Himalaya as a coloured-pencil drawing. Snow peaks at the back (lit faces left almost paper white,
// shadow faces hatched blue-grey, rock streaked down the fall lines), then three rows of conifers with aerial
// perspective: pale misty blue-green far away, deep green up close. Every tree is a real conifer silhouette
// (pointed top, tiered drooping skirts, a trunk), shaded the way a pencil shades: hatching in the body colour,
// darker hatching under each skirt and on the side away from the light (upper left), light strokes along the
// lit edges, a selective darker outline, and paper tooth knocked out of the pigment at the end.
// The scene is painted once per size and theme into an offscreen canvas, then revealed left to right the first
// time the footer scrolls into view, like a hand sweeping across the page. After that it holds still.

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };
type P = [number, number];
type Pal = {
  snow: string; snowShade: string; rock: string; rockDark: string; line: string; back: string; backShade: string;
  rows: { body: string; shade: string; light: string; line: string }[]; trunk: string; mist: string; peak: string;
};

// day, night, monsoon. Day matches the old footer's greens and snow; night is moonlit; monsoon is wetter and greyer
const PAL: Pal[] = [
  {
    snow: '#e9eef6', snowShade: '#aebad0', rock: '#8a92a8', rockDark: '#5f6782', line: '#4b5469', back: '#c9cde0', backShade: '#a9afc9',
    rows: [
      { body: '#a7c3bd', shade: '#87a9a6', light: '#cfe1da', line: '#7d9c98' },
      { body: '#5f9a7c', shade: '#3d775f', light: '#94c3a4', line: '#295847' },
      { body: '#3a6f4c', shade: '#1d442b', light: '#77ab64', line: '#0e2420' },
    ],
    trunk: '#5a3d28', mist: '#f6f8f9', peak: '#f6f8f9',
  },
  {
    snow: '#a9b6d2', snowShade: '#1c2340', rock: '#2c3552', rockDark: '#161c33', line: '#8d9abb', back: '#262d4a', backShade: '#1a2038',
    rows: [
      { body: '#1f3340', shade: '#172734', light: '#33505a', line: '#2b4450' },
      { body: '#1b3a2c', shade: '#10261d', light: '#356450', line: '#0b1a14' },
      { body: '#173426', shade: '#0b1c14', light: '#3f7a5c', line: '#04100a' },
    ],
    trunk: '#2a2018', mist: '#05070d', peak: '#46517a',
  },
  {
    snow: '#e4e9ee', snowShade: '#a7b3be', rock: '#7f8a96', rockDark: '#58636f', line: '#4a5560', back: '#c6ced6', backShade: '#a8b3bd',
    rows: [
      { body: '#a5b9b5', shade: '#8aa29f', light: '#c8d7d3', line: '#7b9290' },
      { body: '#5d8a76', shade: '#41695a', light: '#8db3a0', line: '#2c4d40' },
      { body: '#365f49', shade: '#1e3c2c', light: '#6c9a6a', line: '#10241a' },
    ],
    trunk: '#4e3a2c', mist: '#eef1f2', peak: '#eef1f2',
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

/* ---------- the scene, as shapes in CSS px ---------- */
type Peak = { outline: P[]; cx: number; top: number; base: number; arete: P[]; back: boolean; seed: number };
type Tree = { poly: P[]; cx: number; top: number; h: number; w: number; row: number; tiers: number[]; seed: number };

function layout(W: number, H: number) {
  const R = rng(5), phone = W < 640, peaks: Peak[] = [], trees: Tree[] = [];
  const base = H * 0.66;
  // two ranges: a pale one far behind, the main peaks in front
  for (const back of [true, false]) {
    const n = back ? Math.max(3, Math.round(W / 240)) : phone ? 2 : Math.max(3, Math.round(W / 380));
    for (let i = 0; i < n; i++) {
      const cx = ((i + (back ? 0.15 : 0.5)) / n) * W + (R() - 0.5) * (W / n) * 0.35;
      const main = !back && i === Math.floor(n / 2);
      const top = H * (back ? 0.2 + R() * 0.12 : main ? 0.08 : 0.15 + R() * 0.1);
      const hgt = base - top, kL = 0.62 + R() * 0.25, kR = 0.55 + R() * 0.25, seed = 100 + i * 7 + (back ? 50 : 0);
      const nz = noise1(seed), outline: P[] = [];
      const L = hgt / kL, Rr = hgt / kR;
      for (let x = cx - L; x <= cx + Rr; x += 3) {
        const d = x < cx ? (cx - x) / L : (x - cx) / Rr;
        // shoulders and a ragged crest, strongest halfway down
        const y = top + d * hgt + (nz(x / 26) - 0.5) * hgt * 0.22 * Math.sin(Math.PI * Math.min(1, d * 1.2)) + (nz(x / 7 + 40) - 0.5) * 5 * d;
        outline.push([x, Math.min(base + 4, Math.max(top, y))]);
      }
      const arete: P[] = [];
      for (let k = 0; k <= 12; k++) { const t = k / 12; arete.push([cx + t * hgt * 0.32 + (nz(t * 6 + 9) - 0.5) * 14 * t, top + t * hgt]); }
      peaks.push({ outline, cx, top, base, arete, back, seed });
    }
  }
  // conifers in three rows, back to front
  const rows = [
    { gap: phone ? 9 : 11, h: [H * 0.12, H * 0.2], top: [H * 0.58, H * 0.66] },
    { gap: phone ? 13 : 17, h: [H * 0.22, H * 0.36], top: [H * 0.6, H * 0.76] },
    { gap: phone ? 46 : 64, h: [H * 0.45, H * 0.7], top: [H * 0.3, H * 0.55] },
  ];
  rows.forEach((row, ri) => {
    let x = -20 - R() * row.gap;
    while (x < W + 30) {
      const edge = Math.abs(x / W - 0.5) * 2;
      // the near row frames the edges and thins out in the middle so the big peak shows
      if (ri === 2 && edge < 0.4 && R() < 0.75) { x += row.gap * 0.9; continue; }
      const hh = row.h[0] + (row.h[1] - row.h[0]) * (ri === 2 ? 0.35 + edge * 0.65 : R()) * (0.8 + R() * 0.3);
      const top = ri === 2 ? H - hh * 0.92 : row.top[0] + (row.top[1] - row.top[0]) * R();
      trees.push(conifer(x, top, ri === 2 ? hh : Math.max(hh, H * 1.02 - top), ri, R, hh));
      x += row.gap * (0.55 + R() * 0.8);
    }
  });
  return { peaks, trees };
}

// a conifer: pointed top, tiered drooping skirts that widen downwards, a short trunk below the last skirt
function conifer(cx: number, top: number, fullH: number, row: number, R: () => number, crownH: number): Tree {
  const h = Math.min(fullH, crownH * 1.15), w = h * (row === 2 ? 0.2 : 0.24) * (0.85 + R() * 0.3);
  const n = row === 0 ? 4 + Math.floor(R() * 2) : row === 1 ? 6 + Math.floor(R() * 2) : 8 + Math.floor(R() * 3);
  const crown = h * (row === 2 ? 0.9 : 0.97), right: P[] = [], tiers: number[] = [];
  right.push([cx, top]);
  let prevNotch: P = [cx, top];
  for (let i = 1; i <= n; i++) {
    const f = i / n, y = top + crown * Math.pow(f, 0.92), wi = w * Math.pow(f, 0.85) * (0.88 + R() * 0.24);
    const th = crown / n, tip: P = [cx + wi, y + th * (0.12 + R() * 0.1)];
    // upper surface of the branch: a convex sweep out and down to the drooping tip
    const c1: P = [prevNotch[0] + (tip[0] - prevNotch[0]) * 0.45, prevNotch[1] + th * 0.05];
    const steps = row === 0 ? 3 : 6;
    for (let s = 1; s <= steps; s++) {
      const t = s / steps, a = (1 - t) * (1 - t), b = 2 * (1 - t) * t, c = t * t;
      const fr = row > 0 && s < steps && s % 2 ? th * (row === 2 ? 0.16 : 0.1) * (0.6 + R() * 0.8) : 0; // needle fronds
      right.push([a * prevNotch[0] + b * c1[0] + c * tip[0] + fr * 0.4, a * prevNotch[1] + b * c1[1] + c * tip[1] + fr]);
    }
    // a frond or two hanging under the tip on the near trees
    if (row === 2) right.push([tip[0] - wi * 0.12, tip[1] + th * 0.12]);
    const notch: P = i < n ? [cx + wi * (0.42 + R() * 0.12), y - th * 0.02] : [cx + Math.max(2, w * 0.07), y];
    right.push(notch); tiers.push(y); prevNotch = notch;
  }
  const trunkW = Math.max(1.5, w * 0.07), foot = top + h + 40;
  right.push([cx + trunkW, foot]);
  const left = right.slice(1).reverse().map(([x, y], k, arr): P => [2 * cx - x + (k === arr.length - 1 ? 0 : (R() - 0.5) * w * 0.06), y]);
  return { poly: [...right, ...left], cx, top, h, w, row, tiers, seed: Math.floor(R() * 1e6) };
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
// a soft pencil outline: the line drawn twice, a hair apart, at uneven pressure
function outline(ctx: CanvasRenderingContext2D, pts: P[], col: string, width: number, alpha: number, R: () => number) {
  ctx.strokeStyle = col; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (let pass = 0; pass < 2; pass++) {
    const o = pass ? 0.6 : 0; ctx.lineWidth = width * (pass ? 0.7 : 1);
    for (let i = 0; i < pts.length - 1; i += 8) {
      ctx.globalAlpha = alpha * (pass ? 0.4 : 0.75 + R() * 0.25); ctx.beginPath(); ctx.moveTo(pts[i][0] + o, pts[i][1] + o);
      for (let k = i + 1; k <= Math.min(pts.length - 1, i + 8); k++) ctx.lineTo(pts[k][0] + o, pts[k][1] + o);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

function paintPeak(ctx: CanvasRenderingContext2D, p: Peak, pal: Pal) {
  const R = rng(p.seed), poly: P[] = [...p.outline, [p.outline[p.outline.length - 1][0], p.base + 40], [p.outline[0][0], p.base + 40]];
  const x0 = p.outline[0][0], x1 = p.outline[p.outline.length - 1][0], hgt = p.base - p.top;
  ctx.save(); pathOf(ctx, poly);
  // knock out whatever is behind, so a nearer peak hides the far range
  ctx.fillStyle = p.back ? pal.mist : pal.peak; ctx.fill(); ctx.clip();
  // the page shows through as snow; a whisper of cool tone over the lit face
  hatch(ctx, x0, p.top, x1, p.base + 40, -1.0, 3.6, p.back ? pal.back : pal.snow, p.back ? 0.45 : 0.35, 0.8, R);
  // shadow face: everything right of the arete, hatched blue-grey along the fall line
  ctx.save(); ctx.beginPath(); ctx.moveTo(p.arete[0][0], p.arete[0][1] - 4);
  p.arete.forEach(([x, y]) => ctx.lineTo(x, y)); ctx.lineTo(x1 + 10, p.base + 40); ctx.lineTo(x1 + 10, p.top - 10); ctx.closePath(); ctx.clip();
  hatch(ctx, x0, p.top, x1 + 10, p.base + 40, 1.05, 1.7, p.back ? pal.backShade : pal.snowShade, p.back ? 0.5 : 0.85, 1, R);
  ctx.restore();
  if (!p.back) {
    // rock: streaks down the fall lines, sparse up high where the snow lies, dense lower down
    const nz = noise1(p.seed + 3);
    ctx.lineCap = 'round';
    for (let k = 0; k < (x1 - x0) * 1.1; k++) {
      const x = x0 + R() * (x1 - x0), t = Math.pow(R(), 0.6), y = p.top + hgt * (0.2 + t * 0.8);
      if (nz(x / 14) < 0.72 - t * 0.3) continue;
      const lit = x < p.cx + (y - p.top) * 0.32, len = 2.5 + R() * 5, a = lit ? 2.05 : 1.1;
      ctx.strokeStyle = lit ? pal.rock : pal.rockDark; ctx.globalAlpha = 0.3 + R() * 0.35; ctx.lineWidth = 1 + R() * 0.8;
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len); ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  // mist at the foot of the range
  const g = ctx.createLinearGradient(0, p.base - hgt * 0.35, 0, p.base);
  g.addColorStop(0, pal.mist + '00'); g.addColorStop(1, pal.mist + 'ee');
  ctx.fillStyle = g; ctx.fillRect(x0, p.base - hgt * 0.35, x1 - x0, hgt * 0.35 + 50);
  ctx.restore();
  outline(ctx, p.outline, p.back ? pal.backShade : pal.line, p.back ? 0.8 : 1.1, p.back ? 0.6 : 0.85, R);
  if (!p.back) outline(ctx, p.arete.slice(0, 8), pal.line, 0.8, 0.5, R);
}

function paintTree(ctx: CanvasRenderingContext2D, t: Tree, pal: Pal) {
  const R = rng(t.seed), c = pal.rows[t.row], x0 = t.cx - t.w * 1.2, x1 = t.cx + t.w * 1.2, y0 = t.top - 2, y1 = t.top + t.h + 40;
  const fine = t.row === 2 ? 1.0 : t.row === 1 ? 0.9 : 0.8, gap = t.row === 2 ? 2.1 : t.row === 1 ? 1.8 : 1.6;
  ctx.save(); pathOf(ctx, t.poly);
  // a light base layer so little paper shows through the pigment, then the hatching on top
  ctx.globalAlpha = t.row === 0 ? 0.55 : 0.7; ctx.fillStyle = c.body; ctx.fill(); ctx.globalAlpha = 1;
  ctx.clip();
  hatch(ctx, x0, y0, x1, y1, -1.15 + (R() - 0.5) * 0.2, gap, c.body, 0.7 + R() * 0.3, fine, R);
  // away from the light: the right half, and a band under each skirt
  ctx.save(); ctx.beginPath(); ctx.rect(t.cx - t.w * 0.05, y0, t.w * 1.4, y1 - y0); ctx.clip();
  hatch(ctx, x0, y0, x1, y1, 1.15, gap * 1.1, c.shade, 0.85, fine, R); ctx.restore();
  for (let i = 0; i < t.tiers.length - 1; i++) {
    const y = t.tiers[i], th = t.tiers[i + 1] - y;
    ctx.save(); ctx.beginPath(); ctx.rect(x0, y + th * 0.02, x1 - x0, th * 0.38); ctx.clip();
    hatch(ctx, x0, y, x1, y + th * 0.4, 1.15, gap * 0.9, c.shade, 0.75, fine, R); ctx.restore();
  }
  ctx.restore();
  // the trunk, where it shows under the last skirt
  if (t.row > 0) {
    const yb = t.tiers[t.tiers.length - 1], tw = Math.max(1.5, t.w * 0.07);
    ctx.fillStyle = pal.trunk; ctx.globalAlpha = 0.85; ctx.fillRect(t.cx - tw, yb, tw * 2, 60); ctx.globalAlpha = 1;
  }
  // lit edges: short light strokes along the upper left of each skirt
  if (t.row > 0) {
    ctx.strokeStyle = c.light; ctx.lineCap = 'round'; ctx.lineWidth = fine; ctx.globalAlpha = 0.8; ctx.beginPath();
    const th = t.tiers.length > 1 ? t.tiers[1] - t.tiers[0] : t.h / 4;
    for (let i = 0; i < t.tiers.length; i++) {
      const y = t.tiers[i], wi = t.w * Math.pow((i + 1) / t.tiers.length, 0.85);
      for (let k = 0; k < 3 + t.row; k++) {
        const u = 0.2 + R() * 0.7, sx = t.cx - wi * u, sy = y - th * (0.55 - u * 0.5);
        ctx.moveTo(sx, sy); ctx.lineTo(sx - 3 - R() * 4, sy + 2 + R() * 3);
      }
    }
    ctx.stroke(); ctx.globalAlpha = 1;
  }
  // a selective outline: darker on the shadow side
  const half = Math.floor(t.poly.length / 2);
  outline(ctx, t.poly.slice(0, half), c.line, t.row === 2 ? 1.1 : 0.8, t.row === 0 ? 0.35 : 0.8, R);
  outline(ctx, t.poly.slice(half), c.line, t.row === 2 ? 0.9 : 0.7, t.row === 0 ? 0.2 : 0.45, R);
}

function paintScene(W: number, H: number, dpr: number, pal: Pal): HTMLCanvasElement {
  const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
  const ctx = cv.getContext('2d')!; ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const { peaks, trees } = layout(W, H);
  peaks.filter((p) => p.back).forEach((p) => paintPeak(ctx, p, pal));
  peaks.filter((p) => !p.back).forEach((p) => paintPeak(ctx, p, pal));
  // a soft band of mist between the range and the forest
  const g = ctx.createLinearGradient(0, H * 0.5, 0, H * 0.68);
  g.addColorStop(0, pal.mist + '00'); g.addColorStop(1, pal.mist + 'aa'); ctx.fillStyle = g; ctx.fillRect(0, H * 0.5, W, H * 0.2);
  for (const row of [0, 1, 2]) {
    if (row === 2) { // the forest floor in deep shade, so the near trees stand in a wood, not on a white page
      const fl = rng(9), c = pal.rows[1];
      ctx.save(); ctx.beginPath(); ctx.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) ctx.lineTo(x, H * 0.9 - fl() * H * 0.04);
      ctx.lineTo(W, H); ctx.closePath(); ctx.fillStyle = c.shade; ctx.globalAlpha = 0.85; ctx.fill(); ctx.globalAlpha = 1; ctx.clip();
      hatch(ctx, 0, H * 0.8, W, H, 1.15, 1.8, pal.rows[2].shade, 0.6, 0.9, fl); ctx.restore();
    }
    trees.filter((t) => t.row === row).forEach((t) => paintTree(ctx, t, pal));
    if (row < 2) { // aerial perspective: each row sits in a little haze
      const m = ctx.createLinearGradient(0, H * 0.55, 0, H);
      m.addColorStop(0, pal.mist + (row ? '30' : '60')); m.addColorStop(1, pal.mist + '00'); ctx.fillStyle = m; ctx.fillRect(0, H * 0.55, W, H * 0.45);
    }
  }
  // paper tooth: tiny flecks knocked out of the pigment, the grain of a pencil on paper
  ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'destination-out';
  const R = rng(77), tooth = Math.max(1, Math.round(dpr));
  ctx.fillStyle = '#000';
  for (let k = 0; k < (cv.width * cv.height) / (40 * tooth * tooth); k++) {
    ctx.globalAlpha = 0.12 + R() * 0.22; ctx.fillRect(Math.floor(R() * cv.width), Math.floor(R() * cv.height), tooth, tooth);
  }
  ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
  return cv;
}

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ctx = cv.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, cache: (HTMLCanvasElement | null)[] = [null, null, null], started = reduce, t = reduce ? REVEAL_S : 0;
  let drawn = '', vis = false;
  const scene = (i: number) => (cache[i] ||= paintScene(W, H, dpr, PAL[i]));

  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    if (bw === W && bh === H) return;
    dpr = Math.min(devicePixelRatio || 1, 3); W = bw; H = bh;
    cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
    cache = [null, null, null]; drawn = ''; onDirty();
  }
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { vis = es[0].isIntersecting; if (vis && !started) started = true; if (vis) onDirty(); }, { threshold: 0.25 });
  io.observe(cv);

  return {
    render(_now, dt, w) {
      if (!W || !vis) return;
      if (started && t < REVEAL_S) { t = Math.min(REVEAL_S, t + dt); onDirty(); }
      const p = t / REVEAL_S, e = 1 - (1 - p) ** 3, key = w.map((v) => v.toFixed(2)).join() + e.toFixed(3);
      if (key === drawn) return;
      drawn = key;
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.globalAlpha = 1;
      // the theme with the most weight underneath, the others laid over while the sky changes
      const order = [0, 1, 2].sort((a, b) => w[b] - w[a]);
      order.forEach((i, k) => {
        if (k && w[i] < 0.02) return;
        ctx.globalAlpha = k ? w[i] : 1; ctx.drawImage(scene(i), 0, 0); ctx.globalCompositeOperation = 'source-over';
      });
      ctx.globalAlpha = 1;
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
