// The pencil sky: the top band drawn the way you would shade a sky with coloured pencils on paper.
// Sky: two passes of short parallel hatching, dense at the top and thinning out (fewer strokes, not just lighter)
// until it is only paper. Clouds: paper left bare, as if lifted with an eraser, with a broken pencil contour on the
// sunlit top and a little hatching on the shaded underside. They drift, and their lines "boil" between three
// slightly different drawings, like hand-drawn animation. Night: silver-blue hatching and hand-drawn stars.
// Monsoon: graphite hatching, low heavy clouds and pencil rain.
// Cost: the hatching is drawn once per size and theme into an offscreen canvas; a frame is one drawImage plus a
// handful of cloud sprites, at most 30 times a second.

export type PencilTheme = 'day' | 'night' | 'monsoon';
export type PencilSky = { render: (now: number, flash?: number) => void; setTheme: (t: PencilTheme) => void; stop: () => void };

type Pal = { sky: string; deep: string; line: string; shade: string; star?: string; rain?: string; clouds: number; reach: number; strength: number; cloudA: number };
const PAL: Record<PencilTheme, Pal> = {
  day: { sky: '#3d82c9', deep: '#2a5c9c', line: '#57657a', shade: '#6e8fb8', clouds: 6, reach: 0.86, strength: 1, cloudA: 1 },
  night: { sky: '#6f8fc2', deep: '#9fb6de', line: '#8d9ab2', shade: '#2c3445', star: '#f1e8c8', clouds: 0, reach: 0.72, strength: 1.05, cloudA: 0.9 },
  monsoon: { sky: '#6c7784', deep: '#4f5a66', line: '#4a525d', shade: '#7a8591', rain: '#5d6874', clouds: 9, reach: 0.9, strength: 0.95, cloudA: 1 },
};

const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
function rng(seed: number) { return () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function vnoise(seed: number) {
  const h = (x: number, y: number) => { const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453; return s - Math.floor(s); };
  return (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y); let fx = x - ix, fy = y - iy;
    fx = fx * fx * (3 - 2 * fx); fy = fy * fy * (3 - 2 * fy);
    const a = h(ix, iy) + (h(ix + 1, iy) - h(ix, iy)) * fx, b = h(ix, iy + 1) + (h(ix + 1, iy + 1) - h(ix, iy + 1)) * fx;
    return a + (b - a) * fy;
  };
}
const canvas = (w: number, h: number) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h)); return c; };

// Short parallel strokes along lines at angle `ang`, `gap` px apart. `dens(x, y)` in 0..1 decides how many strokes
// survive and how hard they are pressed. Strokes are bucketed by alpha into a few paths so it is fast to draw.
const lean = vnoise(17);
function hatch(g: CanvasRenderingContext2D, W: number, H: number, ang: number, gap: number, color: string, amax: number,
  dens: (x: number, y: number) => number, r: () => number, len = [10, 34], sway = 0) {
  const dx = Math.cos(ang), dy = Math.sin(ang), nx = -dy, ny = dx;
  const cs = [[0, 0], [W, 0], [0, H], [W, H]];
  const pn = cs.map(([x, y]) => x * nx + y * ny), pd = cs.map(([x, y]) => x * dx + y * dy);
  const B = 6, paths = Array.from({ length: B }, () => new Path2D());
  for (let o = Math.min(...pn); o < Math.max(...pn); o += gap * (0.85 + r() * 0.3)) {
    const bx = nx * o, by = ny * o;
    for (let t = Math.min(...pd); t < Math.max(...pd);) {
      const L = len[0] + r() * (len[1] - len[0]), mx = bx + dx * (t + L / 2), my = by + dy * (t + L / 2);
      if (mx > -20 && mx < W + 20 && my > -20 && my < H + 20) {
        const d = dens(mx, my);
        if (d > 0.01 && r() < d * 1.15) {
          const a = (0.4 + 0.6 * r()) * (0.45 + 0.55 * d), j = (r() - 0.5) * 0.07 + (lean(mx / 140, my / 110) - 0.5) * sway, ex = Math.cos(ang + j), ey = Math.sin(ang + j);
          const sx = bx + dx * t + nx * (r() - 0.5) * 0.8, sy = by + dy * t + ny * (r() - 0.5) * 0.8;
          const p = paths[Math.min(B - 1, Math.floor(a * B))];
          p.moveTo(sx, sy); p.lineTo(sx + ex * L, sy + ey * L);
        }
      }
      t += L + (r() < 0.3 ? 2 + r() * 7 : 0.6);
    }
  }
  g.strokeStyle = color; g.lineCap = 'round';
  paths.forEach((p, i) => { g.globalAlpha = amax * (i + 0.5) / B; g.lineWidth = 0.6 + (i / B) * 0.35; g.stroke(p); });
  g.globalAlpha = 1;
}

