// Footer: the Himalaya above a pine forest, made the way the header sky is made: baked pictures under a weave of
// small tiles and glyphs. scripts/range.mjs bakes the pictures (public/range: peaks, forest); here they are graded for
// day, night and monsoon, a band of sky fades in from the page behind the peaks, mist drifts between the mountains and
// the trees, and the header's grid and glyphs lie over it all, so close-set that the picture leads and they are texture.
// A gust rolls across the forest now and then, lifting the glyphs it passes; the cursor or a finger is a gust too.
// A plain 2D canvas, ~12 fps, only while on screen. The sky engine calls render().

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };

const AW = 2400, AH = 520; // the baked pictures, in art px
const CW = 4, CH = 6.5; // the header's cell, in CSS px
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const RAMP = '.:+*ox%#';
const GRID = 0.12; // how deep the grid is cut into the picture
type Layer = { c: HTMLCanvasElement; x: CanvasRenderingContext2D };
type Scene = { back: HTMLCanvasElement; front: HTMLCanvasElement; ink: HTMLCanvasElement; mist: HTMLCanvasElement };
type Look = { grade: (r: number, g: number, b: number, l: number) => [number, number, number]; sky: [number[], number[]]; mist: number[]; fog: number; glyph: number };

const LOOKS: Look[] = [
  { grade: (r, g, b) => [r, g, b], sky: [[92, 178, 232], [206, 230, 245]], mist: [232, 242, 249], fog: 1, glyph: 0.2 },
  // moonlight: the snow keeps its shape in blue, the forest sinks towards black
  { grade: (r, g, b, l) => { const m = Math.pow(l / 255, 1.7); return [r * 0.06 + m * 122 + 3, g * 0.1 + m * 132 + 6, b * 0.12 + m * 150 + 16]; }, sky: [[6, 13, 44], [27, 46, 92]], mist: [66, 82, 110], fog: 0.8, glyph: 0.13 },
  { grade: (r, g, b, l) => [r * 0.5 + l * 0.36 + 16, g * 0.5 + l * 0.38 + 20, b * 0.5 + l * 0.38 + 24], sky: [[138, 160, 172], [204, 215, 220]], mist: [218, 226, 230], fog: 1, glyph: 0.25 },
];

const h2 = (x: number, y: number, s: number) => { let n = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 2246822519); n = Math.imul(n ^ (n >>> 13), 1274126177); return ((n ^ (n >>> 16)) >>> 0) / 4294967296; };
const smooth = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
const layer = (w = 1, h = 1): Layer => { const c = document.createElement('canvas'); c.width = w; c.height = h; return { c, x: c.getContext('2d')! }; };

