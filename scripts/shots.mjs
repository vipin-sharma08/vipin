// npm run shots: expects a server on BASE (default http://localhost:3000).
// 1440x900 @1x, 1280x800 @2x, 390x844 @3x, day and night, for the pencil sky (default), ?sky=ascii and ?sky=dots,
// plus a full page, the Work page, the Himalaya footer in day/night/monsoon, and /city. Logs console errors and warnings.
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const BASE = process.env.BASE || 'http://localhost:3000';
const out = 'shots';
mkdirSync(out, { recursive: true });
const sizes = [[1440, 900, 1], [1280, 800, 2], [390, 844, 3]];
const browser = await chromium.launch(process.env.CHROME ? { executablePath: process.env.CHROME } : {});
const errors = [];
const open = async (w, h, dpr, url, intro = false) => {
  const page = await browser.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: dpr });
  // the pencil "hey" plays once per visit; skip it except for its own shot
  if (!intro) await page.addInitScript(() => sessionStorage.setItem('hey', '1'));
  page.on('console', (m) => { if (['error', 'warning'].includes(m.type())) errors.push(`${w}x${h} ${url} ${m.type()}: ${m.text()}`); });
  page.on('pageerror', (e) => errors.push(`${w}x${h} ${url} pageerror: ${e.message}`));
  await page.goto(BASE + url);
  await page.waitForTimeout(intro ? 2300 : 2800);
  return page;
};
for (const [w, h, dpr] of sizes) {
  for (const sky of ['pencil', 'ascii', 'dots']) {
    for (const theme of ['day', 'night']) {
      const tag = `${w}x${h}@${dpr}x-${sky}-${theme}`;
      const page = await open(w, h, dpr, `/?theme=${theme}${sky === 'pencil' ? '' : '&sky=' + sky}`);
      await page.screenshot({ path: `${out}/${tag}.png` });
      if (dpr === 1 || w === 390) await page.screenshot({ path: `${out}/${tag}-full.png`, fullPage: true });
      if (sky === 'pencil') {
        await page.goto(`${BASE}/?theme=${theme}#work`);
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${out}/${tag}-work.png` });
      }
      await page.close();
    }
  }
  for (const theme of ['day', 'night', 'monsoon']) {
    const page = await open(w, h, dpr, `/?theme=${theme}`);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await page.waitForTimeout(2500);
    await page.screenshot({ path: `${out}/${w}x${h}@${dpr}x-footer-${theme}.png` });
    await page.close();
  }
  const hey = await open(w, h, dpr, '/?theme=day', true);
  await hey.screenshot({ path: `${out}/${w}x${h}@${dpr}x-hey.png` });
  await hey.close();
  const city = await open(w, h, dpr, '/city');
  await city.screenshot({ path: `${out}/${w}x${h}@${dpr}x-city.png` });
  await city.close();
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'no console errors or warnings');
