import { createRequire } from 'node:module';
const require = createRequire('/usr/lib/node_modules/');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = await import('playwright')); }
const browser = await chromium.launch();
const root = new URL('../mockups/', import.meta.url);
const errors = [];
for (const k of ['a', 'b', 'c']) {
  const page = await browser.newPage({ viewport: { width: 1250, height: 1000 }, deviceScaleFactor: 1.5 });
  page.on('console', (m) => m.type() === 'error' && errors.push(k + ': ' + m.text()));
  page.on('pageerror', (e) => errors.push(k + ': ' + e.message));
  await page.goto(new URL(`style-${k}.html`, root).href);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(400);
  const phones = await page.$$('.phone');
  for (let i = 0; i < phones.length; i++) await phones[i].screenshot({ path: new URL(`shots/${k}-${i + 1}.png`, root).pathname.replace(/%20/g, ' '), animations: 'disabled' });
  await page.close();
}
await browser.close();
console.log('errors:', errors.length ? errors : 'none');