type Puff = { x: number; y: number; r: number };
type Cloud = { w: number; h: number; pad: number; x0: number; y: number; v: number; ph: number; a: number; sprites: HTMLCanvasElement[] };

export function mountPencilSky(cv: HTMLCanvasElement, theme: PencilTheme, reduce: boolean, wake: () => void): PencilSky {
  const g = cv.getContext('2d')!;
  let W = 0, H = 0, dpr = 1, pal = PAL[theme], th = theme;
  let sky: HTMLCanvasElement | null = null, star: HTMLCanvasElement | null = null;
  let clouds: Cloud[] = [], stars: { x: number; y: number; s: number; f: number; p: number; a: number }[] = [];
  let last = 0, dirty = true, timer = 0;
  const t0 = performance.now() - Math.random() * 60000;

  function build() {
    const r = cv.getBoundingClientRect();
    if (!r.width || !r.height) return;
    dpr = Math.min(devicePixelRatio || 1, 3); W = r.width; H = r.height;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    pal = PAL[th];
    const paper = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#f0eee8';
    const rnd = rng(th === 'day' ? 11 : th === 'night' ? 23 : 37), nz = vnoise(3);

    // sky: a long first pass, then a shorter cross pass only where the sky is deepest
    sky = canvas(W * dpr, H * dpr);
    const s = sky.getContext('2d')!; s.scale(dpr, dpr);
    const fall = (y: number) => 1 - smooth(0.08, pal.reach, y / H);
    const patch = (x: number, y: number) => 0.72 + 0.5 * nz(x / 170, y / 120);
    hatch(s, W, H, -0.72, 2.1, pal.sky, 0.46 * pal.strength, (x, y) => Math.min(1, fall(y) * patch(x, y)), rnd, [4, 11], 0.5);
    hatch(s, W, H, 0.42, 3.4, pal.sky, 0.22 * pal.strength, (x, y) => Math.pow(fall(y), 1.6) * patch(x + 900, y), rnd, [3, 9], 0.4);
    hatch(s, W, H, -0.28, 3.6, pal.deep, 0.34 * pal.strength, (x, y) => Math.pow(fall(y), 2.2) * patch(x + 400, y), rnd, [4, 12], 0.3);

    // stars: tiny four-point crosses, pressed once, a dot in the middle
    stars = [];
    if (pal.star) {
      star = canvas(9 * dpr, 9 * dpr);
      const k = star.getContext('2d')!; k.scale(dpr, dpr); k.strokeStyle = k.fillStyle = pal.star; k.lineCap = 'round'; k.lineWidth = 0.8;
      k.beginPath(); k.moveTo(4.5, 1.2); k.lineTo(4.6, 7.8); k.moveTo(1.3, 4.6); k.lineTo(7.7, 4.4); k.stroke();
      k.beginPath(); k.arc(4.5, 4.5, 0.9, 0, 7); k.fill();
      const n = Math.round((W * H) / 9000);
      for (let i = 0; i < n; i++) {
        const y = Math.pow(rnd(), 1.5) * H * 0.62;
        stars.push({ x: rnd() * W, y, s: 0.45 + Math.pow(rnd(), 3) * 0.9, f: 0.6 + rnd() * 2.2, p: rnd() * 7, a: 1 - smooth(0.2, 0.62, y / H) });
      }
    }

    // clouds
    clouds = [];
    const scale = Math.min(1, Math.max(0.42, W / 1300));
    for (let i = 0; i < pal.clouds; i++) {
      const w = (th === 'monsoon' ? 220 + rnd() * 260 : 130 + rnd() * 210) * scale;
      const h = w * (th === 'monsoon' ? 0.34 : 0.4 + rnd() * 0.08);
      const y = H * (th === 'monsoon' ? 0.16 + rnd() * 0.4 : 0.18 + rnd() * 0.42);
      clouds.push(makeCloud(w, h, y, i, paper, rnd));
    }
    clouds.sort((a, b) => a.w - b.w);
    dirty = true;
    queueMicrotask(wake);
  }

  function makeCloud(w: number, h: number, y: number, i: number, paper: string, rnd: () => number): Cloud {
    const pad = 12;
    let base = 0;
    const n = 5 + Math.floor(rnd() * 4), puffs: Puff[] = [];
    for (let k = 0; k < n; k++) {
      const u = k / (n - 1), r = h * (0.26 + 0.38 * Math.sin(Math.PI * (0.12 + 0.76 * u))) * (0.82 + rnd() * 0.36);
      puffs.push({ x: pad + w * (0.12 + 0.76 * u) + (rnd() - 0.5) * w * 0.05, y: -r * (0.5 + rnd() * 0.2), r });
    }
    // fit the sprite to the puffs: the tallest puff sets the top, the flat base sits a pad above the bottom
    const top = Math.min(...puffs.map((p) => p.y - p.r)), shift = pad - top;
    puffs.forEach((p) => { p.y += shift; });
    base = shift;
    const SW = w + pad * 2, SH = base + pad;
    const inside = (x: number, y: number, skip: number) => y > base || puffs.some((p, j) => j !== skip && (x - p.x) ** 2 + (y - p.y) ** 2 < (p.r * 0.985) ** 2);
    // the bare-paper shape, cut flat along the base
    const mask = canvas(SW * dpr, SH * dpr), m = mask.getContext('2d')!;
    m.scale(dpr, dpr); m.fillStyle = paper;
    puffs.forEach((p) => { m.beginPath(); m.arc(p.x, p.y, p.r, 0, 7); m.fill(); });
    m.globalCompositeOperation = 'destination-out'; m.fillRect(0, base, SW, SH);
    const sprites: HTMLCanvasElement[] = [];
    for (let v = 0; v < 3; v++) {
      const r2 = rng(i * 97 + v * 13 + 5);
      const sp = canvas(SW * dpr, SH * dpr), c = sp.getContext('2d')!;
      // erased paper with a soft edge, as an eraser leaves it
      c.filter = 'blur(' + (1.6 * dpr).toFixed(1) + 'px)'; c.drawImage(mask, 0, 0); c.filter = 'none';
      c.drawImage(mask, 0, 0);
      c.scale(dpr, dpr);
      // shaded underside: a light pass of near-flat strokes, kept inside the cloud
      const under = canvas(SW * dpr, SH * dpr), u = under.getContext('2d')!; u.scale(dpr, dpr);
      hatch(u, SW, SH, -0.22, 2.6, pal.shade, th === 'night' ? 0.5 : 0.42, (_x, yy) => smooth(base - h * 0.62, base, yy) * 0.9, r2, [6, 18]);
      u.setTransform(1, 0, 0, 1, 0, 0); u.globalCompositeOperation = 'destination-in'; u.drawImage(mask, 0, 0);
      c.setTransform(1, 0, 0, 1, 0, 0); c.drawImage(under, 0, 0); c.scale(dpr, dpr);
      // contour: only the outer top arcs of each puff, broken here and there, pressure wandering
      c.strokeStyle = pal.line; c.lineCap = 'round'; c.lineWidth = th === 'night' ? 0.7 : 0.85;
      puffs.forEach((p, j) => {
        let pen = false;
        for (let a = Math.PI * 0.98; a <= Math.PI * 2.02; a += 0.07) {
          const jr = p.r + (r2() - 0.5) * 0.9, x = p.x + Math.cos(a) * jr, yy = p.y + Math.sin(a) * jr;
          const out = !inside(x, yy, j) && r2() > 0.05;
          if (out && pen) { c.globalAlpha = (th === 'night' ? 0.32 : 0.5) * (0.55 + 0.45 * r2()); c.lineTo(x, yy); c.stroke(); c.beginPath(); c.moveTo(x, yy); }
          else if (out) { c.beginPath(); c.moveTo(x, yy); pen = true; }
          else pen = false;
        }
      });
      // a faint, wobbly base line
      c.globalAlpha = th === 'night' ? 0.14 : 0.22; c.beginPath();
      for (let x = pad + w * 0.08; x < pad + w * 0.92; x += 6) { const yy = base - 0.6 + (r2() - 0.5) * 0.9; x === pad + w * 0.08 ? c.moveTo(x, yy) : c.lineTo(x, yy); }
      c.stroke(); c.globalAlpha = 1;
      sprites.push(sp);
    }
    const fade = 1 - smooth(0.42, 0.8, y / H);
    return { w: SW, h: SH, pad: base, x0: rnd() * (W + SW), y, v: (th === 'night' ? 3 : 5) + (w / 400) * 9, ph: rnd() * 3, a: fade * pal.cloudA, sprites };
  }

  function render(now: number, flash = 0) {
    if (!sky) return;
    if (!dirty && now - last < 33) return;
    last = now; dirty = false;
    const t = reduce ? 30 : (now - t0) / 1000;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
    g.drawImage(sky, 0, 0);
    g.scale(dpr, dpr);
    if (star) for (const s of stars) {
      g.globalAlpha = s.a * (0.5 + 0.5 * Math.sin(t * s.f + s.p)) * 0.85 + s.a * 0.15;
      g.drawImage(star, s.x - 4.5 * s.s, s.y - 4.5 * s.s, 9 * s.s, 9 * s.s);
    }
    const boil = Math.floor(t * 3.5);
    for (const c of clouds) {
      const span = W + c.w, x = ((c.x0 + c.v * t) % span) - c.w;
      g.globalAlpha = c.a;
      g.drawImage(c.sprites[(boil + Math.floor(c.ph * 7)) % 3], x, c.y - c.pad, c.w, c.h);
    }
    if (pal.rain && !reduce) {
      // pencil rain: short slanted strokes, fewer and fainter as they fall into the paper
      g.strokeStyle = pal.rain; g.lineCap = 'round'; g.lineWidth = 0.7;
      const n = Math.round(W / 9), p = new Path2D();
      for (let i = 0; i < n; i++) {
        const hx = Math.sin(i * 12.9898) * 43758.5453, fx = hx - Math.floor(hx);
        const sp = 260 + fx * 160, y = ((t * sp + fx * 997) % (H * 1.05)) - 14;
        if (y / H > 0.75 * fx + 0.2) continue;
        const x = ((i / n) * W + t * 40 + fx * 40) % W;
        p.moveTo(x, y); p.lineTo(x - 4, y + 13);
      }
      g.globalAlpha = 0.45; g.stroke(p);
    }
    if (flash > 0) {
      g.globalAlpha = flash * 0.5;
      g.fillStyle = getComputedStyle(document.body).getPropertyValue('--bg').trim() || '#fff';
      g.fillRect(0, 0, W, H * 0.8);
    }
    g.globalAlpha = 1;
    if (!cv.classList.contains('on')) cv.classList.add('on');
  }

  // the band changes height between pages; rebuild once it has settled, stretch the old drawing meanwhile
  const ro = new ResizeObserver(() => { clearTimeout(timer); timer = window.setTimeout(build, sky ? 160 : 0); });
  ro.observe(cv);
  build();

  return {
    render,
    setTheme(t) { if (t === th && sky) return; th = t; build(); },
    stop() { ro.disconnect(); clearTimeout(timer); },
  };
}
