// Phase 6 gate in a real browser: checkout stocks the pantry; using some and using it all
// update quantities; a manual add works with units (2 L − 500 ml = 1.5 L).
// Usage: npm run dev, then: node scripts/e2e/pantry.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
const sheet = () => page.locator('dialog[open]');
const checks = {};
const milk = `Oat milk ${Date.now() % 100000}`;
const lentils = `Lentils ${Date.now() % 100000}`;

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText(/Safe to spend/).first().waitFor();

// Buy "Lentils" through a list checkout with "Put in pantry" on.
await page.goto(`${base}/lists`);
await page.getByRole('button', { name: /New list|Start a list/ }).first().click();
await sheet().getByLabel('Name').fill('Pantry test');
await sheet().getByRole('button', { name: 'Create list' }).click();
await page.getByLabel('Add an item').fill(lentils);
await page.getByLabel('Add an item').press('Enter');
await page.getByRole('checkbox', { name: `${lentils} in cart` }).click();
await page.getByRole('button', { name: /Checkout · 1 item/ }).click();
await sheet().getByLabel(`${lentils} price`).fill('2.80');
await sheet().getByRole('button', { name: /Confirm/ }).click();
await page.getByText(/1 expense recorded/).waitFor();

await page.goto(`${base}/pantry`);
await page.getByRole('button', { name: new RegExp(lentils) }).waitFor();
checks.purchaseStocked = await page.getByRole('button', { name: new RegExp(lentils) }).innerText().then((t) => t.includes('×1'));

// Manual add: Milk 2 L in the fridge, then use 500 ml.
await page.getByRole('button', { name: 'Add', exact: true }).click();
await sheet().getByLabel('What', { exact: true }).fill(milk);
await sheet().getByLabel('How much').fill('2');
await sheet().getByLabel('Unit').selectOption('l');
await sheet().getByLabel('Kept in').selectOption({ label: 'Fridge' });
await sheet().getByRole('button', { name: 'Add to pantry' }).click();
await page.waitForFunction(() => !document.querySelector('dialog[open]'), null, { timeout: 8000 }).catch(async () => {
  console.log('Add sheet still open:', (await sheet().innerText()).slice(0, 300));
});
await page.getByRole('button', { name: new RegExp(milk) }).click();
await sheet().getByLabel('Amount').fill('500');
await sheet().getByLabel('Unit').selectOption('ml');
await sheet().getByRole('button', { name: 'Use', exact: true }).click();
await page.getByText(new RegExp(`Used 500 ml of ${milk}`)).waitFor();
await page.keyboard.press('Escape');
await page.waitForTimeout(400);
checks.consumedWithUnits = await page.getByRole('button', { name: new RegExp(milk) }).innerText().then((t) => t.includes('1.5 L'));
await page.screenshot({ path: `${out}/p-1-pantry.png`, fullPage: true });

// Use all lentils → gone from the list.
await page.getByRole('button', { name: new RegExp(lentils) }).click();
await sheet().getByRole('button', { name: 'Used it all' }).click();
await page.getByText(new RegExp(`${lentils} used up`)).waitFor();
await page.waitForTimeout(400);
checks.usedUpRemoved = (await page.getByRole('button', { name: new RegExp(lentils) }).count()) === 0;

await browser.close();
console.log(JSON.stringify({ ...checks, errors }, null, 2));
process.exit(Object.values(checks).every(Boolean) && errors.length === 0 ? 0 : 1);