/* a strip of mist that wraps sideways: soft noise, thickest along its middle */
const MW = 600, MH = 90;
function mistStrip([r, g, b]: number[]) {
  const L = layer(MW, MH), im = L.x.createImageData(MW, MH);
  const vn = (x: number, y: number, n: number, s: number) => {
    const fx = (x / MW) * n, fy = (y / MW) * n * 2.6, i = Math.floor(fx), j = Math.floor(fy), u = smooth(0, 1, fx - i), v = smooth(0, 1, fy - j);
    return (h2(i % n, j, s) * (1 - u) + h2((i + 1) % n, j, s) * u) * (1 - v) + (h2(i % n, j + 1, s) * (1 - u) + h2((i + 1) % n, j + 1, s) * u) * v;
  };
  for (let y = 0; y < MH; y++) for (let x = 0; x < MW; x++) {
    const n = vn(x, y, 5, 1) * 0.55 + vn(x, y, 11, 2) * 0.3 + vn(x, y, 24, 3) * 0.15, k = Math.sin((Math.PI * (y + 0.5)) / MH), o = (y * MW + x) * 4;
    im.data[o] = r; im.data[o + 1] = g; im.data[o + 2] = b; im.data[o + 3] = 255 * smooth(0.26, 0.64, n) * Math.pow(k, 1.3);
  }
  L.x.putImageData(im, 0, 0);
  return L.c;
}

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void, assets = '/range/'): Footer {
  const ctx = cv.getContext('2d')!, ac = new AbortController();
  const mask = layer(), ink = layer(), gaps = layer(), atlas = layer();
  let art: ImageBitmap[] | null = null, visible = false, T = 0, last = -1;
  let cols = 0, rows = 0, dpr = 1, k = 1, aw = 1, gw = 0, gh = 0;
  let colX: number[] = [], rowY: number[] = [];
  let glyph = new Int8Array(0), shown = new Int8Array(0), wood = new Uint8Array(0);
  let raw: ImageData[] = [], scenes: (Scene | null)[] = [null, null, null];
  const pg = { x: -999, s: 0, lx: 0, lt: 0 };

  /* the part of the panorama this screen shows, always centred on the great peak */
  function crop() {
    aw = Math.ceil(cv.width / k);
    raw = art!.map((im) => { const L = layer(aw, AH); let x = Math.round(aw / 2 - AW / 2); while (x > 0) x -= AW; for (; x < aw; x += AW) L.x.drawImage(im, x, 0); return L.x.getImageData(0, 0, aw, AH); });
    scenes = [null, null, null];
    // one glyph per cell: denser on darker ground, only a few dots on snow
    glyph = new Int8Array(cols * rows); shown = new Int8Array(cols * rows).fill(-2); wood = new Uint8Array(cols * rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const [cr, cg, cb, a, f] = cellColour(c, r), i = r * cols + c, l = (0.2126 * cr + 0.7152 * cg + 0.0722 * cb) / 255;
      const up = 1 - r / rows;
      glyph[i] = a > 0.4 ? Math.round(Math.pow(Math.min(1, Math.max(0, (0.95 - l) / 0.85)), 0.9) * (RAMP.length - 1)) : up > 0.97 ? -1 : Math.round(smooth(1, 0.5, up) * 3 + h2(c, r, 5) * 1.4);
      wood[i] = f > 0.5 ? 1 : 0;
    }
    mask.x.clearRect(0, 0, mask.c.width, mask.c.height);
  }
  /* mean colour of the picture under a cell: [r, g, b, how much picture there is, how much of it is forest] */
  function cellColour(c: number, r: number): number[] {
    const x0 = Math.min(aw - 1, Math.floor((c * CW * dpr) / k)), x1 = Math.min(aw, Math.max(x0 + 1, Math.floor(((c + 1) * CW * dpr) / k)));
    const y0 = Math.min(AH - 1, Math.floor((r * CH * dpr) / k)), y1 = Math.min(AH, Math.max(y0 + 1, Math.floor(((r + 1) * CH * dpr) / k)));
    let R = 0, G = 0, B = 0, A = 0, F = 0, n = 0;
    const [p, f] = [raw[0].data, raw[1].data];
    for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
      const o = (y * aw + x) * 4, fa = f[o + 3] / 255, pa = (p[o + 3] / 255) * (1 - fa); n++;
      R += f[o] * fa + p[o] * pa; G += f[o + 1] * fa + p[o + 1] * pa; B += f[o + 2] * fa + p[o + 2] * pa; A += fa + pa; F += fa;
    }
    return A ? [R / A, G / A, B / A, A / n, F / n] : [0, 0, 0, 0, 0];
  }

  /* the scene in one kind of light, made the first time it is needed */
  function scene(i: number): Scene {
    const have = scenes[i]; if (have) return have;
    const look = LOOKS[i];
    const graded = raw.map((src) => {
      const L = layer(aw, AH), im = L.x.createImageData(aw, AH), d = im.data, s = src.data;
      for (let o = 0; o < s.length; o += 4) { if (!s[o + 3]) continue; const [r, g, b] = look.grade(s[o], s[o + 1], s[o + 2], 0.2126 * s[o] + 0.7152 * s[o + 1] + 0.0722 * s[o + 2]); d[o] = r; d[o + 1] = g; d[o + 2] = b; d[o + 3] = s[o + 3]; }
      L.x.putImageData(im, 0, 0); return L.c;
    });
    // sky: tiles, as in the header, clear at the top so the page runs into it
    const sky = layer(cols, rows), tint = layer(cols, rows), si = sky.x.createImageData(cols, rows), ti = tint.x.createImageData(cols, rows);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const o = (r * cols + c) * 4, up = 1 - r / rows, t = smooth(0.95, 0.35, up), j = (h2(c, r, 9) - 0.5) * 0.05;
      const s = look.sky[0].map((v, q) => v + (look.sky[1][q] - v) * smooth(0.8, 0.4, up)), a = smooth(1, 0.62, up) * 0.8 * (1 + j * 2);
      si.data.set([s[0], s[1], s[2], 255 * a], o);
      const [cr, cg, cb, pa] = cellColour(c, r);
      if (pa > 0.4) {
        const g = look.grade(cr, cg, cb, 0.2126 * cr + 0.7152 * cg + 0.0722 * cb), dark = (0.2126 * g[0] + 0.7152 * g[1] + 0.0722 * g[2]) / 255 < 0.62;
        ti.data.set([...g.map((v) => (dark ? v + (255 - v) * 0.55 : v * 0.6)), 255 * look.glyph], o);
      } else ti.data.set([...s.map((v) => (i === 1 ? v + (255 - v) * 0.35 : v * 0.86)), 255 * t * 0.7], o);
      if (i === 1 && pa < 0.02 && up < 0.96 && h2(c, r, 21) > 0.988) ti.data.set([255, 246, 216, 230], o); // stars
    }
    sky.x.putImageData(si, 0, 0); tint.x.putImageData(ti, 0, 0);
    const back = layer(cv.width, cv.height), front = layer(cv.width, cv.height), w = aw * k, h = AH * k;
    back.x.imageSmoothingEnabled = false; back.x.drawImage(sky.c, 0, 0, cols, rows, 0, 0, colX[cols], rowY[rows]);
    for (const [L, p] of [[back, graded[0]], [front, graded[1]]] as const) { L.x.imageSmoothingEnabled = k % 1 !== 0; L.x.imageSmoothingQuality = 'high'; L.x.drawImage(p, 0, 0, w, h); }
    return (scenes[i] = { back: back.c, front: front.c, ink: tint.c, mist: mistStrip(look.mist) });
  }

  function size() {
    if (!art) return;
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    const d = Math.min(devicePixelRatio || 1, 3), pw = Math.round(bw * d), ph = Math.round(bh * d);
    if (raw.length && cv.width === pw && cv.height === ph && dpr === d) return;
    dpr = d; cv.width = pw; cv.height = ph; k = ph / AH;
    cols = Math.ceil(bw / CW); rows = Math.ceil(bh / CH);
    for (const L of [mask, ink, gaps]) { L.c.width = pw; L.c.height = ph; }
    colX = Array.from({ length: cols + 1 }, (_, c) => Math.round(c * CW * dpr)); rowY = Array.from({ length: rows + 1 }, (_, r) => Math.round(r * CH * dpr));
    const line = Math.max(1, Math.round(dpr * 0.5)); gaps.x.fillStyle = `rgba(0,0,0,${GRID})`;
    colX.forEach((x) => gaps.x.fillRect(x, 0, line, ph)); rowY.forEach((y) => gaps.x.fillRect(0, y, pw, line));
    gw = Math.ceil(CW * dpr); gh = Math.ceil(CH * dpr); atlas.c.width = gw * RAMP.length; atlas.c.height = gh;
    atlas.x.fillStyle = '#fff'; atlas.x.font = `bold ${(5.6 * dpr).toFixed(2)}px ${FONT}`; atlas.x.textAlign = 'center';
    for (let j = 0; j < RAMP.length; j++) atlas.x.fillText(RAMP[j], j * gw + gw / 2 + line / 2, gh * 0.8);
    crop(); last = -1; onDirty();
  }
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) onDirty(); });
  io.observe(cv);
  // the pictures load once the footer is within reach
  const near = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    near.disconnect();
    Promise.all(['peaks.webp', 'forest.webp'].map((f) => fetch(assets + f, { signal: ac.signal }).then((r) => { if (!r.ok) throw new Error(`${f}: ${r.status}`); return r.blob(); }).then((b) => createImageBitmap(b))))
      .then((a) => { if (ac.signal.aborted) return; art = a; size(); cv.classList.add('on'); })
      .catch((e) => { if (!ac.signal.aborted) console.error('footer', e); });
  }, { rootMargin: '800px' });
  near.observe(cv);

  if (!reduce) {
    cv.addEventListener('pointermove', (e) => {
      const b = cv.getBoundingClientRect(), x = (e.clientX - b.left) / CW, now = performance.now() / 1000, dt = Math.max(0.016, now - pg.lt);
      if (pg.lt && now - pg.lt < 0.2) pg.s = Math.min(1.5, pg.s * 0.6 + Math.abs(x - pg.lx) / dt / 90);
      pg.x = x; pg.lx = x; pg.lt = now; onDirty();
    }, { passive: true, signal: ac.signal });
    cv.addEventListener('pointerdown', (e) => { const b = cv.getBoundingClientRect(); pg.x = (e.clientX - b.left) / CW; pg.s = 1.5; onDirty(); }, { signal: ac.signal });
  }

  function glyphs() {
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      const i = r * cols + c; let g = glyph[i];
      if (!reduce && wood[i]) {
        const wave = Math.max(0, Math.sin(c * 0.04 - T * 0.9 - r * 0.05 + h2(c, r, 3) * 0.5)) ** 8, push = pg.s * Math.exp(-(((c - pg.x) / 15) ** 2));
        if (wave * 0.9 + push > 0.5) g = Math.max(0, g - 3);
      }
      if (g === shown[i]) continue;
      shown[i] = g;
      mask.x.clearRect(colX[c], rowY[r], colX[c + 1] - colX[c], rowY[r + 1] - rowY[r]);
      if (g >= 0) mask.x.drawImage(atlas.c, g * gw, 0, colX[c + 1] - colX[c], rowY[r + 1] - rowY[r], colX[c], rowY[r], colX[c + 1] - colX[c], rowY[r + 1] - rowY[r]);
    }
  }
  function draw(w: number[]) {
    const PW = cv.width, PH = cv.height;
    // while the light changes, the new scene is laid over the old one
    let sum = 0;
    const parts = w.map((v, i) => [v, i]).filter(([v]) => v > 0.01).sort((a, b) => b[0] - a[0]).map(([v, i]) => { sum += v; return { s: scene(i), a: v / sum, fog: LOOKS[i].fog }; });
    const each = (f: (p: (typeof parts)[number]) => void) => { for (const p of parts) { ctx.globalAlpha = p.a; f(p); } ctx.globalAlpha = 1; };
    glyphs();
    ctx.globalCompositeOperation = 'source-over'; ctx.clearRect(0, 0, PW, PH);
    each((p) => ctx.drawImage(p.s.back, 0, 0));
    // two sheets of mist slide past each other between the peaks and the trees
    ctx.imageSmoothingEnabled = true;
    each((p) => {
      const a = ctx.globalAlpha;
      for (const [y, h, wd, sp, al] of [[0.5, 0.2, 1500, 5, 0.95], [0.56, 0.17, 1000, -8, 0.95]]) {
        const ww = Math.round(wd * k); ctx.globalAlpha = a * p.fog * al;
        for (let x = -(((T * sp * k) % ww) + ww) % ww; x < PW; x += ww) ctx.drawImage(p.s.mist, x, PH * y, ww, PH * h);
      }
    });
    each((p) => ctx.drawImage(p.s.front, 0, 0));
    ctx.globalCompositeOperation = 'destination-out'; ctx.drawImage(gaps.c, 0, 0);
    ctx.globalCompositeOperation = 'source-over';
    ink.x.imageSmoothingEnabled = false;
    each((p) => {
      ink.x.globalCompositeOperation = 'copy'; ink.x.drawImage(mask.c, 0, 0);
      ink.x.globalCompositeOperation = 'source-in'; ink.x.drawImage(p.s.ink, 0, 0, cols, rows, 0, 0, colX[cols], rowY[rows]);
      ctx.drawImage(ink.c, 0, 0);
    });
  }

  return {
    render(now, dt, w) {
      if (!visible || !raw.length) return;
      if (!reduce) T += dt;
      pg.s *= Math.exp(-dt * 2);
      if (!reduce && last >= 0 && now - last < 80) return; // ~12 fps is plenty for mist and wind
      last = now; draw(w);
    },
    stop() { ac.abort(); ro.disconnect(); io.disconnect(); near.disconnect(); art?.forEach((b) => b.close()); },
  };
}
