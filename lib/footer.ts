// Footer: the Himalaya as one continuous pen line, the way a person draws a landscape without lifting the pen.
// The stroke starts at the left edge, rides the ridge of the range to the right edge (dipping into a gully on the
// big peaks, the way a hand marks a snow face), drops to the forest and comes back right to left through the
// conifers, tier by tier, up one side of each tree and down the other. Points are joined with centripetal
// Catmull-Rom splines and wobbled by smooth low-frequency noise, so the line is round and human, never pixelated.
// Pencil feel: pressure varies along the stroke and a faint second pass sits a hair off the first.
// It draws itself in once, when the footer first scrolls into view, then holds still (nothing moves under text).
// A plain 2D canvas at native DPR. The sky engine calls render() every frame; it only paints while drawing.

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };
type P = [number, number];

// ink per theme: day, night, monsoon (mixed by the engine's theme weights)
const INK: number[][] = [[27, 42, 74], [196, 208, 228], [42, 58, 70]];
const DRAW_S = 5.2; // seconds for the pen to cross the whole scene

function rng(seed: number) {
  let s = seed >>> 0;
  return () => { s = (s + 0x6d2b79f5) >>> 0; let t = s; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
// smooth 1D value noise, for a hand that drifts rather than shakes
function noise1(seed: number) {
  const r = rng(seed), v = Array.from({ length: 512 }, r);
  return (x: number) => { const i = Math.floor(x), f = x - i, a = v[i & 511], b = v[(i + 1) & 511], u = f * f * (3 - 2 * f); return a + (b - a) * u - 0.5; };
}

// the scene as control points, in CSS px, for a band w x h
function scene(w: number, h: number): P[] {
  const R = rng(7), pts: P[] = [];
  const phone = w < 640;
  // a sharp turn: two points a hair apart, so the spline turns there instead of rounding it off
  const tip = (x: number, y: number, dx = 1.2, dy = 1.2) => { pts.push([x - dx, y + dy]); pts.push([x + dx, y + dy * 0.6]); };
  const base = h * 0.66; // where the range meets the forest
  // ---- the range, left to right ----
  const n = phone ? 3 : Math.max(4, Math.round(w / 330));
  const main = Math.floor(n / 2) + (n % 2 ? 0 : -1);
  const peaks = Array.from({ length: n }, (_, i) => {
    const x = ((i + 0.5) / n) * w + (R() - 0.5) * (w / n) * 0.3;
    const big = i === main || (i !== main + 1 && i !== main - 1 && R() < 0.5);
    return { x, y: h * (i === main ? 0.13 : big ? 0.2 + R() * 0.05 : 0.3 + R() * 0.08), big };
  });
  let px = -12, py = base - h * 0.12;
  pts.push([px, py]);
  peaks.forEach((p, i) => {
    if (i) {
      const sx = (px + p.x) / 2 + (R() - 0.5) * 24, sy = Math.max(py, p.y) + (base - Math.max(py, p.y)) * (0.4 + R() * 0.2);
      pts.push([sx, sy]);
    }
    // a shoulder on the way up, then the summit
    pts.push([p.x - (p.x - px) * 0.28, p.y + (base - p.y) * (0.3 + R() * 0.12)]);
    tip(p.x, p.y);
    if (p.big) {
      // the snow face: down a rib from the summit and back up beside it, the way a pen marks a ridge
      const d = base - p.y;
      pts.push([p.x - d * 0.04, p.y + d * 0.22]);
      pts.push([p.x + d * 0.06, p.y + d * 0.38]);
      tip(p.x + d * 0.02, p.y + d * 0.55, 1.5, 0.5);
      pts.push([p.x + d * 0.1, p.y + d * 0.36]);
      pts.push([p.x + d * 0.03, p.y + d * 0.2]);
      tip(p.x + 2, p.y + 3);
      pts.push([p.x + d * 0.22, p.y + d * 0.18]);
    }
    pts.push([p.x + (base - p.y) * 0.45, p.y + (base - p.y) * 0.5]);
    px = p.x + (base - p.y) * 0.45; py = p.y + (base - p.y) * 0.5;
  });
  pts.push([w + 12, base - h * 0.1]);
  // ---- down to the forest and back, right to left ----
  // a calm row of conifers: big ones frame the edges, small ones in the middle let the main peak show
  const ground = h * 0.985, trees: { x: number; s: number; half: number }[] = [];
  let x = w + 6;
  while (x > -40) {
    const edge = Math.abs(x / w - 0.5) * 2; // 0 middle, 1 edges
    const s = (phone ? 0.8 : 1) * (0.5 + edge * 0.5 + R() * 0.22);
    const half = h * 0.12 * s;
    trees.push({ x, s, half });
    x -= half * (1.9 + R() * 0.6) + (R() < 0.18 ? half * 1.6 : 0); // now and then a clearing
  }
  pts.push([w + 6, base + h * 0.06]);
  trees.forEach((t, i) => {
    const top = ground - h * (0.22 + t.s * 0.2) - R() * 8, skirt = ground - h * 0.06, tall = skirt - top;
    const half = t.half, tiers = 3 + Math.round(t.s * 1.6), th = tall / tiers;
    if (i) pts.push([t.x + half * 1.02, ground - 1 + R() * 2]);
    // up the right side: each tier swings out and droops, then tucks back in under the next
    for (let k = 0; k < tiers; k++) {
      const f = k / tiers, y = skirt - k * th, wd = half * (1 - f * 0.72);
      tip(t.x + wd, y + th * 0.12, 0.9, 0.6);
      pts.push([t.x + wd * 0.34, y - th * 0.42]);
    }
    tip(t.x, top, 0.7, 1.4);
    for (let k = tiers - 1; k >= 0; k--) {
      const f = k / tiers, y = skirt - k * th, wd = half * (1 - f * 0.72);
      pts.push([t.x - wd * 0.34, y - th * 0.42]);
      tip(t.x - wd, y + th * 0.12, 0.9, 0.6);
    }
  });
  pts.push([-12, ground]);
  return pts;
}

// centripetal Catmull-Rom through the points, sampled every ~1.5 px, with a hand's drift added
function trace(ctrl: P[], seed: number): { p: P[]; len: number[] } {
  const nx = noise1(seed), ny = noise1(seed + 1), out: P[] = [];
  for (let i = 0; i < ctrl.length - 1; i++) {
    const p0 = ctrl[Math.max(0, i - 1)], p1 = ctrl[i], p2 = ctrl[i + 1], p3 = ctrl[Math.min(ctrl.length - 1, i + 2)];
    const d = (a: P, b: P) => Math.max(1e-3, Math.hypot(b[0] - a[0], b[1] - a[1]) ** 0.5);
    const t0 = 0, t1 = t0 + d(p0, p1), t2 = t1 + d(p1, p2), t3 = t2 + d(p2, p3);
    const seg = Math.hypot(p2[0] - p1[0], p2[1] - p1[1]), steps = Math.max(2, Math.ceil(seg / 1.5));
    for (let s = 0; s < steps; s++) {
      const t = t1 + (t2 - t1) * (s / steps), L = (a: P, b: P, ta: number, tb: number): P => {
        const u = (t - ta) / (tb - ta || 1); return [a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u];
      };
      const A1 = L(p0, p1, t0, t1), A2 = L(p1, p2, t1, t2), A3 = L(p2, p3, t2, t3);
      const B1 = L(A1, A2, t0, t2), B2 = L(A2, A3, t1, t3), C = L(B1, B2, t1, t2);
      out.push(C);
    }
  }
  out.push(ctrl[ctrl.length - 1]);
  // drift: a slow wander along the stroke, a couple of px at most
  const len = [0];
  for (let i = 1; i < out.length; i++) len.push(len[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]));
  const p = out.map((q, i): P => [q[0] + nx(len[i] / 90) * 2.4, q[1] + ny(len[i] / 90) * 2.4]);
  return { p, len };
}

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ctx = cv.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, main: ReturnType<typeof trace> | null = null, ghost: ReturnType<typeof trace> | null = null;
  let started = reduce, t = reduce ? DRAW_S : 0, drawn = -1, ink = '', wKey = '';
  const press = noise1(31);

  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    dpr = Math.min(devicePixelRatio || 1, 3); W = bw; H = bh;
    cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
    const c = scene(bw, bh); main = trace(c, 3); ghost = trace(c.map(([x, y]) => [x + 0.8, y - 0.6] as P), 11);
    drawn = -1; onDirty();
  }
  function stroke(tr: ReturnType<typeof trace>, upto: number, width: number, alpha: number) {
    const { p, len } = tr; ctx.globalAlpha = alpha;
    // pressure: short runs of the line at slightly different weights, joined by round caps
    for (let i = 0; i < p.length - 1 && len[i] < upto; i += 6) {
      const j = Math.min(p.length - 1, i + 6);
      ctx.lineWidth = width * (0.8 + 0.5 * (press(len[i] / 140) + 0.5));
      ctx.beginPath(); ctx.moveTo(p[i][0], p[i][1]);
      for (let k = i + 1; k <= j && len[k - 1] < upto; k++) ctx.lineTo(p[k][0], p[k][1]);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }
  function paint(prog: number) {
    if (!main || !ghost) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
    ctx.strokeStyle = ink; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const total = main.len[main.len.length - 1], e = 1 - (1 - prog) ** 2.2, upto = total * e;
    stroke(ghost, upto - 40, 0.8, 0.28);
    stroke(main, upto, 1.35, 0.92);
    // the pen tip, while it is still moving
    if (prog < 1) {
      const i = main.len.findIndex((l) => l >= upto), q = main.p[i < 0 ? main.p.length - 1 : i];
      ctx.fillStyle = ink; ctx.beginPath(); ctx.arc(q[0], q[1], 1.6, 0, 7); ctx.fill();
    }
  }

  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { if (es[0].isIntersecting && !started) { started = true; onDirty(); } }, { threshold: 0.35 });
  io.observe(cv);

  return {
    render(_now, dt, w) {
      if (!main) return;
      const key = w.map((v) => v.toFixed(2)).join();
      if (key !== wKey) {
        wKey = key; drawn = -1;
        const c = [0, 1, 2].map((j) => Math.round(INK[0][j] * w[0] + INK[1][j] * w[1] + INK[2][j] * w[2]));
        ink = `rgb(${c.join(',')})`;
      }
      if (started && t < DRAW_S) { t = Math.min(DRAW_S, t + dt); onDirty(); }
      const prog = t / DRAW_S;
      if (prog === drawn) return;
      drawn = prog; paint(prog);
    },
    stop() { ro.disconnect(); io.disconnect(); },
  };
}
