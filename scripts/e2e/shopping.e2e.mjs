// Phase 5 gate in a real browser: list → tick → checkout (double-tapped on purpose) →
// exactly ONE expense recorded, list completed, shop in history.
// Usage: npm run dev, then: node scripts/e2e/shopping.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
const sheet = () => page.locator('dialog[open]');

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText(/Safe to spend/).first().waitFor();

// Count checkout expenses before (Activity search by store name).
const countShops = async () => {
  await page.goto(`${base}/money`);
  await page.getByLabel('Search activity').fill('Pak');
  await page.waitForTimeout(400);
  return page.locator('button', { hasText: 'Pak’nSave' }).count();
};
const before = await countShops();

await page.goto(`${base}/lists`);
await page.getByRole('button', { name: /New list|Start a list/ }).first().click();
await sheet().getByLabel('Store (optional)').selectOption({ label: 'Pak’nSave' });
await sheet().getByRole('button', { name: 'Create list' }).click();
await page.getByLabel('Add an item').waitFor();
for (const item of ['Bananas', 'Bread', 'Dish soap']) {
  await page.getByLabel('Add an item').fill(item);
  await page.getByLabel('Add an item').press('Enter');
  await page.getByRole('checkbox', { name: `${item} in cart` }).waitFor();
}
await page.getByRole('checkbox', { name: 'Bananas in cart' }).click();
await page.getByRole('checkbox', { name: 'Bread in cart' }).click();
await page.getByRole('checkbox', { name: 'Dish soap in cart' }).click();
await page.waitForTimeout(400);
await page.screenshot({ path: `${out}/s-1-list.png`, fullPage: true });

await page.getByRole('button', { name: /Checkout · 3 items/ }).click();
await sheet().getByLabel('Bananas price').fill('3.49');
await sheet().getByLabel('Bread price').fill('2.50');
await sheet().getByLabel('Dish soap price').fill('3.99');
await sheet().getByLabel('Receipt total (what you paid)').fill('10.18'); // + $0.20 bag fee
await page.screenshot({ path: `${out}/s-2-checkout.png` });
const confirm = sheet().getByRole('button', { name: /Confirm/ });
await confirm.dblclick(); // a hurried double tap must not record two shops
await page.getByText(/1 expense recorded · \$10.18/).waitFor();
await page.waitForTimeout(1200);

const after = await countShops();
await page.screenshot({ path: `${out}/s-3-activity.png` });
await page.goto(`${base}/lists`);
await page.getByText('Past shops').waitFor();
await page.screenshot({ path: `${out}/s-4-history.png`, fullPage: true });

await browser.close();
const result = { checkoutExpensesAdded: after - before, errors };
console.log(JSON.stringify(result, null, 2));
process.exit(after - before === 1 && errors.length === 0 ? 0 : 1);
