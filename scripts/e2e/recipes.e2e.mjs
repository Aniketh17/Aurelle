// Phase 8 gate in a real browser: suggestions reflect the pantry; cooking deducts exactly what
// the recipe uses; missing ingredients go to the shopping list.
// Usage: npm run dev, then: node scripts/e2e/recipes.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const tag = String(Date.now() % 100000);
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' })).newPage();
const errors = [];
const checks = {};
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
const sheet = () => page.locator('dialog[open]');

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText(/Safe to spend/).first().waitFor();

const add = async (name, qty, unit) => {
  await page.getByRole('button', { name: 'Add', exact: true }).click();
  await sheet().getByLabel('What', { exact: true }).fill(name);
  await sheet().getByLabel('How much').fill(String(qty));
  await sheet().getByLabel('Unit').selectOption(unit);
  await sheet().getByRole('button', { name: 'Add to pantry' }).click();
  await page.waitForFunction(() => !document.querySelector('dialog[open]'));
};
await page.goto(`${base}/pantry`);
await add(`Eggs ${tag}`, 12, 'each');
await add(`Jasmine rice ${tag}`, 1, 'kg');
await add(`Frozen peas ${tag}`, 500, 'g');
await add(`Spring onions ${tag}`, 6, 'each');
await add(`Garlic ${tag}`, 3, 'each');

// Totals across every egg / rice product at home (earlier runs may have left some).
const totals = async () => {
  const rows = await page.locator('main button').filter({ hasText: /^(Eggs|Jasmine rice)/ }).allInnerTexts();
  let eggs = 0;
  let riceG = 0;
  for (const t of rows) {
    if (t.startsWith('Eggs')) eggs += Number(t.match(/×(\d+)/)?.[1] ?? 0);
    else {
      const m = t.match(/([\d.]+) (kg|g)/);
      if (m) riceG += Number(m[1]) * (m[2] === 'kg' ? 1000 : 1);
    }
  }
  return { eggs, riceG: Math.round(riceG) };
};
await page.waitForTimeout(500);
const before = await totals();

await page.getByRole('radio', { name: 'Cook' }).click();
const friedRice = page.getByRole('button', { name: /Egg fried rice with peas/ });
await friedRice.waitFor();
checks.makeableShown = (await friedRice.innerText()).includes('You have everything');
await page.screenshot({ path: `${out}/c-1-suggestions.png`, fullPage: true });

await friedRice.click();
await sheet().getByRole('button', { name: 'I cooked this' }).click();
await page.screenshot({ path: `${out}/c-2-deductions.png` });
await sheet().getByRole('button', { name: 'Update pantry' }).click();
await page.getByText(/Pantry updated/).waitFor();

await page.getByRole('radio', { name: 'What you have' }).click();
await page.getByRole('button', { name: new RegExp(`Eggs ${tag}`) }).waitFor();
await page.waitForTimeout(500);
const after = await totals();
checks.eggsUsed = before.eggs - after.eggs;
checks.riceUsedG = before.riceG - after.riceG;

// Omelette: feta isn't at home → listed as missing → added to the list.
await page.getByRole('radio', { name: 'Cook' }).click();
await page.getByRole('button', { name: /Spinach & feta omelette/ }).click();
const missingText = await sheet().innerText();
checks.fetaMissing = /Feta[\s\S]*Missing/.test(missingText);
await sheet().getByRole('button', { name: /missing to shopping list/ }).click();
await page.getByText(/added to your list/).waitFor();
await page.keyboard.press('Escape');
await page.goto(`${base}/lists`);
await page.locator('main a[href^="/lists/"]').first().waitFor();
const hrefs = await page.locator('main a[href^="/lists/"]').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
checks.fetaOnList = false;
for (const h of hrefs) {
  await page.goto(`${base}${h}`);
  await page.getByLabel('Add an item').waitFor();
  if ((await page.getByRole('checkbox', { name: /^Feta in cart$/ }).count()) > 0) {
    checks.fetaOnList = true;
    break;
  }
}

await browser.close();
console.log(JSON.stringify({ ...checks, errors }, null, 2));
process.exit(checks.makeableShown && checks.eggsUsed === 3 && checks.riceUsedG === 300 && checks.fetaMissing && checks.fetaOnList && errors.length === 0 ? 0 : 1);
