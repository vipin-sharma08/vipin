// Footer: the Himalaya panorama in pixel art, drawn by three.js (WebGPURenderer on its WebGL2 backend).
// The scene renders into a low-res buffer with no antialiasing: one art pixel is a whole number of device pixels
// (3 CSS px, 2.5 on phones), scaled up nearest-neighbour and aligned to the device grid, so every pixel is hard-edged.
// Motion snaps to the art grid; haze and sky step in flat bands. World units are CSS px.
// Back to front: stars, a pale back range, the snow range (faceted rock and snow, couloirs, lit and shadow faces),
// clouds, valley haze, forested foothills, three rows of forest, two Himachali homes with chimney smoke, the meadow.
// Colour, night, monsoon, haze and alpenglow are worked out in the shader from one day colour per vertex.
// One wind field: gusts roll across left to right, trees bend from the root (crown moves most), the cursor is a gust.
// three is loaded only when the footer comes near the viewport. No loop of its own: the sky engine calls render().

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };

type T3 = typeof import('three/webgpu');

/* ---------- seeded helpers: the layout never shifts between visits ---------- */
function rng(seed: number) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (n: number) => { const x = Math.sin(n * 127.1 + 3.3) * 43758.5453; return x - Math.floor(x); };
const vnoise = (x: number, seed: number) => { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i + seed) * (1 - u) + hash(i + 1 + seed) * u; };

/* ---------- palette (day, sRGB). Night and monsoon are derived in the shader ---------- */
const P = {
  snow: '#fbfcfe', snowS: '#b9c7da', rock: '#8d96a6', rockS: '#4c566b', rock2: '#858fa0',
  back: '#aeb0cc', backS: '#9a9cbc', backSnow: '#e3e4f1',
  hill: '#5f8a72', hillS: '#466e5c', hill2: '#6f977c',
  pine: '#3d7650', pineS: '#26553a', deo: '#4b7b62', deoS: '#2f5a49', blue: '#557f74', blueS: '#36594f',
  leaf: '#5f9147', leafS: '#3f6c33', rhodo: '#4e7c3e', rhodoS: '#365d2c', bloom: '#d8435c', bloom2: '#f17d93',
  bark: '#6e4c37', barkS: '#4f3527',
  meadow: '#86ad5c', meadowS: '#71984c', meadowF: '#5f8b3f', grass: '#5f8c3e', grass2: '#93bb63', soil: '#5c4535',
  stone: '#aba79f', stoneS: '#908c85', wood: '#8d5b3b', woodS: '#6c432b', slate: '#5c6471', slate2: '#6d7684', slateS: '#474e5a', ridgeCap: '#3c424c',
  win: '#2d3540', frame: '#5b3b27', door: '#4d3222', cloud: '#ffffff', cloudS: '#e3e9f1', log: '#7a5034', logEnd: '#c79a6a',
};

/* ---------- geometry builder: flat triangles with per-vertex attributes for the shader ---------- */
class Geo {
  p: number[] = []; c: number[] = []; e: number[] = []; g: number[] = []; h: number[] = []; a: number[] = []; f: number[] = []; t: number[] = []; o: number[] = [];
  z = 0; emit = 0; glow = 0; haze = 0; ph = 0; tx = 0; base = 0; hgt = 1; bend = 0; alpha = 1; hazeGrad = 0; hazeTop = 0;
  col: { r: number; g: number; b: number };
  constructor(private T: T3, private cache: Map<string, InstanceType<T3['Color']>>) { this.col = new T.Color(); }
  set(hex: string, k = 1) { let c = this.cache.get(hex); if (!c) { c = new this.T.Color(hex); this.cache.set(hex, c); } this.col = { r: c.r * k, g: c.g * k, b: c.b * k }; return this; }
  v(x: number, y: number) {
    this.p.push(x, y, this.z); this.c.push(this.col.r, this.col.g, this.col.b);
    this.e.push(this.emit); this.g.push(this.glow);
    const hz = this.hazeGrad ? Math.min(1, this.haze + Math.max(0, (this.hazeTop - y) / this.hazeGrad) * 0.14) : this.haze;
    this.h.push(hz);
    const r = this.bend ? Math.max(0, (y - this.base) / this.hgt) : 0;
    this.a.push(this.bend * r * r * this.hgt); this.f.push(this.ph); this.t.push(this.tx); this.o.push(this.alpha);
  }
  tri(x1: number, y1: number, x2: number, y2: number, x3: number, y3: number) { this.v(x1, y1); this.v(x2, y2); this.v(x3, y3); }
  quad(ax: number, ay: number, bx: number, by: number, cx: number, cy: number, dx: number, dy: number) { this.tri(ax, ay, bx, by, cx, cy); this.tri(ax, ay, cx, cy, dx, dy); }
  rect(x: number, y: number, w: number, h: number) { this.quad(x, y, x + w, y, x + w, y + h, x, y + h); }
  circle(cx: number, cy: number, r: number, seg = 14, ry = r) { for (let i = 0; i < seg; i++) { const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2; this.tri(cx, cy, cx + Math.cos(a0) * r, cy + Math.sin(a0) * ry, cx + Math.cos(a1) * r, cy + Math.sin(a1) * ry); } }
  // a crown: the shaded disc, with a smaller lit disc offset up and to the left
  disc(cx: number, cy: number, r: number, lit: string, shade: string, seg = 18) {
    const z = this.z; this.set(shade).circle(cx, cy, r, seg); this.z = z + 0.001; this.set(lit).circle(cx - r * 0.16, cy + r * 0.14, r * 0.78, seg); this.z = z;
  }
  build() {
    const T = this.T, geo = new T.BufferGeometry(), F = (a: number[], n: number) => new T.Float32BufferAttribute(a, n);
    geo.setAttribute('position', F(this.p, 3)); geo.setAttribute('cDay', F(this.c, 3)); geo.setAttribute('emit', F(this.e, 1));
    geo.setAttribute('glow', F(this.g, 1)); geo.setAttribute('hz', F(this.h, 1)); geo.setAttribute('amp', F(this.a, 1));
    geo.setAttribute('ph', F(this.f, 1)); geo.setAttribute('tx', F(this.t, 1)); geo.setAttribute('alpha', F(this.o, 1));
    return geo;
  }
}

/* ---------- the scene ---------- */
type Built = { meshes: InstanceType<T3['Mesh']>[]; clouds: { m: InstanceType<T3['Mesh']>; v: number; w: number; x: number }[]; chimneys: number[][] };

