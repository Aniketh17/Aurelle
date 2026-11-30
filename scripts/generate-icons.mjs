// Rasterises the Fintree sprout mark into the PNG icons iOS and the web manifest need.
// Run after changing apps/web/public/favicon.svg or apps/web/icon-src/maskable.svg:
//   node scripts/generate-icons.mjs
import { readFileSync, mkdirSync } from 'node:fs';
import { chromium } from 'playwright';

const web = 'apps/web';
const rounded = readFileSync(`${web}/public/favicon.svg`, 'utf8');
const maskable = readFileSync(`${web}/icon-src/maskable.svg`, 'utf8');
// iOS applies its own rounded mask, so the apple-touch-icon uses the full-bleed artwork.
const targets = [
  { svg: maskable, size: 180, out: `${web}/public/apple-touch-icon.png` },
  { svg: rounded, size: 192, out: `${web}/public/icons/icon-192.png` },
  { svg: rounded, size: 512, out: `${web}/public/icons/icon-512.png` },
  { svg: maskable, size: 512, out: `${web}/public/icons/icon-maskable-512.png` },
];

mkdirSync(`${web}/public/icons`, { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of targets) {
  await page.setViewportSize({ width: t.size, height: t.size });
  await page.setContent(
    `<html><body style="margin:0;background:transparent">${t.svg.replace('<svg ', `<svg width="${t.size}" height="${t.size}" `)}</body></html>`,
  );
  await page.locator('svg').screenshot({ path: t.out, omitBackground: true });
  console.log('wrote', t.out);
}
await browser.close();
