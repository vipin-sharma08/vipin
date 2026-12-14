// npm run shots:foot: the footer variants side by side. ?foot=a|b|c in day, night and monsoon,
// at 1440x900 @1x and 390x844 @3x, stitched into one comparison PNG per theme (and per size).
// The stitch is done in the same browser from an HTML page of <img> tags, so no new dependency.
import { chromium } from '@playwright/test';
import { mkdirSync, readFileSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3000';
const out = 'shots/foot';
mkdirSync(out, { recursive: true });
const sizes = [[1440, 900, 1], [390, 844, 3]];
const variants = ['a', 'b', 'c', 'd', 'sky'];
const themes = ['day', 'night', 'monsoon'];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const errors = [];

for (const [w, h, dpr] of sizes) {
  for (const theme of themes) {
    const shots = [];
    for (const v of variants) {
      const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
      page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${w}x${h} foot=${v} ${theme} ${m.type()}: ${m.text()}`); });
      page.on('pageerror', (e) => errors.push(`${w}x${h} foot=${v} ${theme} pageerror: ${e.message}`));
      await page.goto(`${BASE}/?theme=${theme}&foot=${v}`);
      await page.waitForTimeout(1200);
      await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
      await page.waitForTimeout(2200);
      const file = `${out}/${w}x${h}@${dpr}x-${theme}-${v}.png`;
      // the footer plus a little of the text above it, so "quieter than the text" is judgeable
      const band = await page.evaluate(() => {
        const r = document.querySelector('.range').getBoundingClientRect();
        const top = Math.max(0, r.top - 110), bot = Math.min(innerHeight, document.querySelector('footer').getBoundingClientRect().bottom + 24);
        return { x: 0, y: top, width: innerWidth, height: Math.max(80, bot - top) };
      });
      await page.screenshot({ path: file, clip: band });
      shots.push({ v, src: 'data:image/png;base64,' + readFileSync(file).toString('base64') });
      await page.close();
    }
    // stitch: the three variants stacked, each labelled
    const stitch = await browser.newPage({ viewport: { width: Math.min(1480, w + 40), height: 400 }, deviceScaleFactor: 1 });
    await stitch.setContent(`<body style="margin:0;background:#2a2d33;font:600 13px ui-monospace,monospace;color:#fff">
      ${shots.map((s) => `<div style="padding:8px 10px 0">?foot=${s.v} &middot; ${theme} &middot; ${w}x${h}@${dpr}x</div>
      <img src="${s.src}" style="display:block;width:${w}px;max-width:100%;margin:6px 0 10px">`).join('')}
    </body>`);
    await stitch.waitForTimeout(600);
    await stitch.screenshot({ path: `${out}/compare-${theme}-${w}x${h}@${dpr}x.png`, fullPage: true });
    await stitch.close();
  }
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors or warnings');