function buildScene(T: T3, W: number, H: number, A: number, mats: { solid: InstanceType<T3['Material']>; mist: InstanceType<T3['Material']>; star: InstanceType<T3['Material']>; sky: InstanceType<T3['Material']> }, cache: Map<string, InstanceType<T3['Color']>>): Built {
  const s = H / 300; // scale of everything drawn at a fixed size (houses, grass)
  const G = Math.round(H * 0.17); // ground line
  const geo = new Geo(T, cache), meshes: InstanceType<T3['Mesh']>[] = [];
  const reset = () => { geo.emit = 0; geo.glow = 0; geo.haze = 0; geo.bend = 0; geo.hazeGrad = 0; geo.alpha = 1; };

  /* a mountain as stacked rows: jagged left and right edges, a wandering arete splitting lit and shadow faces */
  type PeakOpt = { cx: number; base: number; h: number; seed: number; z: number; haze: number; snowT: number; lit: string; shade: string; litAlt?: string; snow?: string; snowS?: string; k?: number };
  function peak(o: PeakOpt) {
    const r = rng(o.seed), n = Math.max(7, Math.round(o.h / (4.5 * s + 1.5)));
    const wl = o.h * (0.95 + r() * 0.55), wr = o.h * (0.95 + r() * 0.55);
    const kl = (o.k ?? 1) * (0.85 + r() * 0.35), kr = (o.k ?? 1) * (0.85 + r() * 0.35);
    const shL = r() < 0.6 ? [0.3 + r() * 0.3, 0.06 + r() * 0.08] : null, shR = r() < 0.6 ? [0.3 + r() * 0.3, 0.06 + r() * 0.08] : null;
    const bump = (t: number, sh: number[] | null) => (sh ? Math.max(0, 1 - Math.abs(t - sh[0]) / 0.13) * sh[1] : 0);
    const xl: number[] = [], xr: number[] = [], rx: number[] = [], ys: number[] = [];
    let wander = (r() - 0.45) * 0.5;
    for (let i = 0; i <= n; i++) {
      const t = i / n, top = i === n, j = top ? 0 : 1 - t * 0.4;
      ys.push(o.base + o.h * t);
      const L = o.cx - wl * ((1 - t) ** kl + bump(t, shL)) + (r() - 0.5) * wl * 0.07 * j;
      const R = o.cx + wr * ((1 - t) ** kr + bump(t, shR)) + (r() - 0.5) * wr * 0.07 * j;
      xl.push(top ? o.cx : Math.min(o.cx - 1, Math.max(L, i ? xl[i - 1] + 0.3 : L))); xr.push(top ? o.cx : Math.max(o.cx + 1, Math.min(R, i ? xr[i - 1] - 0.3 : R)));
      wander += (r() - 0.5) * 0.12;
      const span = xr[i] - xl[i], mid = o.cx + (1 - t) * wr * Math.max(-0.35, Math.min(0.45, wander));
      rx.push(top ? o.cx : Math.max(xl[i] + span * 0.14, Math.min(xr[i] - span * 0.14, mid)));
    }
    geo.haze = o.haze; geo.hazeGrad = o.h; geo.hazeTop = o.base + o.h * 0.55;
    // the snowline: a jagged curve with tongues of snow running down the gullies, clipped inside every face
    const tongues = Array.from({ length: 3 + Math.round(r() * 3) }, () => [o.cx + (r() - 0.5) * (wl + wr) * 0.8, (0.04 + r() * 0.1) * o.h, (4 + r() * 10) * s]);
    const snowY = o.base + o.h * o.snowT;
    const S = (x: number) => {
      let y = snowY + (vnoise(x / (18 * s + 6), o.seed) - 0.5) * o.h * 0.1 + (vnoise(x / (5 * s + 2), o.seed + 9) - 0.5) * o.h * 0.03;
      for (const [tx, d, tw] of tongues) { const k = 1 - Math.abs(x - tx) / tw; if (k > 0) y -= d * k * k; }
      return y;
    };
    const lerp = (a: number, b: number, u: number) => a + (b - a) * u;
    const paint = (lit: boolean, snow: boolean, vary: number, strata: string) => {
      geo.glow = snow ? (lit ? 1 : 0.45) : 0;
      geo.set(snow ? (lit ? o.snow! : o.snowS!) : lit ? strata : o.shade, snow ? 1 : vary);
    };
    for (let i = 0; i < n; i++) {
      const vary = 0.97 + r() * 0.05, strata = i % 3 === 1 && o.litAlt ? o.litAlt : o.lit, y0 = ys[i], y1 = ys[i + 1];
      const faces: [number, number, number, number, boolean][] = [[xl[i], rx[i], rx[i + 1], xl[i + 1], true], [rx[i], xr[i], xr[i + 1], rx[i + 1], false]];
      for (const [a0, b0, b1, a1, lit] of faces) {
        if (!o.snow || y1 < snowY - o.h * 0.32) { paint(lit, false, vary, strata); geo.quad(a0, y0, b0, y0, b1, y1, a1, y1); continue; }
        // around and above the snowline: cut the band into cells; snow runs down the gullies in diagonal streaks
        // parallel to the face, and rock ribs break through the snow, like a real range seen from far away
        const cols = Math.max(1, Math.ceil(Math.max(b0 - a0, b1 - a1) / (2.4 * s + 0.6)));
        const dir = lit ? -1 : 1, ym = (y0 + y1) / 2;
        for (let c = 0; c < cols; c++) {
          const u0 = c / cols, u1 = (c + 1) / cols, xc = lerp(lerp(a0, b0, (u0 + u1) / 2), lerp(a1, b1, (u0 + u1) / 2), 0.5);
          const g = xc + dir * (ym - o.base) * 0.85, line = S(xc);
          let snow: boolean;
          if (ym > line) snow = !(vnoise(g / (4 * s + 2), o.seed + 21) > 0.7 && ym < o.base + o.h * 0.86 && ym - line < o.h * 0.3);
          else snow = vnoise(g / (3.2 * s + 1.5), o.seed + 33) > 0.58 && ym > line - o.h * 0.3 * vnoise(xc / (14 * s + 4), o.seed + 5);
          paint(lit, snow, vary, strata);
          geo.quad(lerp(a0, b0, u0), y0, lerp(a0, b0, u1), y0, lerp(a1, b1, u1), y1, lerp(a1, b1, u0), y1);
        }
      }
    }
    reset();
  }

  /* trees. Conifers follow the real Himalayan species: whorls of near-horizontal branches that lift at the trunk
     and droop at the tips, gaps between whorls where the trunk shows, left and right never mirrored, each branch
     a clump with a sunlit top edge and a dark underside.
     deodar: broad layered tiers, blue-grey-green, nodding leader. bluepine: loose, feathery, silvery, branches low.
     spruce: dark, level branches with hanging curtains of branchlets. fir: narrow and pencil-like, near black-green. */
  type Kind = 'deodar' | 'bluepine' | 'spruce' | 'fir' | 'round' | 'rhodo';
  const CON: Record<string, { lit: string; mid: string; sh: string; w: number; n: number; droop: number; thick: number; profile: number }> = {
    deodar: { lit: '#86ab90', mid: '#527f68', sh: '#33584a', w: 0.44, n: 6, droop: 0.5, thick: 1.15, profile: 0.85 },
    bluepine: { lit: '#97bbaa', mid: '#64907f', sh: '#40665a', w: 0.36, n: 6, droop: 0.45, thick: 1.3, profile: 0.6 },
    spruce: { lit: '#67926a', mid: '#3a6545', sh: '#21402d', w: 0.31, n: 8, droop: 0.3, thick: 1.15, profile: 1 },
    fir: { lit: '#57825f', mid: '#30583c', sh: '#1c3826', w: 0.19, n: 9, droop: 0.2, thick: 1.25, profile: 1.1 },
  };
  function branch(x: number, yb: number, sgn: number, L: number, t: number, droop: number, c: { lit: string; mid: string; sh: string }, fringe: boolean, z: number) {
    const K = 6, top: number[][] = [], bot: number[][] = [];
    for (let k = 0; k <= K; k++) {
      const u = k / K, px = x + sgn * L * u;
      const lift = Math.sin(Math.PI * Math.min(1, u * 1.4)) * t * 0.35, fall = droop * u * u;
      const ty = yb + t * 0.5 * (1 - u) ** 0.6 + lift - fall, th = t * (1 - u * 0.5) * (u > 0.85 ? 0.7 : 1);
      top.push([px, ty]); bot.push([px, ty - th]);
    }
    const strip = (a: number[][], b: number[][]) => { for (let k = 0; k < a.length - 1; k++) geo.quad(b[k][0], b[k][1], b[k + 1][0], b[k + 1][1], a[k + 1][0], a[k + 1][1], a[k][0], a[k][1]); };
    const mixY = (f: number) => top.map((p, k) => [p[0], p[1] + (bot[k][1] - p[1]) * f]);
    geo.z = z; geo.set(c.sh); strip(top, bot);
    geo.z = z + 0.0003; geo.set(c.mid); strip(top, mixY(0.55));
    // the sunlit top edge, stronger on the side facing the light
    const edge = Math.max(A, t * 0.2);
    geo.z = z + 0.0006; geo.set(c.lit, sgn < 0 ? 1 : 0.92); strip(top.slice(1, K), top.slice(1, K).map((p) => [p[0], p[1] - edge]));
    if (fringe) { geo.z = z - 0.0002; geo.set(c.sh); for (let k = 1; k < K; k += 1) { const [px, py] = bot[k]; geo.rect(px - A / 2, py - t * (0.25 + hash(px) * 0.35), A, t * 0.4); } }
  }
  function tree(x: number, base: number, h: number, kind: Kind, z: number, haze: number, seed: number) {
    const r = rng(seed);
    geo.z = z; geo.haze = haze; geo.base = base; geo.hgt = h; geo.bend = 0.07; geo.ph = r() * 6.28; geo.tx = x;
    if (kind === 'round' || kind === 'rhodo') {
      const trunkW = Math.max(A, h * 0.07);
      geo.set(P.bark).rect(x - trunkW / 2, base, trunkW * 0.5, h * 0.3); geo.set(P.barkS).rect(x, base, trunkW * 0.5, h * 0.3);
      const lit = kind === 'rhodo' ? P.rhodo : P.leaf, sh = kind === 'rhodo' ? P.rhodoS : P.leafS, R = h * 0.3;
      const blobs = [[-0.42, 0.52, 0.72], [0.4, 0.5, 0.7], [0, 0.74, 0.86]];
      blobs.forEach(([dx, dy, k], i) => { geo.z = z + 0.004 + i * 0.003; geo.disc(x + dx * R, base + h * dy, R * k, lit, sh); });
      if (kind === 'rhodo') {
        geo.z = z + 0.014;
        for (let i = 0; i < 12; i++) {
          const a = r() * 6.28, d = Math.sqrt(r()) * R * 0.95;
          geo.set(r() < 0.7 ? P.bloom : P.bloom2).circle(x + Math.cos(a) * d * 1.1, base + h * 0.64 + Math.sin(a) * d * 0.85, Math.max(A * 0.75, h * 0.028), 7);
        }
      }
      reset(); return;
    }
    const c = CON[kind], N = c.n + Math.floor(r() * 2);
    // the trunk runs almost to the top, tapering, behind every branch
    const tw = Math.max(A, h * 0.05), lean = (r() - 0.5) * h * 0.03;
    geo.set(P.bark).quad(x - tw / 2, base, x, base, x + lean, base + h * 0.9, x + lean - tw * 0.2, base + h * 0.9);
    geo.set(P.barkS).quad(x, base, x + tw / 2, base, x + lean + tw * 0.2, base + h * 0.9, x + lean, base + h * 0.9);
    const y0 = base + h * (kind === 'bluepine' ? 0.12 : 0.18), y1 = base + h * 0.86, step = (y1 - y0) / N;
    for (let j = 0; j < N; j++) {
      const f = j / (N - 1), yb = y0 + j * step, tx = x + lean * (yb - base) / (h * 0.9);
      const hwBase = h * c.w * (1 - f) ** c.profile + h * 0.03;
      for (const sgn of [-1, 1]) {
        // whorls are staggered and uneven: no mirrored pairs
        const L = hwBase * (0.7 + r() * 0.55), yy = yb + (sgn > 0 ? step * (0.25 + r() * 0.35) : r() * step * 0.2);
        if (j > 0 && r() < 0.06) continue; // a missing branch leaves a gap in the silhouette
        branch(tx, yy, sgn, L, step * c.thick * (0.85 + r() * 0.3), step * c.droop * (1 + f * 0.3) + L * 0.12 * c.droop, c, kind === 'spruce', z + 0.004 + (N - j) * 0.002 + (sgn > 0 ? 0.001 : 0));
      }
    }
    // the leader: a deodar's nods to one side
    geo.z = z + 0.003; const lt = base + h, lx = x + lean;
    if (kind === 'deodar') { geo.set(c.mid).quad(lx - A, y1, lx + A, y1, lx + h * 0.04 + A * 0.5, lt - h * 0.02, lx + h * 0.02, lt); geo.set(c.lit).rect(lx - A, y1, A, (lt - y1) * 0.6); }
    else { geo.set(c.mid).tri(lx - step * 0.5, y1 - step * 0.3, lx + step * 0.5, y1 - step * 0.3, lx, lt); geo.set(c.lit).tri(lx - step * 0.5, y1 - step * 0.3, lx, y1 - step * 0.3, lx, lt); }
    reset();
  }

  /* ---------- stars (night only, behind everything) ---------- */
  {
    const st = new Geo(T, cache), r = rng(7);
    st.z = -98; st.set('#ffffff');
    for (let i = 0; i < Math.round(W / 22); i++) { const x = Math.floor(r() * W / A) * A, y = Math.floor(H * (0.45 + r() * 0.53) / A) * A; st.ph = r() * 6.28; st.rect(x, y, A, A); }
    const m = new T.Mesh(st.build(), mats.star); m.frustumCulled = false; meshes.push(m);
  }

  /* ---------- sky: fades from the page colour at the top to a pale horizon behind the range ---------- */
  {
    const sg = new Geo(T, cache); sg.z = -99;
    const y0 = H * 0.36, y1 = H * 0.9;
    for (let x = 0; x < W; x += 80) { sg.alpha = 1; sg.v(x, y0); sg.v(x + 80, y0); sg.alpha = 0; sg.v(x + 80, y1); sg.alpha = 1; sg.v(x, y0); sg.alpha = 0; sg.v(x + 80, y1); sg.v(x, y1); }
    sg.alpha = 1; sg.rect(0, 0, W, y0);
    const m = new T.Mesh(sg.build(), mats.sky); m.frustumCulled = false; meshes.push(m);
  }

  /* ---------- the pale back range ---------- */
  const BACK = [[0.08, 0.66], [0.22, 0.76], [0.35, 0.6], [0.49, 0.82], [0.63, 0.86], [0.77, 0.7], [0.91, 0.78]];
  const room = (b: number) => H * 0.86 - b;
  BACK.forEach(([f, k], i) => {
    const b = H * 0.22; geo.z = -84 + i * 0.05;
    peak({ cx: f * W + (hash(i + 70) - 0.5) * 40, base: b, h: room(b) * k, seed: 900 + i * 13, z: geo.z, haze: 0.3, snowT: 0.5, lit: P.back, shade: P.backS, snow: P.backSnow, snowS: P.back });
  });

  /* ---------- the snow range ---------- */
  const FAR = [[0.03, 0.6], [0.16, 0.76], [0.3, 0.62], [0.43, 0.72], [0.57, 0.97], [0.7, 0.66], [0.84, 0.8], [0.97, 0.6]];
  FAR.map(([f, k], i) => ({ f, k, i })).sort((a, b) => b.k - a.k).forEach(({ f, k, i }, order) => {
    const b = H * 0.27; geo.z = -72 + order * 0.05;
    peak({ cx: f * W + (hash(i + 200) - 0.5) * 30, base: b, h: (H * 0.95 - b) * k, seed: 300 + i * 31, z: geo.z, haze: 0.06, snowT: k > 0.85 ? 0.38 : k > 0.7 ? 0.45 : 0.55, lit: P.rock, shade: P.rockS, litAlt: P.rock2, snow: P.snow, snowS: P.snowS });
  });

  /* ---------- forested ridgelines: a solid ridge with a serrated edge of tiny conifers, mist between ---------- */
  const ridge = (seed: number, baseY: number, amp: number, z: number, haze: number, lit: string, shade: string, th: number) => {
    const r = rng(seed), yb = (x: number) => baseY + (vnoise(x / 260, seed) - 0.5) * amp + (vnoise(x / 70, seed + 3) - 0.5) * amp * 0.35;
    geo.z = z; geo.haze = haze; geo.set(shade);
    for (let x = 0; x < W; x += 8) geo.quad(x, G - 4 * s, x + 8, G - 4 * s, x + 8, yb(x + 8), x, yb(x));
    geo.z = z + 0.01;
    for (let x = -A; x < W + A; x += A * (2 + Math.floor(r() * 2))) {
      const h = th * (0.55 + r() * 0.8), hw = h * 0.26, y = yb(x) - A;
      geo.set(lit, 0.95 + r() * 0.1).tri(x - hw, y, x, y, x, y + h); geo.set(shade).tri(x, y, x + hw, y, x, y + h);
    }
    reset();
  };
  ridge(61, G + H * 0.27, H * 0.1, -56, 0.3, '#6b9087', '#587d74', H * 0.06);
  ridge(67, G + H * 0.16, H * 0.07, -49, 0.12, '#4f7f62', '#3d6a50', H * 0.075);

  /* ---------- forest: far, middle and front rows ---------- */
  const homes = [{ x: Math.round(W * 0.42), half: 44 * s, kind: 'house' as const }, { x: Math.round(W * 0.76), half: 34 * s, kind: 'hut' as const }];
  const clear = (x: number, pad: number) => homes.every((hm) => Math.abs(x - hm.x) > hm.half + pad);
  const row = (seed: number, z: number, base: number, hMin: number, hMax: number, gMin: number, gMax: number, haze: number, kinds: Kind[], weights: number[], pad: number | null) => {
    const r = rng(seed); let x = -10 - r() * gMax, i = 0;
    while (x < W + 20) {
      let q = r(), kind = kinds[0];
      for (let k = 0; k < kinds.length; k++) { if (q < weights[k]) { kind = kinds[k]; break; } q -= weights[k]; }
      const h = H * (hMin + r() * (hMax - hMin)) * (kind === 'round' || kind === 'rhodo' ? 0.72 : 1);
      if (pad === null || clear(x, pad + h * 0.25)) tree(x, base - r() * 2, h, kind, z + i * 0.02, haze, seed * 1000 + i);
      x += H * (gMin + r() * (gMax - gMin)); i++;
    }
  };
  row(11, -44, G + 7 * s, 0.11, 0.18, 0.022, 0.04, 0.3, ['fir', 'spruce', 'deodar'], [0.4, 0.35, 0.25], null);
  row(23, -34, G + 3 * s, 0.17, 0.28, 0.05, 0.09, 0.12, ['deodar', 'spruce', 'round', 'fir', 'bluepine'], [0.3, 0.2, 0.12, 0.18, 0.2], 6);

  /* ---------- the meadow behind the homes ---------- */
  geo.z = -38; geo.set(P.meadowS);
  for (let x = 0; x < W; x += 24) { const a = G + 6 * s + vnoise(x / 90, 3) * 5 * s, b = G + 6 * s + vnoise((x + 24) / 90, 3) * 5 * s; geo.quad(x, 0, x + 24, 0, x + 24, b, x, a); }

  /* ---------- the homes ---------- */
  const chimneys: number[][] = [];
  for (const hm of homes) {
    const x = hm.x, b = G - 2 * s; geo.z = -26; reset();
    if (hm.kind === 'house') {
      // kath-kuni: courses of stone and timber, a timber upper floor with a balcony, slate roof
      const w = 62 * s, h1 = 30 * s, h2 = 22 * s, L = x - w / 2;
      geo.set(P.stoneS).rect(L - 2 * s, b, w + 4 * s, 4 * s);
      for (let k = 0, y = b + 4 * s; y < b + h1; k++) { const hh = (k % 2 ? 2.4 : 3.6) * s; geo.set(k % 2 ? P.wood : k % 4 === 0 ? P.stone : P.stoneS).rect(L, y, w, Math.min(hh, b + h1 - y)); y += hh; }
      geo.z += 0.01; geo.set(P.woodS).rect(L + w * 0.62, b + 4 * s, w * 0.12, h1 * 0.6); geo.set(P.door).rect(L + w * 0.635, b + 4 * s, w * 0.09, h1 * 0.55);
      geo.set(P.frame).rect(L + w * 0.14, b + h1 * 0.38, 11 * s, 11 * s); geo.emit = 1; geo.set(P.win).rect(L + w * 0.14 + 1.6 * s, b + h1 * 0.38 + 1.6 * s, 7.8 * s, 7.8 * s); geo.emit = 0;
      geo.z = -26.02; geo.set(P.wood).rect(L, b + h1, w, h2); geo.set(P.woodS).rect(L + w * 0.5, b + h1, w * 0.5, h2);
      geo.z = -25.98;
      for (const wx of [0.2, 0.62]) { geo.set(P.frame).rect(L + w * wx, b + h1 + h2 * 0.36, 12 * s, 11 * s); geo.emit = 1; geo.set(P.win).rect(L + w * wx + 1.6 * s, b + h1 + h2 * 0.36 + 1.6 * s, 8.8 * s, 7.8 * s); geo.emit = 0; }
      // balcony: a deck, posts and a rail that stand proud of the wall
      geo.z = -25.96; const by = b + h1;
      geo.set(P.woodS).rect(L - 5 * s, by - 2 * s, w + 10 * s, 3 * s); geo.set(P.wood).rect(L - 5 * s, by + 8 * s, w + 10 * s, 2 * s);
      for (let px = L - 4 * s; px <= L + w + 4 * s; px += Math.max(2 * A, 5.5 * s)) geo.set(P.woodS).rect(px, by + 1 * s, A, 7 * s);
      // roof
      const rb = b + h1 + h2, ov = 10 * s, rh = 22 * s; geo.z = -25.94;
      geo.set(P.woodS).rect(L - ov, rb - 2 * s, w + ov * 2, 2.5 * s);
      const rows = 6;
      for (let k = 0; k < rows; k++) {
        const t0 = k / rows, t1 = (k + 1) / rows, x0 = L - ov + (w * 0.3 + ov) * t0, x1 = L - ov + (w * 0.3 + ov) * t1, X0 = L + w + ov - (w * 0.3 + ov) * t0, X1 = L + w + ov - (w * 0.3 + ov) * t1, mx = x + 2 * s;
        geo.set(k % 2 ? P.slate2 : P.slate).quad(x0, rb + rh * t0, mx, rb + rh * t0, mx, rb + rh * t1, x1, rb + rh * t1);
        geo.set(P.slateS, k % 2 ? 1.08 : 1).quad(mx, rb + rh * t0, X0, rb + rh * t0, X1, rb + rh * t1, mx, rb + rh * t1);
      }
      geo.set(P.ridgeCap).rect(L + w * 0.3 - 1 * s, rb + rh, w * 0.4 + 2 * s, 2.4 * s);
      const cx = L + w * 0.72; geo.z = -25.995; geo.set(P.stoneS).rect(cx, rb + rh * 0.4, 6 * s, rh * 0.85); geo.set(P.ridgeCap).rect(cx - 1 * s, rb + rh * 1.25, 8 * s, 2 * s);
      chimneys.push([cx + 3 * s, rb + rh * 1.25 + 2 * s, s]);
    } else {
      // stone hut with a slate lean-to roof and a woodpile
      const w = 40 * s, hh = 22 * s, L = x - w / 2, rr = rng(17);
      for (let y = b, k = 0; y < b + hh; y += 4.4 * s, k++) for (let xx = L + (k % 2 ? -3 * s : 0); xx < L + w; xx += 7 * s) {
        const x0 = Math.max(L, xx), x1 = Math.min(L + w, xx + 7 * s); geo.set(rr() < 0.5 ? P.stone : P.stoneS, 0.95 + rr() * 0.08).rect(x0, y, x1 - x0 - 0.6 * s, Math.min(4.4 * s, b + hh - y) - 0.6 * s);
      }
      geo.z += 0.01; geo.set(P.door).rect(L + w * 0.58, b, 9 * s, 14 * s);
      geo.set(P.frame).rect(L + w * 0.16, b + hh * 0.45, 9 * s, 8 * s); geo.emit = 1; geo.set(P.win).rect(L + w * 0.16 + 1.5 * s, b + hh * 0.45 + 1.5 * s, 6 * s, 5 * s); geo.emit = 0;
      const rb = b + hh, ov = 7 * s, rh = 14 * s; geo.z = -25.94;
      geo.set(P.woodS).rect(L - ov, rb - 1.5 * s, w + ov * 2, 2 * s);
      for (let k = 0; k < 4; k++) {
        const t0 = k / 4, t1 = (k + 1) / 4, inset = (w * 0.32 + ov);
        geo.set(k % 2 ? P.slate2 : P.slate).quad(L - ov + inset * t0, rb + rh * t0, x, rb + rh * t0, x, rb + rh * t1, L - ov + inset * t1, rb + rh * t1);
        geo.set(P.slateS).quad(x, rb + rh * t0, L + w + ov - inset * t0, rb + rh * t0, L + w + ov - inset * t1, rb + rh * t1, x, rb + rh * t1);
      }
      geo.set(P.ridgeCap).rect(L + w * 0.32 - ov * 0 - 1 * s, rb + rh, w * 0.36 + 2 * s, 2 * s);
      // woodpile: stacked log ends under a little roof
      const wx = L + w + 4 * s; geo.z = -25.9;
      for (let rI = 0; rI < 3; rI++) for (let c = 0; c < 4 - rI; c++) { const cx = wx + (c + rI * 0.5) * 4.6 * s + 2.3 * s, cy = b + 2.3 * s + rI * 4 * s; geo.set(P.log).circle(cx, cy, 2.3 * s, 10); geo.z += 0.001; geo.set(P.logEnd).circle(cx, cy, 1.2 * s, 8); geo.z -= 0.001; }
      geo.z += 0.01; geo.set(P.slateS).quad(wx - 1 * s, b + 13 * s, wx + 21 * s, b + 12 * s, wx + 21 * s, b + 14 * s, wx - 1 * s, b + 15.5 * s);
      chimneys.push([L + w * 0.25, rb + rh * 0.8, s]);
    }
    reset();
  }

  /* ---------- front row, then the meadow and grass in front of their roots ---------- */
  row(37, -20, G - 4 * s, 0.3, 0.5, 0.11, 0.2, 0, ['deodar', 'bluepine', 'spruce', 'rhodo', 'fir'], [0.32, 0.22, 0.16, 0.18, 0.12], 10);
  geo.z = -12;
  for (let x = 0; x < W; x += 20) {
    const a = G - 2 * s + vnoise(x / 70, 9) * 4 * s, b = G - 2 * s + vnoise((x + 20) / 70, 9) * 4 * s;
    geo.set(P.meadowF).quad(x, 4 * s, x + 20, 4 * s, x + 20, b, x, a);
    geo.set(P.meadow).quad(x, a - 3 * s, x + 20, b - 3 * s, x + 20, b, x, a);
  }
  geo.set(P.soil).rect(0, 0, W, 4 * s);
  // a footpath from the house door down through the meadow
  geo.z = -11.6;
  { const d0 = W * 0.42 + 62 * s * 0.18, steps = 14;
    for (let i = 0; i < steps; i++) {
      const t0 = i / steps, t1 = (i + 1) / steps, px = (t: number) => d0 + Math.sin(t * 2.6) * 40 * s + t * t * 90 * s, py = (t: number) => (G - 3 * s) * (1 - t), pw = (t: number) => (7 + t * 22) * s;
      geo.set('#b59b6e').quad(px(t0) - pw(t0) / 2 - A, py(t0), px(t0) + pw(t0) / 2 + A, py(t0), px(t1) + pw(t1) / 2 + A, py(t1), px(t1) - pw(t1) / 2 - A, py(t1));
      geo.z += 0.001; geo.set('#cdb588').quad(px(t0) - pw(t0) / 2, py(t0), px(t0) + pw(t0) / 2, py(t0), px(t1) + pw(t1) / 2, py(t1), px(t1) - pw(t1) / 2, py(t1)); geo.z -= 0.001;
    } }
  // a few boulders with moss on top
  geo.z = -10.8;
  for (const [f, k, yy] of [[0.07, 16, 10], [0.6, 11, 22], [0.94, 14, 6]]) {
    const x = f * W, y = yy * s, rr = k * s; geo.set('#7d8288').circle(x, y + rr * 0.45, rr, 16, rr * 0.75);
    geo.z += 0.001; geo.set('#a2a7ad').circle(x - rr * 0.18, y + rr * 0.62, rr * 0.72, 16, rr * 0.52);
    geo.z += 0.001; geo.set('#7f9a52').circle(x - rr * 0.2, y + rr * 1.0, rr * 0.45, 12, rr * 0.18); geo.z = -10.8;
  }
  geo.z = -11; const fr = rng(91);
  for (let i = 0; i < W / 9; i++) { const x = fr() * W, y = 6 * s + fr() * (G - 12 * s); geo.set(fr() < 0.5 ? P.meadow : P.grass, 0.95).circle(x, y, (1.5 + fr() * 2.5) * s, 8, (0.8 + fr()) * s); }
  geo.z = -10.5;
  for (let i = 0; i < W / 26; i++) { const x = fr() * W, y = 8 * s + fr() * (G - 14 * s); geo.set(fr() < 0.6 ? '#f4f1e6' : '#f2c94c').rect(Math.floor(x / A) * A, Math.floor(y / A) * A, A, A); }
  geo.z = -10; const gr = rng(77);
  for (let x = 0; x < W; x += A * (1 + Math.floor(gr() * 3))) {
    const h = (3 + gr() * 7) * s, y = G - 4 * s + vnoise(x / 70, 9) * 4 * s - gr() * 2 * s;
    geo.base = y; geo.hgt = h; geo.bend = 0.6; geo.ph = gr() * 6.28; geo.tx = x;
    geo.set(gr() < 0.5 ? P.grass : P.grass2).rect(Math.floor(x / A) * A, y, A, h);
    geo.bend = 0;
  }
  const solid = new T.Mesh(geo.build(), mats.solid); solid.frustumCulled = false; meshes.push(solid);

  /* ---------- clouds: flat, crisp, drifting ---------- */
  const clouds: Built['clouds'] = [], cr = rng(55);
  for (let i = 0; i < Math.max(3, Math.round(W / 300)); i++) {
    const cg = new Geo(T, cache), w = (40 + cr() * 50) * s * 1.4, h = w * 0.3;
    const bumps = [[0.2, 0.36], [0.42, 0.6], [0.66, 0.5], [0.85, 0.32]];
    // shaded underside first, then the same puffs in white lifted a little: a clean two-tone cloud
    bumps.forEach(([f, k], j) => { cg.z = j * 0.001; cg.set(P.cloudS).circle(w * f, h * 0.3, h * k * 1.3, 20, h * k); });
    bumps.forEach(([f, k], j) => { cg.z = 0.01 + j * 0.001; cg.set(P.cloud).circle(w * f - h * 0.05, h * 0.3 + h * 0.13, h * k * 1.22, 20, h * k * 0.92); });
    const m = new T.Mesh(cg.build(), mats.solid); m.frustumCulled = false;
    m.position.set(cr() * (W + w) - w, H * (0.56 + cr() * 0.3), i % 2 ? -78 : -60);
    clouds.push({ m, v: 3 + cr() * 6, w, x: m.position.x }); m.position.y = Math.round(m.position.y / A) * A; meshes.push(m);
  }

  /* ---------- haze: smooth bands that settle in the valleys ---------- */
  {
    const hg = new Geo(T, cache);
    const band = (y0: number, y1: number, z: number, a: number) => { hg.z = z; for (let x = 0; x < W; x += 40) { hg.alpha = a; hg.v(x, y0); hg.v(x + 40, y0); hg.alpha = 0; hg.v(x + 40, y1); hg.alpha = a; hg.v(x, y0); hg.alpha = 0; hg.v(x + 40, y1); hg.v(x, y1); } };
    band(H * 0.22, H * 0.44, -66, 0.35);
    band(G + H * 0.12, G + H * 0.28, -52, 0.35); band(G + 4 * s, G + H * 0.12, -46, 0.3);
    band(G + 6 * s, G + H * 0.1, -36, 0.4);
    const m = new T.Mesh(hg.build(), mats.mist); m.frustumCulled = false; meshes.push(m);
  }
  return { meshes, clouds, chimneys };
}

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ac = new AbortController();
  const hourParam = Number(new URLSearchParams(location.search).get('hour'));
  let ready = false, visible = false, dead = false, loading = false, centred = false;
  let W = 0, H = 0, T = 0;
  const pg = { x: -9999, s: 0, lx: 0, lt: 0 };
  // filled in once three has loaded
  let api: null | {
    T: T3; renderer: InstanceType<T3['WebGPURenderer']>; scene: InstanceType<T3['Scene']>; cam: InstanceType<T3['OrthographicCamera']>;
    U: Record<string, { value: any }>; mats: { solid: any; mist: any; star: any; sky: any }; built: Built | null; smoke: { m: any; mat: any; age: number; k: number }[]; cache: Map<string, any>;
  } = null;

  async function load() {
    if (loading) return; loading = true;
    try {
      const T3m: T3 = await import('three/webgpu');
      const tsl: any = await import('three/tsl');
      if (dead) return;
      const { attribute, uniform, vec3, float, sin, exp, mix, dot, positionLocal, clamp, floor } = tsl;
      const steps = (v: any, n: number) => floor(v.mul(n).add(0.5)).div(n);
      const renderer = new T3m.WebGPURenderer({ canvas: cv, antialias: false, alpha: true, forceWebGL: true }); // WebGL2 backend: the path we can verify headless
      renderer.outputColorSpace = T3m.SRGBColorSpace; renderer.toneMapping = T3m.NoToneMapping;
      renderer.setClearColor(0x000000, 0);
      await renderer.init();
      if (dead) { renderer.dispose(); return; }
      const U = {
        t: uniform(0), w: uniform(new T3m.Vector3(1, 0, 0)), haze: uniform(new T3m.Color('#eef2f5')), mistC: uniform(new T3m.Color('#f6f8f9')),
        art: uniform(3), glowC: uniform(new T3m.Color('#ff9f86')), skyC: uniform(new T3m.Color('#d6e4f1')), glow: uniform(0), wind: uniform(1), px: uniform(-9999), ps: uniform(0), mist: uniform(1),
      };
      const cDay = attribute('cDay', 'vec3'), emit = attribute('emit', 'float'), glow = attribute('glow', 'float'), hz = attribute('hz', 'float');
      const amp = attribute('amp', 'float'), ph = attribute('ph', 'float'), tx = attribute('tx', 'float'), alpha = attribute('alpha', 'float');
      // colour: day as drawn; night is moonlit blue with warm windows; monsoon is greyer and a touch darker
      const lum = dot(cDay, vec3(0.2126, 0.7152, 0.0722));
      const mon = mix(cDay, vec3(lum, lum, lum), 0.38).mul(0.9);
      const nig = mix(cDay.mul(vec3(0.12, 0.16, 0.3)).add(vec3(0.003, 0.005, 0.012)), vec3(1.0, 0.56, 0.2), emit);
      let col = cDay.mul(U.w.x).add(nig.mul(U.w.y)).add(mon.mul(U.w.z));
      col = col.add(U.glowC.mul(glow.mul(U.glow)));
      col = mix(col, U.haze, steps(hz, 6));
      // wind: a gust wave rolling left to right, idle sway, and a push where the cursor moves
      const wave = sin(tx.mul(0.0055).sub(U.t.mul(1.05))).mul(0.5).add(0.5);
      const idle = sin(U.t.mul(1.5).add(ph)).mul(0.28).add(sin(U.t.mul(2.6).add(ph.mul(1.7))).mul(0.1));
      const d = tx.sub(U.px).div(150);
      const push = U.ps.mul(exp(d.mul(d).negate()));
      const dx = amp.mul(idle.add(0.15).add(wave.mul(wave).mul(wave).mul(0.9)).mul(U.wind).add(push));
      const solid = new T3m.MeshBasicNodeMaterial({ side: T3m.DoubleSide }); solid.colorNode = col; solid.positionNode = positionLocal.add(vec3(floor(dx.div(U.art).add(0.5)).mul(U.art), 0, 0));
      const mist = new T3m.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, side: T3m.DoubleSide });
      mist.colorNode = U.mistC;
      mist.opacityNode = steps(clamp(alpha.mul(U.mist).mul(sin(positionLocal.x.mul(0.0045).add(U.t.mul(0.06))).mul(0.18).add(0.82)), 0, 1), 4);
      const star = new T3m.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      star.colorNode = vec3(0.85, 0.9, 1.0);
      star.opacityNode = U.w.y.mul(steps(sin(U.t.mul(1.3).add(ph.mul(5.0))).mul(0.3).add(0.7), 3));
      const sky = new T3m.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
      sky.colorNode = U.skyC; sky.opacityNode = steps(alpha.pow(1.3), 7);
      const scene = new T3m.Scene(), cam = new T3m.OrthographicCamera(0, 1, 1, 0, -100, 100);
      api = { T: T3m, renderer, scene, cam, U, mats: { solid, mist, star, sky }, built: null, smoke: [], cache: new Map() };
      void float;
      ready = true; size(); onDirty();
    } catch {
      // no WebGPU and no WebGL: the footer stays empty rather than half-drawn
      cv.parentElement?.classList.add('off');
    }
  }

  let ART = 3;
  function size() {
    if (!api) return;
    const box = cv.parentElement!, phone = innerWidth < 600;
    const bw = phone ? 1280 : box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    const { renderer, cam, scene, T: T3m } = api;
    // one art pixel = k device pixels, k a whole number, so the upscale is exact
    const dpr = devicePixelRatio || 1, k = Math.max(1, Math.round((phone ? 2.5 : 3) * dpr)), TW = Math.ceil((bw * dpr) / k), TH = Math.ceil((bh * dpr) / k);
    ART = k / dpr; U_art(ART);
    renderer.setPixelRatio(1); renderer.setSize(TW, TH, false);
    const cw = TW * ART, ch = TH * ART;
    cv.style.width = cw + 'px'; cv.style.height = ch + 'px';
    // sit the canvas on the device pixel grid
    cv.style.transform = ''; const rc = cv.getBoundingClientRect();
    const fx = ((rc.left * dpr) % 1 + 1) % 1, fy = ((rc.top * dpr) % 1 + 1) % 1;
    if (fx > 0.001 || fy > 0.001) cv.style.transform = `translate(${-fx / dpr}px,${-fy / dpr}px)`;
    if (cw === W && ch === H && api.built) { onDirty(); return; }
    W = cw; H = ch;
    cam.left = 0; cam.right = W; cam.top = H; cam.bottom = 0; cam.updateProjectionMatrix();
    if (api.built) for (const m of api.built.meshes) { scene.remove(m); m.geometry.dispose(); }
    for (const p of api.smoke) { scene.remove(p.m); p.m.geometry.dispose(); p.mat.dispose(); }
    api.built = buildScene(T3m, W, H, ART, api.mats, api.cache);
    for (const m of api.built.meshes) scene.add(m);
    // chimney smoke: a few soft round puffs per chimney
    api.smoke = [];
    for (const [cx, cy, sc] of api.built.chimneys) for (let i = 0; i < 6; i++) {
      const mat = new T3m.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, color: 0xdfe4ea });
      const m = new T3m.Mesh(new T3m.CircleGeometry(1, 20), mat); m.position.set(cx, cy, -25.5); m.frustumCulled = false;
      scene.add(m); api.smoke.push({ m, mat, age: i / 6, k: sc });
    }
    // on phones the panorama is wider than the screen and scrolls sideways: open on the middle
    if (!centred && box.scrollWidth > box.clientWidth + 4) { box.scrollLeft = (box.scrollWidth - box.clientWidth) / 2; centred = true; }
    onDirty();
  }
  const ro = new ResizeObserver(() => size()); ro.observe(cv.parentElement || cv);
  const U_art = (v: number) => { if (api) api.U.art.value = v; };
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) { load(); onDirty(); } }, { rootMargin: '600px 0px' });
  io.observe(cv);

  /* the cursor or a finger is a gust; a tap is a strong one */
  const toX = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * W; };
  if (!reduce) {
    cv.addEventListener('pointermove', (e) => {
      const x = toX(e), now = performance.now() / 1000, dt = Math.max(0.016, now - pg.lt);
      if (pg.lt && now - pg.lt < 0.2) { const vx = (x - pg.lx) / dt; pg.s = Math.max(-1.6, Math.min(1.6, pg.s * 0.6 + vx / 260)); }
      pg.x = x; pg.lx = x; pg.lt = now; onDirty();
    }, { passive: true, signal: ac.signal });
    cv.addEventListener('pointerdown', (e) => { pg.x = toX(e); pg.s = 2; onDirty(); }, { signal: ac.signal });
  }

  const C = (hex: string, out: any) => out.set(hex);
  return {
    render(now, dt, w) {
      if (!ready || !api || !visible || !api.built) return;
      const { U, renderer, scene, cam, T: T3m } = api;
      if (!reduce) T += dt;
      U.t.value = T;
      (U.w.value as InstanceType<T3['Vector3']>).set(w[0], w[1], w[2]);
      // haze and mist follow the page: near white by day, deep navy at night
      const mixC = (d: string, n: string, m: string, out: any) => { const a = new T3m.Color(d), b = new T3m.Color(n), c = new T3m.Color(m); out.setRGB(a.r * w[0] + b.r * w[1] + c.r * w[2], a.g * w[0] + b.g * w[1] + c.g * w[2], a.b * w[0] + b.b * w[1] + c.b * w[2]); };
      mixC('#e8eef4', '#1a2235', '#dfe5e9', U.haze.value); mixC('#f6f8f9', '#0b0f1a', '#eef1f2', U.mistC.value); mixC('#c6d9ec', '#111a2d', '#d0d9df', U.skyC.value);
      // alpenglow: the snow blushes at dawn and dusk in Bengaluru
      const ist = new Date(Date.now() + 19800000), hr = Number.isFinite(hourParam) && hourParam > 0 ? hourParam : ist.getUTCHours() + ist.getUTCMinutes() / 60;
      const bell = (c: number, sp: number) => Math.exp(-(((hr - c) / sp) ** 2));
      U.glow.value = Math.max(bell(6.3, 0.6), bell(18.0, 0.6)) * 0.55 * (1 - w[2]);
      U.mist.value = 1 + bell(7, 1.4) * 0.35 + w[2] * 0.4;
      U.wind.value = 1 + w[2] * 0.9;
      pg.s *= Math.exp(-dt * 2.2); U.px.value = pg.x; U.ps.value = pg.s * 9;
      // clouds drift with the wind and wrap around
      const snap = (v: number) => Math.round(v / ART) * ART;
      for (const c of api.built.clouds) { if (!reduce) c.x += c.v * dt * (U.wind.value as number); if (c.x > W + 10) c.x = -c.w - 10; c.m.position.x = snap(c.x); }
      // smoke rises, leans downwind, grows and fades
      for (const p of api.smoke) {
        if (!reduce) p.age = (p.age + dt / 5.5) % 1;
        const [cx, cy] = api.built.chimneys[api.smoke.indexOf(p) / 6 | 0], a = p.age;
        p.m.position.x = snap(cx + a * a * 26 * p.k * (U.wind.value as number) + Math.sin(T * 0.8 + a * 6) * 1.5 * p.k);
        p.m.position.y = snap(cy + a * 30 * p.k); p.m.position.z = -25.5 + a * 0.01;
        const r = Math.max(ART, (2 + a * 7) * p.k); p.m.scale.set(r, r, 1);
        p.mat.opacity = Math.round(Math.min(1, a * 8) * (1 - a) * 0.55 * 4) / 4;
        C(w[1] > 0.5 ? '#4a5266' : '#dfe4ea', p.mat.color);
      }
      renderer.render(scene, cam);
    },
    stop() {
      dead = true; ac.abort(); ro.disconnect(); io.disconnect();
      if (api) { api.built?.meshes.forEach((m) => m.geometry.dispose()); api.smoke.forEach((p) => { p.m.geometry.dispose(); p.mat.dispose(); }); api.renderer.dispose(); api = null; }
    },
  };
}
