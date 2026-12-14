// Footer: the range in ASCII, made the way the header sky is made. lib/footer-art.ts gives one record
// per cell (layer, fractional coverage of the ridgeline, snow, mist, texture); here every cell of the
// header's grid (6 x 9.75 CSS px) becomes a coloured tile with a hairline gap and one bold monospace
// glyph on it, exactly as the header composites: the tile carries the picture, the glyph the texture.
// Aerial perspective does the work: the farther the layer, the closer its tile is to the page colour.
// Fractional coverage on the ridgeline cells picks a lighter tile and a sparser glyph, so no stair-steps.
// The range fades into the page at the top and at the bottom (CSS). Mist drifts slowly sideways.
// A plain 2D canvas, ~12 fps, only while on screen. The sky engine calls render().
import { paintScene, hash2, type Scene, type Variant } from './footer-art';

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };

const CW = 6, CH = 9.75; // the header's cell
// ?foot=d copies the way unvalley.me sets its footer: a tighter cell, no grid between tiles, the colour in the
// bold glyph and only a whisper of it in the tile, in a centred block above the copyright rather than full bleed
const LOOSE_CW = 5.02, LOOSE_CH = 8.11, LOOSE_FONT = 8.33;
const FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace';
const RAMP = '.:+*ox%#@';
// his drawing is not a ramp alone: the silhouette is struck with slashes, pipes and underscores,
// and that is what makes it read as a drawing rather than a dither. They sit after the ramp, so a
// ramp index means the same thing it always did.
const OUTLINE = '\\/|_-';
const CHARS = RAMP + OUTLINE;
const DEFAULT: Variant = 'b';
// The garland setting carries its own colour, the way unvalley.me's does: not one grey ramp but a few
// shades per material, cool rock and warm stone, snow at the top of the back range, and the odd bright
// fleck. Two families only, so it never turns into a rainbow. Five stops, shadow to highlight, per band.
const BAND_RAMPS: string[][][] = [
  [ // day
    ['#3f5376', '#60779e', '#8aa0c1', '#b5c6dd', '#e2ebf6'], // the snowy range at the back
    ['#3d3326', '#5e4f3a', '#846f53', '#ab9878', '#d2c4a8'], // warm stone
    ['#2a3440', '#3e4c59', '#58687a', '#7a8c9d', '#a2b2c2'], // cool rock up close
  ],
  [ // night
    ['#1b2440', '#2b3760', '#404e85', '#5c6aa8', '#8a94c6'],
    ['#14110f', '#221c17', '#342b22', '#473b2e', '#5d4e3c'],
    ['#070a12', '#0d121d', '#161d2d', '#222c42', '#33405c'],
  ],
  [ // monsoon
    ['#5b6a78', '#82909c', '#aab6c0', '#d2dadf', '#eef2f4'],
    ['#423c35', '#5f574c', '#827865', '#a9a08c', '#cdc6b6'],
    ['#2d3438', '#434c51', '#616c72', '#86919a', '#adb7bd'],
  ],
];
const ACCENTS: string[][] = [['#d08840', '#4e90cf'], ['#7a6ba8', '#9c8450'], ['#b08654', '#5b86a0']];

type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
// day: pale blue-grey far, slate near. night: the navy ramp, the nearest layer only just above the page.
// monsoon: the day palette, greyer. "page" is the page background, so the far layers sit close to it.
type Pal = { page: RGB; far: RGB; near: RGB; snow: RGB; haze: RGB; deep: RGB; lite: RGB; warm: RGB };
const PAL: Pal[] = [
  { page: hex('#f6f8f9'), far: hex('#b9c7d8'), near: hex('#58647a'), snow: hex('#ffffff'), haze: hex('#eef2f5'), deep: hex('#39414f'), lite: hex('#ffffff'), warm: hex('#b9875a') },
  { page: hex('#05070d'), far: hex('#232e4c'), near: hex('#0a0e1a'), snow: hex('#7b86ad'), haze: hex('#121a2e'), deep: hex('#04060b'), lite: hex('#939ec6'), warm: hex('#7a6a9c') },
  { page: hex('#eef1f2'), far: hex('#c0cacc'), near: hex('#5d686e'), snow: hex('#f4f7f7'), haze: hex('#e4e9ea'), deep: hex('#3f484d'), lite: hex('#ffffff'), warm: hex('#99887a') },
];

