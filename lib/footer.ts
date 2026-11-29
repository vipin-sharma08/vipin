// Footer: the Himalaya panorama in pixel art. The art is painted one pixel at a time (lib/footer-art.ts);
// three.js (WebGPURenderer on its WebGL2 backend) shows each painted layer as a texture at exactly one texel
// per art pixel, with nearest sampling, into a low-res buffer that the page scales up by a whole number of
// device pixels and aligns to the device grid. Nothing is ever resampled, so every pixel stays hard-edged.
// The sky is left transparent so the range rises straight out of the page, the way the header's sky dissolves into it.
// Layers, back to front: stars, clouds, the painted range, then four rows of conifers from far to near. Night, monsoon and alpenglow are a colour transform in the shader; windows glow
// from an emission layer. Trees sway by shifting whole pixel rows, more toward the crown, in one wind field
// that rolls left to right; the cursor or a finger is a gust. three loads only when the footer nears the viewport.
// No loop of its own: the sky engine calls render().
import { Pix, rng, conifer, cloud, stars, paintBackground, haze, cabin, puff, type Sprite } from './footer-art';

export type Footer = { render: (now: number, dt: number, w: number[]) => void; stop: () => void };
type T3 = typeof import('three/webgpu');

type Tree = { s: Sprite; x: number; y: number; amp: number; ph: number };
type Scene = { W: number; H: number; meshes: any[]; clouds: { m: any; x: number; v: number; w: number }[]; puffs: { m: any; op: any; age: number; c: number }[]; chimneys: number[][] };

