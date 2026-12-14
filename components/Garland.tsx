'use client';
// The garland: the ASCII Himalaya that closes the page.
// Three layers share one 200 x 26 grid of 5 x 8.125 cells, drawn over a container query so the whole
// range scales with its box and never reflows:
//   1. tiles, an SVG of soft colour blocks a hairline short of the cell, so the page shows through
//   2. glyphs, a <pre> of the character grid, every colour a custom property
//   3. sparkles, an SVG that blanks a cell and prints a growing star or a glint on it, ~11 fps
// A scheme is picked at random on every load (?scheme=0..9 pins one for screenshots); the palettes
// live in app/garland.css and follow the page theme, day and night.
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { AIR, CH, COLS, CW, GLINTS, GLYPHS, PETAL, ROWS, SCHEMES, STARS, TILES } from '@/lib/garland-data';

type Frame = [number, number, string][];

// a star opens, spreads its arms, then closes; a glint only breathes once
const STAR: Frame[] = [
  [[0, 0, '.']],
  [[0, 0, '+']],
  [[0, 0, '*'], [-1, 0, '-'], [1, 0, '-'], [0, -1, '|'], [0, 1, '|']],
  [[0, 0, '*'], [-1, 0, '-'], [1, 0, '-'], [-2, 0, '.'], [2, 0, '.'], [0, -1, '|'], [0, 1, '|']],
  [[0, 0, '+'], [-1, 0, '-'], [1, 0, '-'], [0, -1, "'"], [0, 1, '.']],
  [[0, 0, '+']],
  [[0, 0, '.']],
];
const GLINT: Frame[] = [[[0, 0, '.']], [[0, 0, '+']], [[0, 0, '*']], [[0, 0, '+']], [[0, 0, '.']]];
const INK = ['sp-a', 'sp-b', 'sp-c'];

type Live = { frames: Frame[]; age: number; r: number; c: number } | null;

function useSparkles(host: React.RefObject<SVGSVGElement | null>) {
  useEffect(() => {
    const svg = host.current;
    if (!svg || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const slots = Array.from(svg.querySelectorAll('g'), (g) => ({
      erase: g.querySelector('path')!,
      text: g.querySelector('text')!,
      live: null as Live,
    }));
    const taken = new Set<number>();
    // a star needs elbow room, a glint only its own cell
    const footprint = (frames: Frame[], r: number, c: number) => {
      const [dx, dy] = frames === STAR ? [2, 1] : [0, 0];
      const out: number[] = [];
      for (let y = -dy; y <= dy; y++) for (let x = -dx; x <= dx; x++) out.push((r + y) * COLS + c + x);
      return out;
    };
    const spawn = (frames: Frame[]) => {
      const slot = slots.find((s) => !s.live);
      if (!slot) return;
      const pool = frames === GLINT || Math.random() < 0.4 ? PETAL : AIR;
      const cell = pool[Math.floor(Math.random() * pool.length)];
      if (cell === undefined) return;
      const r = Math.floor(cell / COLS), c = cell % COLS;
      const cells = footprint(frames, r, c);
      if (cells.some((i) => taken.has(i))) return;
      for (const i of cells) taken.add(i);
      slot.live = { frames, age: -1, r, c };
      slot.text.setAttribute('class', INK[Math.floor(Math.random() * INK.length)]);
    };
    const tick = () => {
      let stars = 0, glints = 0;
      for (const slot of slots) {
        const live = slot.live;
        if (!live) continue;
        live.age++;
        if (live.age >= live.frames.length) {
          for (const i of footprint(live.frames, live.r, live.c)) taken.delete(i);
          slot.live = null; slot.erase.setAttribute('d', ''); slot.text.textContent = '';
          continue;
        }
        live.frames === STAR ? stars++ : glints++;
        let d = '', chars = '';
        const xs: number[] = [], ys: number[] = [];
        for (const [dx, dy, ch] of live.frames[live.age]) {
          const x = (live.c + dx) * CW, y = (live.r + dy) * CH;
          d += `M${x} ${y}h${CW}v${CH}h${-CW}z`;
          xs.push(x); ys.push(y + 0.8 * CH); chars += ch;
        }
        slot.erase.setAttribute('d', d);
        slot.text.setAttribute('x', xs.join(' '));
        slot.text.setAttribute('y', ys.join(' '));
        slot.text.textContent = chars;
      }
      if (stars < STARS && Math.random() < 0.7) spawn(STAR);
      for (let i = 0; i < 2; i++) if (glints < GLINTS) spawn(GLINT);
    };
    let timer = 0, onScreen = false;
    const pace = () => {
      const run = onScreen && !document.hidden;
      if (run && !timer) timer = window.setInterval(tick, 90);
      if (!run && timer) { clearInterval(timer); timer = 0; }
    };
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; pace(); });
    io.observe(svg);
    document.addEventListener('visibilitychange', pace);
    return () => { io.disconnect(); document.removeEventListener('visibilitychange', pace); clearInterval(timer); };
  }, [host]);
}

export default function Garland({ label }: { label: string }) {
  const sparkles = useRef<SVGSVGElement | null>(null);
  const [scheme, setScheme] = useState<number | undefined>();
  useSparkles(sparkles);

  // a different range on every visit, pinned with ?scheme=0..9 so screenshots stay comparable
  useLayoutEffect(() => {
    const pin = Number(new URLSearchParams(location.search).get('scheme'));
    setScheme(Number.isInteger(pin) && pin >= 0 && pin < SCHEMES ? pin : Math.floor(Math.random() * SCHEMES));
  }, []);

  const W = COLS * CW, H = ROWS * CH;
  return (
    <div className="range" role="img" aria-label={label} data-scheme={scheme}>
      <div className="range-in">
        <div className="garland-box" style={{ height: `round(up, calc(${ROWS * 0.975} * calc(100cqw / ${COLS * 0.6})), 1px)` }}>
          <div className="garland-stack">
            <svg aria-hidden="true" className="garland garland-tiles" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" shapeRendering="crispEdges" dangerouslySetInnerHTML={{ __html: TILES }} />
            <pre aria-hidden="true" className="garland garland-glyphs" style={{ width: `${COLS}ch`, fontSize: `calc(100cqw / ${COLS * 0.6})`, lineHeight: 0.975 }} dangerouslySetInnerHTML={{ __html: GLYPHS }} />
            <svg ref={sparkles} aria-hidden="true" className="garland-sparks" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" focusable="false" fontSize={CW / 0.6}>
              {Array.from({ length: STARS + GLINTS + 4 }, (_, i) => <g key={i}><path /><text /></g>)}
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}