// ?foot=sky drops the ridges and puts a second ascii-sky in the footer, the same band as the header.
// lib/sky.ts reads this and mounts that instead of calling startFooter.
export const footVariant = (): Variant | 'sky' | 'd' => {
  const q = new URLSearchParams(location.search).get('foot');
  return q === 'a' || q === 'b' || q === 'c' || q === 'sky' || q === 'd' ? q : DEFAULT;
};

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const v = footVariant(), loose = v === 'd', variant: Variant = v === 'sky' ? DEFAULT : v;
  const cw = loose ? LOOSE_CW : CW, ch = loose ? LOOSE_CH : CH, fs = loose ? LOOSE_FONT : 8.4;
  const ctx = cv.getContext('2d')!;
  const off = () => { const c = document.createElement('canvas'); return { c, x: c.getContext('2d')! }; };
  const tiles = off(), tint = off(), mask = off(), ink = off(), gaps = off(), atlas = off();
  let cols = 0, rows = 0, dpr = 1, sc: Scene | null = null, gi: Int8Array = new Int8Array(0), hole: Uint8Array = new Uint8Array(0);
  let visible = false, T = 0, last = -1, wKey = '', gw = 0, gh = 0, wNow = [1, 0, 0];
  let stars: { x: number; r: number; p: number; big: boolean }[] = [];
  let hazy: number[] = []; // the cells mist drifts through, so the per-frame pass stays short
  let colX: number[] = [], rowY: number[] = [];

  function compose() {
    sc = paintScene(cols, rows, variant);
    const { l, cov, shade, snow, mist, tex, tone, edge, layers } = sc;
    gi = new Int8Array(cols * rows); hole = new Uint8Array(cols * rows);
    const airy = cols < 120 ? 0.96 : 0.92; // with no tile behind them the glyphs carry everything, so the masses stay solid
    stars = []; hazy = [];
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const k = r * cols + x, i = l[k];
      if (i < 0) {
        gi[k] = -1;
        if (mist[k] > 0.04) hazy.push(k);
        else {
          // the header's stars carry on above the range at night; seeded, so they never move
          const h = Math.abs(Math.sin(x * 12.9898 + r * 78.233) * 43758.5453) % 1;
          if (h < 0.022) stars.push({ x, r, p: h * 300, big: h < 0.004 });
        }
        continue;
      }
      const cap = layers[i].cap;
      // density: nearer layers denser, the shadow face a step denser, snow and mist sparser,
      // and a ridgeline cell only as dense as the layer fills it
      // in the garland setting the glyph follows the tone, so the shaded rock is dense and the lit faces open up
      let d = loose
        ? (0.60 + 0.26 * layers[i].depth + 0.38 * (1 - tone[k])) * (0.94 + 0.12 * tex[k])
        : (0.26 + 0.64 * layers[i].depth) * (0.78 + 0.44 * tex[k]) * (1.14 - 0.34 * shade[k]);
      if (!layers[i].tiles) d *= 1.9; // no tile under it: the glyphs have to carry the shape on their own
      d *= cov[k] * (1 - (loose ? 0.45 : 0.6) * snow[k]) * (1 - 0.55 * mist[k]);
      // the garland setting leaves the thin parts of a face empty rather than filling them with dots, so the
      // page shows through the rock the way it shows through his plants. Dense where it is in shadow.
      // the silhouette first, and it is never punched through: one outline glyph per column, so every
      // mass is drawn round its edge the way his are, and the ramp only fills what is inside
      if (loose && edge[k]) { gi[k] = RAMP.length + edge[k] - 1; continue; }
      if (loose && hash2(x, r, 333) > airy + (1 - airy) * Math.min(1, d)) { gi[k] = -1; hole[k] = 1; continue; }
      gi[k] = Math.max(0, Math.min(cap, Math.round(d * cap)));
    }
  }

  function theme(w: number[]) {
    if (!sc) return;
    const { l, below, cov, snow, mist, tone, accent, layers } = sc;
    const page: RGB = [0, 0, 0], far: RGB = [0, 0, 0], near: RGB = [0, 0, 0], sn: RGB = [0, 0, 0], hz: RGB = [0, 0, 0];
    const dp: RGB = [0, 0, 0], lt: RGB = [0, 0, 0], wm: RGB = [0, 0, 0];
    for (let j = 0; j < 3; j++) {
      dp[j] = PAL[0].deep[j] * w[0] + PAL[1].deep[j] * w[1] + PAL[2].deep[j] * w[2];
      lt[j] = PAL[0].lite[j] * w[0] + PAL[1].lite[j] * w[1] + PAL[2].lite[j] * w[2];
      wm[j] = PAL[0].warm[j] * w[0] + PAL[1].warm[j] * w[1] + PAL[2].warm[j] * w[2];
      page[j] = PAL[0].page[j] * w[0] + PAL[1].page[j] * w[1] + PAL[2].page[j] * w[2];
      far[j] = PAL[0].far[j] * w[0] + PAL[1].far[j] * w[1] + PAL[2].far[j] * w[2];
      near[j] = PAL[0].near[j] * w[0] + PAL[1].near[j] * w[1] + PAL[2].near[j] * w[2];
      sn[j] = PAL[0].snow[j] * w[0] + PAL[1].snow[j] * w[1] + PAL[2].snow[j] * w[2];
      hz[j] = PAL[0].haze[j] * w[0] + PAL[1].haze[j] * w[1] + PAL[2].haze[j] * w[2];
    }
    const flat = layers.map((v) => mix(far, near, Math.pow(v.depth, 0.85)));
    // the garland setting shades each layer over its own small ramp, so the rock is speckled, never a flat fill.
    // Aerial perspective still rules: the farther the layer, the narrower its ramp and the closer it is to the page.
    // five stops per band, blended across the three themes so a theme change crossfades like everything else
    const band: RGB[][] = BAND_RAMPS[0].map((_, b) => BAND_RAMPS[0][b].map((_, j) =>
      [0, 1, 2].map((c) => hex(BAND_RAMPS[0][b][j])[c] * w[0] + hex(BAND_RAMPS[1][b][j])[c] * w[1] + hex(BAND_RAMPS[2][b][j])[c] * w[2]) as RGB));
    const acc: RGB[] = [0, 1].map((j) => [0, 1, 2].map((c) => hex(ACCENTS[0][j])[c] * w[0] + hex(ACCENTS[1][j])[c] * w[1] + hex(ACCENTS[2][j])[c] * w[2]) as RGB);
    const stop = (b: number, q: number): RGB => {
      const r = band[Math.min(band.length - 1, b)], u = Math.max(0, Math.min(1, q)) * (r.length - 1), j = Math.min(r.length - 2, Math.floor(u));
      return mix(r[j], r[j + 1], u - j);
    };
    const T1 = tiles.x.createImageData(cols, rows), T2 = tint.x.createImageData(cols, rows);
    for (let k = 0; k < cols * rows; k++) {
      const i = l[k], o = k * 4;
      let t: RGB, e: RGB;
      if (i < 0) t = page;
      else {
        t = loose ? stop(i, tone[k]) : flat[i];
        if (loose && accent[k]) t = mix(t, acc[(k + i) & 1], 0.7);
        if (snow[k] > 0) t = mix(t, sn, snow[k] * 0.85);
        // the ridgeline: the cell is part this layer, part whatever is behind it
        if (cov[k] < 1) t = mix(below[k] >= 0 ? flat[below[k]] : page, t, cov[k]);
        if (mist[k] > 0) t = mix(t, hz, mist[k] * 0.8);
      }
      const tl = (0.2126 * t[0] + 0.7152 * t[1] + 0.0722 * t[2]) / 255;
      // ink: a touch lighter than the tile on dark tiles, a touch darker on light ones.
      // A layer that shows no tile (variant c) is carried by its glyphs alone, so they take its own colour.
      if (i >= 0 && !layers[i].tiles) { t = page; e = mix(page, flat[i], 0.9) as RGB; }
      else if (loose) e = t; // the glyph carries the whole colour: his footer is text on the page, with no tile behind it
      else e = (tl < 0.72 ? t.map((v) => v + (255 - v) * 0.24) : t.map((v) => v * 0.86)) as RGB;
      T1.data[o] = t[0]; T1.data[o + 1] = t[1]; T1.data[o + 2] = t[2];
      // the loose style lays down no tile anywhere, so the page shows between the glyphs exactly as it
      // does on his page, and the band has no rectangle edge
      T1.data[o + 3] = loose ? 0 : 255;
      T2.data[o] = e[0]; T2.data[o + 1] = e[1]; T2.data[o + 2] = e[2]; T2.data[o + 3] = 255;
    }
    tiles.x.putImageData(T1, 0, 0); tint.x.putImageData(T2, 0, 0);
  }

  function size() {
    const box = cv.parentElement!, bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    dpr = Math.min(devicePixelRatio || 1, 3);
    const pw = Math.round(bw * dpr), ph = Math.round(bh * dpr);
    cv.width = pw; cv.height = ph;
    cols = Math.ceil(bw / cw); rows = Math.ceil(bh / ch);
    for (const L of [mask, ink, gaps]) { L.c.width = pw; L.c.height = ph; }
    tiles.c.width = tint.c.width = cols; tiles.c.height = tint.c.height = rows;
    colX = Array.from({ length: cols + 1 }, (_, c) => Math.round(c * cw * dpr)); rowY = Array.from({ length: rows + 1 }, (_, r) => Math.round(r * ch * dpr));
    // the hairline grid between cells, as in the header. The loose style has none: the tiles touch
    const line = Math.max(1, Math.round(dpr));
    gaps.x.clearRect(0, 0, pw, ph);
    if (!loose) { gaps.x.fillStyle = '#000'; colX.forEach((x) => gaps.x.fillRect(x, 0, line, ph)); rowY.forEach((y) => gaps.x.fillRect(0, y, pw, line)); }
    // white glyphs, fitted inside a cell
    gw = Math.ceil(cw * dpr); gh = Math.ceil(ch * dpr); atlas.c.width = gw * CHARS.length; atlas.c.height = gh;
    atlas.x.clearRect(0, 0, atlas.c.width, gh);
    atlas.x.fillStyle = '#fff'; atlas.x.font = `bold ${(fs * dpr).toFixed(2)}px ${FONT}`; atlas.x.textAlign = 'center'; atlas.x.textBaseline = 'alphabetic';
    for (let j = 0; j < CHARS.length; j++) atlas.x.fillText(CHARS[j], j * gw + gw / 2 + (loose ? 0 : line / 2), gh * 0.8);
    compose(); wKey = ''; last = -1; onDirty();
  }
  const ro = new ResizeObserver(size); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) onDirty(); });
  io.observe(cv);

  function draw() {
    if (!sc) return;
    const W = cv.width, H = cv.height, mist = sc.mist;
    mask.x.clearRect(0, 0, W, H);
    for (let r = 0; r < rows; r++) for (let x = 0; x < cols; x++) {
      const g = gi[r * cols + x];
      if (g >= 0) mask.x.drawImage(atlas.c, g * gw, 0, gw, gh, colX[x], rowY[r], gw, gh);
    }
    // mist in the open sky: dithered . and : only, never a solid stripe, drifting slowly sideways
    for (const k of hazy) {
      const x = k % cols, r = (k - x) / cols;
      const m = mist[k] * (reduce ? 0.86 : 0.72 + 0.28 * Math.sin(x * 0.11 - T * 0.22 - r * 0.05));
      const z = hash2(x, r, 77);
      if (m > z * 0.95) mask.x.drawImage(atlas.c, (m > 0.62 && z < 0.4 ? 1 : 0) * gw, 0, gw, gh, colX[x], rowY[r], gw, gh);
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
      if (!visible || !sc) return;
      const key = w.map((v) => v.toFixed(2)).join();
      if (key !== wKey) { wKey = key; wNow = w.slice(); theme(w); last = -1; }
      if (!reduce) T += dt;
      if (last >= 0 && (reduce || now - last < 80)) return; // ~12 fps is plenty for drifting mist
      last = now; draw();
    },
    stop() { ro.disconnect(); io.disconnect(); },
  };
}