export function startFooter(cv: HTMLCanvasElement, reduce: boolean, onDirty: () => void): Footer {
  const ac = new AbortController();
  const hourParam = Number(new URLSearchParams(location.search).get('hour'));
  let ready = false, visible = false, dead = false, loading = false, T = 0, ART = 3;
  const pg = { x: -9999, s: 0, lx: 0, lt: 0 };
  let api: null | { T: T3; tsl: any; renderer: any; scene: any; cam: any; U: Record<string, any>; built: Scene | null } = null;

  async function load() {
    if (loading) return; loading = true;
    try {
      const T3m: T3 = await import('three/webgpu');
      const tsl: any = await import('three/tsl');
      if (dead) return;
      const renderer = new T3m.WebGPURenderer({ canvas: cv, antialias: false, alpha: true, forceWebGL: true }); // WebGL2 backend: the path we can verify headless
      renderer.outputColorSpace = T3m.SRGBColorSpace; renderer.toneMapping = T3m.NoToneMapping; renderer.setClearColor(0x000000, 0);
      await renderer.init();
      if (dead) { renderer.dispose(); return; }
      const { uniform } = tsl;
      const U = {
        t: uniform(0), w: uniform(new T3m.Vector3(1, 0, 0)), glow: uniform(0), glowC: uniform(new T3m.Color('#ff9f86')), wind: uniform(1),
        px: uniform(-9999), ps: uniform(0),
      };
      api = { T: T3m, tsl, renderer, scene: new T3m.Scene(), cam: new T3m.OrthographicCamera(0, 1, 1, 0, -10, 10), U, built: null };
      ready = true; size(); onDirty();
    } catch {
      cv.parentElement?.classList.add('off'); // no WebGL: the footer stays empty rather than half-drawn
    }
  }

  /* ---------- materials: a painted texture, recoloured for the theme ---------- */
  function material(map: any, o: { emit?: any; glow?: boolean; sway?: number; opacity?: any; transparent?: boolean } = {}) {
    const { T: T3m, tsl, U } = api!;
    const { texture, uv, attribute, vec2, vec3, sin, exp, mix, dot, floor, smoothstep } = tsl;
    const m = new T3m.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, transparent: !!o.transparent });
    let st = uv();
    if (o.sway) {
      // shift whole rows of pixels: none at the root, most at the crown
      const amp = attribute('amp', 'float'), ph = attribute('ph', 'float'), tx = attribute('tx', 'float'), ly = attribute('ly', 'float');
      const idle = sin(U.t.mul(1.4).add(ph)).mul(0.35).add(sin(U.t.mul(2.3).add(ph.mul(1.7))).mul(0.12));
      const wave = sin(tx.mul(0.028).sub(U.t.mul(1.0))).mul(0.5).add(0.5);
      const d = tx.sub(U.px).div(40);
      const sway = idle.add(0.15).add(wave.mul(wave).mul(wave).mul(0.9)).mul(U.wind).add(U.ps.mul(exp(d.mul(d).negate())));
      const shift = floor(amp.mul(sway).mul(ly.mul(ly)).add(0.5));
      st = vec2(st.x.sub(shift.div(o.sway)), st.y);
    }
    const tex = texture(map, st), c = tex.rgb;
    const lum = dot(c, vec3(0.2126, 0.7152, 0.0722));
    const night = c.mul(vec3(0.13, 0.17, 0.32)).add(vec3(0.004, 0.006, 0.014));
    const mon = mix(c, vec3(lum, lum, lum), 0.38).mul(0.9);
    let col = c.mul(U.w.x).add(night.mul(U.w.y)).add(mon.mul(U.w.z));
    if (o.glow) col = col.add(U.glowC.mul(U.glow).mul(smoothstep(0.86, 0.98, lum)));
    if (o.emit) col = mix(col, texture(o.emit, uv()).rgb, texture(o.emit, uv()).a.mul(U.w.y.mul(0.92).add(U.w.z.mul(0.3))));
    m.colorNode = col;
    m.opacityNode = o.opacity ? tex.a.mul(o.opacity) : tex.a;
    if (!o.transparent) m.alphaTest = 0.5;
    return m;
  }
  function tex(p: Pix) {
    const t = new api!.T.CanvasTexture(p.canvas());
    t.magFilter = t.minFilter = api!.T.NearestFilter; t.generateMipmaps = false; t.colorSpace = api!.T.SRGBColorSpace;
    return t;
  }
  function plane(map: any, mat: any, x: number, y: number, w: number, h: number, order: number) {
    const m = new api!.T.Mesh(new api!.T.PlaneGeometry(w, h), mat); m.position.set(x + w / 2, y + h / 2, 0); m.renderOrder = order; m.frustumCulled = false; void map; return m;
  }
  // a row of trees in one atlas and one mesh; each quad carries its sway
  function treeMesh(trees: Tree[], order: number) {
    const T3m = api!.T, AW = 1024;
    let ax = 0, ay = 0, rowH = 0;
    const place = trees.map((t) => { const w = t.s.p.w, h = t.s.p.h; if (ax + w > AW) { ax = 0; ay += rowH + 1; rowH = 0; } const at = [ax, ay]; ax += w + 1; rowH = Math.max(rowH, h); return at; });
    const AH = ay + rowH + 1, atlas = new Pix(AW, AH);
    trees.forEach((t, i) => { const [px, py] = place[i]; for (let y = 0; y < t.s.p.h; y++) for (let x = 0; x < t.s.p.w; x++) if (t.s.p.has(x, y)) atlas.set(px + x, AH - py - t.s.p.h + y, t.s.p.get(x, y)); });
    const pos: number[] = [], uvs: number[] = [], amp: number[] = [], ph: number[] = [], tx: number[] = [], ly: number[] = [];
    trees.forEach((t, i) => {
      const [px, py] = place[i], w = t.s.p.w, h = t.s.p.h, x0 = t.x - t.s.ox, y0 = t.y;
      const u0 = px / AW, u1 = (px + w) / AW, v1 = 1 - py / AH, v0 = 1 - (py + h) / AH;
      const corners = [[x0, y0, u0, v0, 0], [x0 + w, y0, u1, v0, 0], [x0 + w, y0 + h, u1, v1, 1], [x0, y0, u0, v0, 0], [x0 + w, y0 + h, u1, v1, 1], [x0, y0 + h, u0, v1, 1]];
      for (const [x, y, u, v, l] of corners) { pos.push(x, y, 0); uvs.push(u, v); amp.push(t.amp); ph.push(t.ph); tx.push(t.x); ly.push(l); }
    });
    const g = new T3m.BufferGeometry(), F = (a: number[], n: number) => new T3m.Float32BufferAttribute(a, n);
    g.setAttribute('position', F(pos, 3)); g.setAttribute('uv', F(uvs, 2)); g.setAttribute('amp', F(amp, 1)); g.setAttribute('ph', F(ph, 1)); g.setAttribute('tx', F(tx, 1)); g.setAttribute('ly', F(ly, 1));
    const m = new T3m.Mesh(g, material(tex(atlas), { sway: AW })); m.renderOrder = order; m.frustumCulled = false;
    return m;
  }

  /* ---------- compose the panorama ---------- */
  function build(W: number, H: number): Scene {
    const gt = Math.round(H * 0.27), meshes: any[] = [];
    const bg = paintBackground(W, H, gt);
    // a dense Himalayan forest: rows of conifers from far (small, pale, hazy) to near (big, dark, sharp)
    const r = rng(97), kinds = ['spruce', 'deodar', 'fir', 'bluepine', 'spruce', 'deodar', 'fir'] as const;
    const phone = W < 260;
    // one cozy cabin in a clearing, between the third and fourth rows of trees
    const cs = phone ? 0.8 : Math.max(0.9, Math.min(1.25, H / 130)), cw = Math.round(54 * cs), cx0 = Math.round(W * (phone ? 0.2 : 0.3)), cy0 = Math.round(gt * 0.42);
    const home = new Pix(W, H), glow = new Pix(W, H), chim = cabin(home, glow, cx0, cy0, cs);
    const clearOf = (x: number, ri: number) => ri < 2 || x < cx0 - (ri === 3 ? 10 : 4) || x > cx0 + cw + (ri === 3 ? 10 : 2);
    const rowSpec = [
      // base, min h, max h, min gap, max gap, haze
      [gt + 5, 0.1, 0.16, 4, 7, 0.5],
      [gt - 2, 0.16, 0.25, 6, 10, 0.3],
      [Math.round(gt * 0.45), 0.27, 0.38, 12, 18, 0.12],
      [-Math.round(H * 0.05), 0.44, 0.62, 22, 34, 0],
    ];
    const rows: Tree[][] = rowSpec.map(([yb, h0, h1, g0, g1, hz], ri) => {
      const out: Tree[] = [];
      for (let x = -Math.floor(r() * g1), i = 0; x < W + g1; x += Math.round((g0 + Math.floor(r() * (g1 - g0 + 1))) * (phone ? 1.2 : 1)), i++) {
        if (!clearOf(x, ri)) continue;
        const h = Math.round(H * (h0 + r() * (h1 - h0))), sp = conifer(kinds[Math.floor(r() * kinds.length)], h, 1000 * (ri + 1) + i);
        haze(sp.p, hz);
        out.push({ s: sp, x, y: yb + Math.floor(r() * 4) - 2, amp: Math.max(1, Math.round(h / 30)), ph: r() * 6.28 });
      }
      return out.sort((a, b) => b.y - a.y);
    });
    const sp = new Pix(W, H); stars(sp, W, H, gt + Math.round(H * 0.3), 13);
    meshes.push(plane(null, material(tex(sp), { transparent: true, opacity: api!.U.w.y }), 0, 0, W, H, 1));
    // clouds
    const clouds: Scene['clouds'] = [], cr = rng(55);
    for (let i = 0; i < Math.max(2, Math.round(W / 160)); i++) {
      const w = 18 + Math.floor(cr() * 24), cp = cloud(w, 60 + i), x = Math.floor(cr() * W), y = Math.round(H * (0.76 + cr() * 0.16));
      const m = plane(null, material(tex(cp)), x, y, cp.w, cp.h, 2); clouds.push({ m, x, v: 1.5 + cr() * 2.5, w: cp.w }); meshes.push(m);
    }
    meshes.push(plane(null, material(tex(bg), { glow: true }), 0, 0, W, H, 3));
    rows.forEach((row, i) => meshes.push(treeMesh(row, i < 3 ? 4 + i : 9)));
    meshes.push(plane(null, material(tex(home), { emit: tex(glow) }), 0, 0, W, H, 7));
    // chimney smoke
    const puffs: Scene['puffs'] = [], pt = tex(puff());
    for (let i = 0; i < 5; i++) { const op = api!.tsl.uniform(0); const m = plane(null, material(pt, { transparent: true, opacity: op }), 0, 0, 5, 5, 8); puffs.push({ m, op, age: i / 5, c: 0 }); meshes.push(m); }
    return { W, H, meshes, clouds, puffs, chimneys: [chim] };
  }
  function size() {
    if (!api) return;
    const box = cv.parentElement!, phone = innerWidth < 600;
    const bw = box.clientWidth, bh = box.clientHeight; if (!bw || !bh) return;
    // one art pixel = k device pixels, k a whole number, so the upscale is exact
    const dpr = devicePixelRatio || 1, k = Math.max(1, Math.round((phone ? 2 : 3) * dpr)), TW = Math.ceil((bw * dpr) / k), TH = Math.ceil((bh * dpr) / k);
    ART = k / dpr;
    api.renderer.setPixelRatio(1); api.renderer.setSize(TW, TH, false);
    cv.style.width = TW * ART + 'px'; cv.style.height = TH * ART + 'px';
    // sit the canvas on the device pixel grid
    cv.style.transform = ''; const rc = cv.getBoundingClientRect();
    const fx = ((rc.left * dpr) % 1 + 1) % 1, fy = ((rc.top * dpr) % 1 + 1) % 1;
    if (fx > 0.001 || fy > 0.001) cv.style.transform = `translate(${-fx / dpr}px,${-fy / dpr}px)`;
    if (api.built && api.built.W === TW && api.built.H === TH) { onDirty(); return; }
    if (api.built) for (const m of api.built.meshes) { api.scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
    api.cam.left = 0; api.cam.right = TW; api.cam.top = TH; api.cam.bottom = 0; api.cam.updateProjectionMatrix();
    api.built = build(TW, TH);
    for (const m of api.built.meshes) api.scene.add(m);
    onDirty();
  }
  const ro = new ResizeObserver(() => size()); ro.observe(cv.parentElement || cv);
  const io = new IntersectionObserver((es) => { visible = es[0].isIntersecting; if (visible) { load(); onDirty(); } }, { rootMargin: '600px 0px' });
  io.observe(cv);

  /* the cursor or a finger is a gust; a tap is a strong one */
  const toX = (e: PointerEvent) => { const b = cv.getBoundingClientRect(); return ((e.clientX - b.left) / b.width) * (api?.built?.W || 0); };
  if (!reduce) {
    cv.addEventListener('pointermove', (e) => {
      const x = toX(e), now = performance.now() / 1000, dt = Math.max(0.016, now - pg.lt);
      if (pg.lt && now - pg.lt < 0.2) { const vx = (x - pg.lx) / dt; pg.s = Math.max(-1.6, Math.min(1.6, pg.s * 0.6 + vx / 90)); }
      pg.x = x; pg.lx = x; pg.lt = now; onDirty();
    }, { passive: true, signal: ac.signal });
    cv.addEventListener('pointerdown', (e) => { pg.x = toX(e); pg.s = 2; onDirty(); }, { signal: ac.signal });
  }

  return {
    render(_now, dt, w) {
      if (!ready || !api || !visible || !api.built) return;
      const { U, built: B } = api;
      if (!reduce) T += dt;
      U.t.value = T; U.w.value.set(w[0], w[1], w[2]);
      // alpenglow: the snow blushes at dawn and dusk in Bengaluru
      const ist = new Date(Date.now() + 19800000), hr = Number.isFinite(hourParam) && hourParam > 0 ? hourParam : ist.getUTCHours() + ist.getUTCMinutes() / 60;
      const bell = (c: number, sp: number) => Math.exp(-(((hr - c) / sp) ** 2));
      U.glow.value = Math.max(bell(6.3, 0.6), bell(18.0, 0.6)) * 0.5 * (1 - w[2]);
      U.wind.value = 1 + w[2] * 0.9;
      pg.s *= Math.exp(-dt * 2.2); U.px.value = pg.x; U.ps.value = pg.s * 2.5;
      for (const c of B.clouds) { if (!reduce) c.x += c.v * dt * U.wind.value; if (c.x > B.W + 2) c.x = -c.w - 2; c.m.position.x = Math.round(c.x) + c.w / 2; }
      for (const p of B.puffs) {
        if (!reduce) p.age = (p.age + dt / 6) % 1;
        const [cx, cy] = B.chimneys[p.c], a = p.age;
        p.m.position.set(Math.round(cx + a * a * 10 * U.wind.value + Math.sin(T * 0.9 + a * 6) * 0.8), Math.round(cy + a * 14) + 2.5, 0);
        p.m.position.x += 0.5; const s = a < 0.3 ? 0.6 : a < 0.7 ? 1 : 1.4; p.m.scale.set(s, s, 1);
        p.op.value = Math.round(Math.min(1, a * 6) * (1 - a) * 0.8 * 3) / 3;
      }
      api.renderer.render(api.scene, api.cam);
    },
    stop() {
      dead = true; ac.abort(); ro.disconnect(); io.disconnect();
      if (api) { api.built?.meshes.forEach((m) => { m.geometry.dispose(); m.material.dispose(); }); api.renderer.dispose(); api = null; }
    },
  };
}

