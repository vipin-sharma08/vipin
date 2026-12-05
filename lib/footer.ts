// Footer: the Himalaya as a coloured-pencil drawing that lives. Snow peaks at the back (lit faces near paper,
// shadow faces hatched blue-grey, rock flecks), a pale far range, then three rows of conifers with aerial
// perspective: misty blue-green far away, deep green up close. Each tree is grown branch by branch the way a
// deodar or fir grows: a leaning leader, uneven branches on each side that droop more lower down, gaps where a
// branch is missing, and ragged needle masses hanging from every branch, shaded with pencil strokes (dark near
// the trunk and under each branch, light along the lit upper left). No two trees match.
// The peaks, mist, far forest and forest floor are painted once into offscreen layers; every mid and near tree is
// its own sprite. Each frame the trees bend in the wind (a slow sway plus gusts rolling left to right), drawn in
// horizontal bands with piecewise shear so the crown bends more than the foot. ~30 fps, only while on screen,
// still under prefers-reduced-motion. Revealed left to right the first time the footer scrolls into view.

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };
type P = [number, number];
type Pal = {
  snow: string; snowShade: string; rock: string; rockDark: string; line: string; back: string; backShade: string;
  rows: { body: string; shade: string; light: string; line: string }[]; trunk: string; mist: string; peak: string; haze: string;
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
    trunk: '#4a3628', mist: '#f6f8f9', peak: '#f6f8f9', haze: '#f6f8f9',
  },
  {
    snow: '#a9b6d2', snowShade: '#1c2340', rock: '#2c3552', rockDark: '#161c33', line: '#8d9abb', back: '#262d4a', backShade: '#1a2038',
    rows: [
      { body: '#1f3340', shade: '#172734', light: '#33505a', line: '#2b4450' },
      { body: '#1b3a2c', shade: '#10261d', light: '#356450', line: '#0b1a14' },
      { body: '#173426', shade: '#0b1c14', light: '#3f7a5c', line: '#04100a' },
    ],
    trunk: '#2a2018', mist: '#05070d', peak: '#46517a', haze: '#262e4c',
  },
  {
    snow: '#e4e9ee', snowShade: '#a7b3be', rock: '#7f8a96', rockDark: '#58636f', line: '#4a5560', back: '#c6ced6', backShade: '#a8b3bd',
    rows: [
      { body: '#a5b9b5', shade: '#8aa29f', light: '#c8d7d3', line: '#7b9290' },
      { body: '#5d8a76', shade: '#41695a', light: '#8db3a0', line: '#2c4d40' },
      { body: '#365f49', shade: '#1e3c2c', light: '#6c9a6a', line: '#10241a' },
    ],
    trunk: '#4e3a2c', mist: '#eef1f2', peak: '#eef1f2', haze: '#eef1f2',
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
type Tree = { cx: number; base: number; top: number; h: number; w: number; row: number; seed: number };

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
      trees.push({ cx: x, base: H + 6, top, h: H + 6 - top, w: 0, row: ri, seed: Math.floor(R() * 1e6) });
      x += row.gap * (0.55 + R() * 0.8);
    }
  });
  return { peaks, trees };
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
  const R = rng(p.seed), poly: P[] = [...p.outline, [p.outline[p.outline.length - 1][0], p.base + 240], [p.outline[0][0], p.base + 240]];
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
  g.addColorStop(0, pal.haze + '00'); g.addColorStop(1, pal.haze + 'ee');
  ctx.fillStyle = g; ctx.fillRect(x0, p.base - hgt * 0.35, x1 - x0, hgt * 0.35 + 250);
  ctx.restore();
  outline(ctx, p.outline, p.back ? pal.backShade : pal.line, p.back ? 0.8 : 1.1, p.back ? 0.6 : 0.85, R);
  if (!p.back) outline(ctx, p.arete.slice(0, 8), pal.line, 0.8, 0.5, R);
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

type Layers = { bg: HTMLCanvasElement; floor: HTMLCanvasElement; mid: Sprite[]; near: Sprite[] };

function paintLayers(W: number, H: number, dpr: number, pal: Pal): Layers {
  const mk = () => { const cv = document.createElement('canvas'); cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); const x = cv.getContext('2d')!; x.setTransform(dpr, 0, 0, dpr, 0, 0); return { cv, x }; };
  const { peaks, trees } = layout(W, H), bg = mk(), ctx = bg.x;
  peaks.filter((p) => p.back).forEach((p) => paintPeak(ctx, p, pal));
  peaks.filter((p) => !p.back).forEach((p) => paintPeak(ctx, p, pal));
  // a soft band of mist where the range meets the forest, fading out both ways
  const g = ctx.createLinearGradient(0, H * 0.48, 0, H * 0.78);
  g.addColorStop(0, pal.haze + '00'); g.addColorStop(0.55, pal.haze + 'b0'); g.addColorStop(1, pal.haze + '00');
  ctx.fillStyle = g; ctx.fillRect(0, H * 0.48, W, H * 0.3);
  // the far forest is too far away to see the wind: painted straight into the background, in haze
  trees.filter((t) => t.row === 0).forEach((t) => { ctx.save(); ctx.translate(t.cx, t.top); paintTreeInto(ctx, t, pal, 0, 0); ctx.restore(); });
  const m = ctx.createLinearGradient(0, H * 0.55, 0, H);
  m.addColorStop(0, pal.haze + '00'); m.addColorStop(0.2, pal.haze + '70'); m.addColorStop(1, pal.haze + '10'); ctx.fillStyle = m; ctx.fillRect(0, H * 0.55, W, H * 0.45);
  tooth(ctx, bg.cv.width, bg.cv.height, dpr, 77);
  // the forest floor in deep shade, between the mid and near rows
  const fl = mk(), fr = rng(9), c = pal.rows[1];
  fl.x.beginPath(); fl.x.moveTo(0, H);
  for (let x = 0; x <= W; x += 3) fl.x.lineTo(x, H * 0.935 - (x % 2 ? fr() * H * 0.05 : fr() * H * 0.012)); // undergrowth, spiky
  fl.x.lineTo(W, H); fl.x.closePath(); fl.x.fillStyle = c.shade; fl.x.globalAlpha = 0.9; fl.x.fill(); fl.x.globalAlpha = 1; fl.x.clip();
  hatch(fl.x, 0, H * 0.82, W, H, 1.2, 1.8, pal.rows[2].shade, 0.6, 0.9, fr);
  tooth(fl.x, fl.cv.width, fl.cv.height, dpr, 78);
  return {
    bg: bg.cv, floor: fl.cv,
    mid: trees.filter((t) => t.row === 1).map((t) => sprite(t, pal, dpr, 0.12)),
    near: trees.filter((t) => t.row === 2).map((t) => sprite(t, pal, dpr, 0)),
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
  let W = 0, H = 0, dpr = 1, cache: (Layers | null)[] = [null, null, null], started = reduce, t = reduce ? REVEAL_S : 0;
  let vis = false, T = 0, last = -1, theme = -1;
  const gust = noise1(404);
  const layers = (i: number) => (cache[i] ||= paintLayers(W, H, dpr, PAL[i]));

  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    if (bw === W && bh === H) return;
    dpr = Math.min(devicePixelRatio || 1, 3); W = bw; H = bh;
    cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
    cache = [null, null, null]; last = -1; onDirty();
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
      if (last >= 0 && (reduce && t >= REVEAL_S || now - last < 33)) return; // ~30 fps is plenty for wind
      last = now;
      const L = layers(theme);
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'copy'; ctx.drawImage(L.bg, 0, 0); ctx.globalCompositeOperation = 'source-over';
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
