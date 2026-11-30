// The footer's sky: the header's ASCII sky, mirrored. Same cell (6 x 9.75 CSS px), same hairline gap
// (the page shows through it), same bold monospace glyphs, a touch darker than their tile. Pale near the
// page, bluer toward the peaks, with glyph clouds drifting left to right. Night: navy tiles and glyph stars.
// A plain 2D canvas behind the painted range. It redraws only when the clouds move a whole cell, the theme
// shifts or the size changes, and only while on screen.

const CW = 6, CH = 9.75;
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const RAMP = ' .:+*ox%#';
type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const h2 = (x: number, y: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const vn = (x: number, y: number) => {
  const i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, u = f * f * (3 - 2 * f), v = g * g * (3 - 2 * g);
  return (h2(i, j) * (1 - u) + h2(i + 1, j) * u) * (1 - v) + (h2(i, j + 1) * (1 - u) + h2(i + 1, j + 1) * u) * v;
};

// top (by the page) to bottom (behind the peaks), per theme: tile ramp, cloud tile, glyph darkening
const PAL = {
  day: { a: hex('#e2f1f8'), b: hex('#a6d8f0'), c: hex('#6dbbe5'), cloud: hex('#fbfdfe'), ink: 0.82 },
  night: { a: hex('#04080f'), b: hex('#03142c'), c: hex('#072050'), cloud: hex('#0c1830'), ink: 1.55 },
  monsoon: { a: hex('#e6eaed'), b: hex('#c9d2d8'), c: hex('#a9b6bf'), cloud: hex('#e9edf0'), ink: 0.84 },
};

export type FooterSky = { render: (dt: number, w: number[]) => void; stop: () => void };

export function startFooterSky(cv: HTMLCanvasElement, reduce: boolean): FooterSky {
  const ctx = cv.getContext('2d')!;
  let cols = 0, rows = 0, dpr = 1, visible = false, drift = 0, key = '';
  const size = () => {
    const bw = cv.clientWidth, bh = cv.clientHeight; if (!bw || !bh) return;
    dpr = Math.min(devicePixelRatio || 1, 3);
    cv.width = Math.round(bw * dpr); cv.height = Math.round(bh * dpr);
    cols = Math.ceil(bw / CW); rows = Math.ceil(bh / CH); key = '';
  };
  const ro = new ResizeObserver(size); ro.observe(cv);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) key = ''; });
  io.observe(cv);

  function draw(w: number[], off: number) {
    const W = cv.width, H = cv.height, line = Math.max(1, Math.round(dpr));
    ctx.clearRect(0, 0, W, H);
    ctx.font = `bold ${(8.4 * dpr).toFixed(2)}px ${FONT}`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    const P = (k: 'a' | 'b' | 'c' | 'cloud'): RGB => mix(mix(PAL.day[k], PAL.night[k], w[1]), PAL.monsoon[k], w[2]);
    const A = P('a'), B = P('b'), Cc = P('c'), CL = P('cloud');
    const ink = PAL.day.ink * w[0] + PAL.night.ink * w[1] + PAL.monsoon.ink * w[2];
    const X = (c: number) => Math.round(c * CW * dpr), Y = (r: number) => Math.round(r * CH * dpr);
    for (let r = 0; r < rows; r++) {
      const v = Math.min(1, r / Math.max(1, rows * 0.42)); // the sky shows only above the peaks: reach full depth there
      const base = v < 0.5 ? mix(A, B, v / 0.5) : mix(B, Cc, (v - 0.5) / 0.5);
      for (let c = 0; c < cols; c++) {
        // clouds: two octaves of noise, stretched wide like the header's, thinning toward the page
        const nx = (c - off) * 0.035, ny = r * 0.16;
        const n = vn(nx, ny) * 0.65 + vn(nx * 2.3 + 7, ny * 2.3) * 0.35;
        const cloud = Math.max(0, Math.min(1, (n - 0.56) / 0.12)) * Math.min(1, v * 1.6);
        const tile = mix(base, CL, cloud);
        const x0 = X(c), y0 = Y(r), x1 = X(c + 1), y1 = Y(r + 1);
        ctx.fillStyle = `rgb(${tile[0] | 0},${tile[1] | 0},${tile[2] | 0})`;
        ctx.fillRect(x0, y0, x1 - x0 - line, y1 - y0 - line);
        // glyph: denser where the sky is deep, a few dots in the clouds
        let g = Math.round((0.25 + v * 0.75) * (1 - cloud * 0.85) * (RAMP.length - 1) * (0.75 + h2(c, r + 991) * 0.5));
        g = Math.max(0, Math.min(RAMP.length - 1, g));
        let gc = tile.map((q) => Math.min(255, q * ink)) as RGB;
        // stars at night: a sparse field of bright + and .
        if (w[1] > 0.05) { const s = h2(c * 3 + 1, r * 7 + 3); if (s > 0.988) { g = s > 0.996 ? 4 : 1; gc = mix(gc, hex('#c4c9d2'), w[1]); } }
        if (!g) continue;
        ctx.fillStyle = `rgb(${gc[0] | 0},${gc[1] | 0},${gc[2] | 0})`;
        ctx.fillText(RAMP[g], (x0 + x1 - line) / 2, y0 + (y1 - y0) * 0.8);
      }
    }
  }

  return {
    render(dt, w) {
      if (!visible || !cols) return;
      if (!reduce) drift += dt * 1.2; // cells per second, as slow as the header's far clouds
      const off = Math.floor(drift), k = off + '|' + w.map((q) => q.toFixed(2)).join();
      if (k === key) return;
      key = k; draw(w, off);
    },
    stop() { ro.disconnect(); io.disconnect(); },
  };
}
