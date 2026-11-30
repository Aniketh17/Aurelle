// Phase 4 visual + consistency check: Today's safe-to-spend equals the sum of its breakdown,
// Budgets tab renders, a budget can be set, Settings managers render.
// Usage: npm run dev, then: node scripts/e2e/dashboard.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];
const money = (s) => Number(s.replace(/[^0-9.\-−]/g, '').replace('−', '-'));

const run = async (scheme) => {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: scheme });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
  await page.goto(base);
  await page.getByLabel('Username').fill('me');
  await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText(/Safe to spend/).first().waitFor();
  await page.waitForTimeout(900);
  await page.screenshot({ path: `${out}/d-${scheme}-today.png`, fullPage: true });
  await page.screenshot({ path: `${out}/d-${scheme}-today-top.png` });
  return { ctx, page };
};

const { ctx, page } = await run('light');
// Breakdown sheet: lines sum to the total shown.
await page.getByRole('button', { name: /Safe to spend — show how/ }).click();
const dialog = page.locator('dialog[open]');
await dialog.getByText('Available balance').waitFor();
await page.screenshot({ path: `${out}/d-sts-sheet.png` });
const amounts = await dialog.locator('[aria-label^="$"], [aria-label^="-$"], [aria-label^="+$"], [aria-label^="−"]').allInnerTexts();
const values = amounts.map(money);
const total = values.at(-1);
const parts = values.slice(0, -1).reduce((s, v) => s + v, 0);
await page.keyboard.press('Escape');

// Budgets: set a Shopping budget.
await page.goto(`${base}/money?tab=budgets`);
await page.getByText('Not budgeted').waitFor();
await page.getByRole('button', { name: /Shopping/ }).first().click();
await page.locator('dialog[open]').getByLabel(/Budget per/).fill('60');
await page.locator('dialog[open]').getByRole('button', { name: 'Save budget' }).click();
await page.getByText(/Shopping: \$60.00/).waitFor();
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/d-budgets.png`, fullPage: true });

await page.goto(`${base}/settings`);
await page.getByText('Categories').first().waitFor();
await page.screenshot({ path: `${out}/d-settings.png`, fullPage: true });
await ctx.close();

const dark = await run('dark');
await dark.ctx.close();
await browser.close();

const result = { stsTotal: total, sumOfParts: Math.round(parts * 100) / 100, breakdownAddsUp: Math.abs(total - parts) < 0.005, errors };
console.log(JSON.stringify(result, null, 2));
process.exit(result.breakdownAddsUp && errors.length === 0 ? 0 : 1);
