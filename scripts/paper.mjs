// npm run paper: paints the paper texture once and writes public/paper.webp.
// A 256 px tile shown at 256 CSS px: soft formation (the cloudy look of cotton paper held to light),
// fine tooth, and a scatter of long pale fibres. Dark and light flecks both, so it works on day and night paper.
// Tileable: every noise lattice divides the tile, and fibres are drawn wrapped.
import { chromium } from '@playwright/test';
import { writeFileSync } from 'node:fs';

const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const page = await browser.newPage();
const url = await page.evaluate(() => {
  const S = 256;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  // periodic value noise: lattice of p x p cells over the tile, smoothstep interpolation
  const layer = (p) => {
    const g = Array.from({ length: p * p }, () => rnd() * 2 - 1);
    const at = (x, y) => g[((y + p) % p) * p + ((x + p) % p)];
    return (x, y) => {
      const fx = (x / S) * p, fy = (y / S) * p, ix = Math.floor(fx), iy = Math.floor(fy);
      let tx = fx - ix, ty = fy - iy;
      tx = tx * tx * (3 - 2 * tx); ty = ty * ty * (3 - 2 * ty);
      const a = at(ix, iy) + (at(ix + 1, iy) - at(ix, iy)) * tx;
      const b = at(ix, iy + 1) + (at(ix + 1, iy + 1) - at(ix, iy + 1)) * tx;
      return a + (b - a) * ty;
    };
  };
  const form = [layer(2), layer(5), layer(10), layer(20)];
  const tooth = [layer(128), layer(256), layer(512)];
  const cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const c = cv.getContext('2d');
  const img = c.createImageData(S, S), d = img.data;
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const f = form[0](x, y) * .5 + form[1](x, y) * .28 + form[2](x, y) * .14 + form[3](x, y) * .08;
    const t = tooth[0](x, y) * .3 + tooth[1](x, y) * .4 + tooth[2](x, y) * .3;
    const v = f * .32 + t * .8;
    const i = (y * S + x) * 4;
    if (v < 0) { d[i] = 70; d[i + 1] = 62; d[i + 2] = 48; d[i + 3] = Math.min(255, Math.round(-v * 120 / 12) * 12); }
    else { d[i] = 255; d[i + 1] = 254; d[i + 2] = 250; d[i + 3] = Math.min(255, Math.round(v * 150 / 12) * 12); }
  }
  c.putImageData(img, 0, 0);
  // fibres: thin, slightly curved, mostly paler than the sheet; drawn at every wrap offset so the tile stays seamless
  c.lineCap = 'round';
  for (let n = 0; n < 60; n++) {
    const x = rnd() * S, y = rnd() * S, len = 10 + rnd() ** 2 * 46, ang = rnd() * Math.PI, bend = (rnd() - .5) * .9;
    const dark = rnd() < .22;
    c.strokeStyle = dark ? `rgba(70,62,48,${.06 + rnd() * .08})` : `rgba(255,255,250,${.1 + rnd() * .18})`;
    c.lineWidth = .5 + rnd() * .6;
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      c.beginPath();
      c.moveTo(x + ox, y + oy);
      const mx = x + ox + Math.cos(ang + bend) * len / 2, my = y + oy + Math.sin(ang + bend) * len / 2;
      c.quadraticCurveTo(mx, my, x + ox + Math.cos(ang) * len, y + oy + Math.sin(ang) * len);
      c.stroke();
    }
  }
  return cv.toDataURL('image/webp', .8);
});
await browser.close();
const buf = Buffer.from(url.split(',')[1], 'base64');
writeFileSync('public/paper.webp', buf);
console.log('public/paper.webp', (buf.length / 1024).toFixed(1) + ' KB');
