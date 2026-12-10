// Footer: the Himalaya in ASCII, made the way the header sky is made: a painted image turned into glyphs.
// lib/footer-art.ts paints mountains and a dense conifer forest pixel by pixel (hue-shifted ramps, outlines,
// layered whorls); here every cell of the header's grid (6 x 9.75 CSS px) samples that painting and becomes
// a coloured tile with a hairline gap and one bold monospace glyph on it, exactly as the header composites:
// the tile carries the picture, the glyph (denser on darker tiles) the texture.
// The range fades into the page at the top (CSS), the forest runs off the bottom edge. A wind ripple rolls
// across the forest left to right, a step lighter where it passes; the cursor or a finger is a gust.
// A plain 2D canvas, ~12 fps, only while on screen. The sky engine calls render().
import { paintScene } from './footer-art';

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };

const CW = 6, CH = 9.75, K = CH / CW; // the header's cell, and how many square art pixels tall one cell is
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const RAMP = '.:+*ox%#@';
type Cell = { g: number; c: number; forest: boolean };
// night is not a tint of day: snow and rock go through a moonlight ramp (contrast kept between lit and shadow
// faces), the forest drops to a near-black silhouette with only its hazy far rows lifted
const NAVY = [10, 16, 36], MOON = [112, 124, 164], PINE0 = [5, 8, 16], PINE1 = [36, 48, 74];
const lerp3 = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t);

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ctx = cv.getContext('2d')!;
  const off = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d')! }; };
  const tiles = off(), tint = off(), mask = off(), ink = off(), gaps = off(), atlas = off();
  let cols = 0, rows = 0, dpr = 1, cells: Cell[] = [], day: number[][] = [], visible = false, T = 0, last = -1, wKey = '', gw = 0, gh = 0, wNow = [1, 0, 0];
  let stars: { x: number; r: number; p: number; big: boolean }[] = [];
  let colX: number[] = [], rowY: number[] = [];
  const pg = { x: -999, s: 0, lx: 0, lt: 0 };

  function compose() {
    const H = Math.round(rows * K), P = paintScene(cols, H);
    cells = []; day = [];
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const y = Math.min(H - 1, Math.floor((rows - 1 - r + 0.5) * K)); // r counts from the top
      if (!P.has(x, y)) { cells.push({ g: -1, c: -1, forest: false }); continue; }
      const [R, Gc, B] = P.get(x, y), l = (0.2126 * R + 0.7152 * Gc + 0.0722 * B) / 255;
      // like the header: darker tiles carry denser glyphs, light ones (snow, mist) only a few dots
      const g: number = Math.round(Math.pow(Math.min(1, Math.max(0, (0.97 - l) / 0.8)), 0.9) * (RAMP.length - 3)); // capped at %, never a wall of @
      const forest = Gc > R + 8 && Gc >= B;
      // the forest carries no glyph denser than o: dense glyphs on every crown read as noise
      cells.push({ g: forest ? Math.min(g, 4) : g, c: day.length, forest }); day.push([R, Gc, B]);
    }
    // the header's stars carry on above the range at night: empty cells, seeded so they never move
    stars = [];
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      if (cells[r * cols + x].c >= 0) continue;
      const h = Math.abs(Math.sin(x * 12.9898 + r * 78.233) * 43758.5453) % 1;
      if (h < 0.022) stars.push({ x, r, p: h * 300, big: h < 0.004 });
    }
  }
  function theme(w: number[]) {
    // the tile image and the ink image, one pixel per cell, recoloured for the theme
    const T1 = tiles.x.createImageData(cols, rows), T2 = tint.x.createImageData(cols, rows);
    cells.forEach((k, i) => {
      if (k.c < 0) return;
      const [r, g, b] = day[k.c], lum = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
      const n = k.forest ? lerp3(PINE0, PINE1, Math.pow(lum, 1.15) * 1.25) : lerp3(NAVY, MOON, Math.pow(lum, 1.9));
      const m = [r + (lum * 255 - r) * 0.4, g + (lum * 255 - g) * 0.4, b + (lum * 255 - b) * 0.4];
      // by day the forest is pulled a step deeper and calmer, so the snow reads first
      const d = k.forest ? [r, g, b].map((v) => (v + (lum * 255 - v) * 0.2) * 0.88) : [r, g, b];
      const t = d.map((v, j) => v * w[0] + n[j] * w[1] + m[j] * w[2]);
      const tl = (0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]) / 255;
      // ink: a touch lighter than the tile on dark tiles, a touch darker on light ones; quiet on the forest
      const lift = (k.forest ? 0.12 : 0.26) - (k.forest ? 0.06 : 0.14) * w[1];
      const e = tl < 0.72 ? t.map((v) => v + (255 - v) * lift) : t.map((v) => v * 0.84);
      const o = i * 4;
      T1.data[o] = t[0]; T1.data[o + 1] = t[1]; T1.data[o + 2] = t[2]; T1.data[o + 3] = 255;
      T2.data[o] = e[0]; T2.data[o + 1] = e[1]; T2.data[o + 2] = e[2]; T2.data[o + 3] = 255;
    });
    tiles.x.putImageData(T1, 0, 0); tint.x.putImageData(T2, 0, 0);
  }
  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    dpr = Math.min(devicePixelRatio || 1, 3);
    const pw = Math.round(bw * dpr), ph = Math.round(bh * dpr);
    cv.width = pw; cv.height = ph;
    cols = Math.ceil(bw / CW); rows = Math.ceil(bh / CH);
    for (const L of [mask, ink, gaps]) { L.c.width = pw; L.c.height = ph; }
    tiles.c.width = tint.c.width = cols; tiles.c.height = tint.c.height = rows;
    colX = Array.from({ length: cols + 1 }, (_, c) => Math.round(c * CW * dpr)); rowY = Array.from({ length: rows + 1 }, (_, r) => Math.round(r * CH * dpr));
    // the hairline grid between cells, as in the header
    const line = Math.max(1, Math.round(dpr)); gaps.x.fillStyle = '#000';
    colX.forEach((x) => gaps.x.fillRect(x, 0, line, ph)); rowY.forEach((y) => gaps.x.fillRect(0, y, pw, line));
    // white glyphs, fitted inside a cell
    gw = Math.ceil(CW * dpr); gh = Math.ceil(CH * dpr); atlas.c.width = gw * RAMP.length; atlas.c.height = gh;
    atlas.x.fillStyle = '#fff'; atlas.x.font = `bold ${(8.4 * dpr).toFixed(2)}px ${FONT}`; atlas.x.textAlign = 'center'; atlas.x.textBaseline = 'alphabetic';
    for (let j = 0; j < RAMP.length; j++) atlas.x.fillText(RAMP[j], j * gw + gw / 2 + line / 2, gh * 0.8);
    compose(); wKey = ''; last = -1; onDirty();
  }
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) onDirty(); });
  io.observe(cv);
  const ac = new AbortController();
  if (!reduce) {
    cv.addEventListener('pointermove', (e) => {
      const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / CW, now = performance.now() / 1000, dt = Math.max(0.016, now - pg.lt);
      if (pg.lt && now - pg.lt < 0.2) pg.s = Math.min(1.5, pg.s * 0.6 + Math.abs(x - pg.lx) / dt / 60);
      pg.x = x; pg.lx = x; pg.lt = now; onDirty();
    }, { passive: true, signal: ac.signal });
    cv.addEventListener('pointerdown', (e) => { const b = cv.getBoundingClientRect(); pg.x = (e.clientX - b.left) / CW; pg.s = 1.5; onDirty(); }, { signal: ac.signal });
  }

  function draw() {
    const W = cv.width, H = cv.height;
    // glyph mask: a gust rolls across the forest, a glyph lighter where it passes
    mask.x.clearRect(0, 0, W, H);
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const k = cells[r * cols + x]; if (k.c < 0) continue;
      let g = k.g;
      if (!reduce && k.forest && g > 0) {
        const wave = Math.max(0, Math.sin(x * 0.06 - T * 1.0 - r * 0.08)) ** 8, push = pg.s * Math.exp(-(((x - pg.x) / 10) ** 2));
        if (wave * 0.9 + push > 0.5) g -= 1;
      }
      mask.x.drawImage(atlas.c, g * gw, 0, gw, gh, colX[x], rowY[r], gw, gh);
    }
    // composite exactly as the header does: tiles, minus the grid, plus tinted glyphs
    ctx.imageSmoothingEnabled = false; ink.x.imageSmoothingEnabled = false;
    ctx.globalCompositeOperation = 'copy'; ctx.drawImage(tiles.c, 0, 0, cols, rows, 0, 0, colX[cols], rowY[rows]);
    ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(gaps.c, 0, 0);
    ink.x.globalCompositeOperation = 'copy'; ink.x.drawImage(mask.c, 0, 0);
    ink.x.globalCompositeOperation = 'source-in'; ink.x.drawImage(tint.c, 0, 0, cols, rows, 0, 0, colX[cols], rowY[rows]);
    ctx.globalCompositeOperation = 'source-over'; ctx.drawImage(ink.c, 0, 0);
    // stars, only as night comes in; a slow twinkle, none when motion is reduced
    if (wNow[1] > 0.02) {
      for (const s of stars) {
        const tw = reduce ? 0.8 : 0.55 + 0.45 * Math.sin(T * 0.9 + s.p);
        ctx.globalAlpha = wNow[1] * tw * (s.big ? 1 : 0.6);
        ctx.drawImage(atlas.c, (s.big ? 2 : 0) * gw, 0, gw, gh, colX[s.x], rowY[s.r], gw, gh);
      }
      ctx.globalAlpha = 1;
    }
  }

  return {
    render(now, dt, w) {
      if (!visible || !cells.length) return;
      const key = w.map((v) => v.toFixed(2)).join();
      if (key !== wKey) { wKey = key; wNow = w.slice(); theme(w); last = -1; }
      if (!reduce) T += dt;
      pg.s *= Math.exp(-dt * 2);
      if (last >= 0 && (reduce || now - last < 80)) return; // ~12 fps is plenty for wind
      last = now; draw();
    },
    stop() { ac.abort(); ro.disconnect(); io.disconnect(); },
  };
}
