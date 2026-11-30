// Visual tour for design review: screenshots every main screen in light and dark on an iPhone.
// Usage: npm run dev, then: node scripts/e2e/tour.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: scheme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  if (scheme === 'light') await page.screenshot({ path: `${out}/t-${scheme}-0-signin.png` });
  await page.getByLabel('Username').fill('me');
  await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForTimeout(1500);
  const screens = [
    ['1-today', '/'],
    ['2-money', '/money'],
    ['3-budgets', '/money?tab=budgets'],
    ['4-lists', '/lists'],
    ['5-pantry', '/pantry'],
    ['6-settings', '/settings'],
  ];
  for (const [name, path] of screens) {
    await page.goto(`${base}${path}`);
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${out}/t-${scheme}-${name}.png` });
  }
  await page.goto(base);
  await page.waitForTimeout(700);
  await page.getByRole('button', { name: /Capture/ }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: `${out}/t-${scheme}-7-capture.png` });
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify({ errors }, null, 2));
process.exit(errors.length ? 1 : 0);
