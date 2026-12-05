// The intro: "hey" written in one unbroken blue pencil line on the paper, then the sheet lifts to show the page.
// Drawn on a 2D canvas as graphite: a light core stroke plus specks stamped along the line, so it has tooth.
// Timing is by arc length with an ease, like a hand that starts slow, runs, then settles.

const D =
  'M14 132 C34 122 56 84 66 52 C73 30 66 14 57 22 C46 32 44 84 42 134 ' +
  'C48 108 60 92 72 92 C84 92 84 112 85 124 C86 132 94 133 102 126 ' +
  'C110 119 128 108 129 97 C130 86 116 84 109 95 C101 108 106 128 123 128 C136 128 146 118 152 106 ' +
  'C150 118 150 128 160 130 C170 132 178 120 182 104 ' +
  'C182 130 182 156 172 168 C162 180 146 172 154 160 C164 146 196 134 226 112';
export const HEY_VIEW = { w: 240, h: 190 };

const DRAW = 1.9, HOLD = 0.45;
const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export function playHey(cv: HTMLCanvasElement, onDone: () => void) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg'), path = document.createElementNS(ns, 'path');
  path.setAttribute('d', D);
  svg.setAttribute('style', 'position:absolute;width:0;height:0');
  svg.appendChild(path); document.body.appendChild(svg);
  const len = path.getTotalLength(), step = 0.35;
  const pts: [number, number][] = [];
  for (let s = 0; s <= len; s += step) { const p = path.getPointAtLength(s); pts.push([p.x, p.y]); }
  svg.remove();

  const dpr = Math.min(devicePixelRatio || 1, 3);
  const r = cv.getBoundingClientRect();
  cv.width = Math.round(r.width * dpr); cv.height = Math.round(r.height * dpr);
  const k = cv.width / HEY_VIEW.w;
  const c = cv.getContext('2d')!;
  c.lineCap = 'round'; c.lineJoin = 'round';
  const ink = getComputedStyle(document.body).getPropertyValue('--pencil').trim() || '#2d5ba3';
  c.strokeStyle = ink; c.fillStyle = ink;

  let seed = 3;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // pressure: a slow swell along the line, so the stroke breathes like a real pencil
  const press = (i: number) => 0.8 + 0.2 * Math.sin(i * 0.011) + 0.08 * Math.sin(i * 0.047);

  let drawn = 0, t0 = 0, raf = 0, finished = false;
  const upto = (n: number) => {
    for (let i = Math.max(1, drawn); i < n; i++) {
      const [x0, y0] = pts[i - 1], [x1, y1] = pts[i], p = press(i);
      // core: a soft continuous line
      c.globalAlpha = 0.62 * p; c.lineWidth = 1.5 * k * p;
      c.beginPath(); c.moveTo(x0 * k, y0 * k); c.lineTo(x1 * k, y1 * k); c.stroke();
      // graphite: specks across the stroke width, denser at the centre
      for (let j = 0; j < 4; j++) {
        const o = (rnd() + rnd() - 1) * 1.3 * k * p, a = rnd() * Math.PI * 2;
        c.globalAlpha = (0.18 + rnd() * 0.4) * p;
        const s = (0.22 + rnd() * 0.3) * k;
        c.fillRect(x1 * k + Math.cos(a) * o - s / 2, y1 * k + Math.sin(a) * o - s / 2, s, s);
      }
    }
    drawn = Math.max(drawn, n);
  };
  const end = () => { if (finished) return; finished = true; cancelAnimationFrame(raf); onDone(); };
  const frame = (now: number) => {
    if (!t0) t0 = now;
    const t = (now - t0) / 1000;
    upto(Math.round(ease(Math.min(1, t / DRAW)) * pts.length));
    if (t >= DRAW + HOLD) return end();
    raf = requestAnimationFrame(frame);
  };
  raf = requestAnimationFrame(frame);
  // any key or tap skips: finish the word at once and lift the sheet
  return () => { upto(pts.length); end(); };
}
