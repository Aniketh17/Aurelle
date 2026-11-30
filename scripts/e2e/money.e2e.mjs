// End-to-end check of Phase 3 in a real browser against the local stack.
// Precondition: local DB has completed onboarding (run onboarding.e2e.mjs first on a fresh DB).
// Usage: npm run dev, then: node scripts/e2e/money.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));
let n = 0;
const snap = (name, full = false) => page.screenshot({ path: `${out}/m-${String(++n).padStart(2, '0')}-${name}.png`, fullPage: full });
const sheet = () => page.locator('dialog[open]');

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText('Available balance').waitFor();
const before = await page.locator('article').first().innerText();

// 1. Split dinner: $60, Alex & Jo $20 each.
await page.getByRole('button', { name: /Capture/ }).click();
await sheet().getByRole('button', { name: /^Expense/ }).click();
await sheet().getByLabel('Amount paid').fill('60');
await sheet().getByLabel('Where').fill('Gochu');
await sheet().getByRole('radio', { name: 'Eating out' }).click();
await sheet().getByRole('switch', { name: 'Split with friends' }).click();
await sheet().getByRole('button', { name: 'Someone new' }).first().click();
await sheet().getByLabel('New person’s name').fill('Alex');
await sheet().getByLabel('Their share').fill('20');
await sheet().getByRole('button', { name: 'Add person' }).click();
await sheet().getByRole('button', { name: 'Someone new' }).nth(1).click();
await sheet().getByLabel('New person’s name').nth(1).fill('Jo');
await sheet().getByLabel('Their share').nth(1).fill('20');
await snap('split', true);
await sheet().getByRole('button', { name: 'Record expense' }).click();
await page.getByText(/Expense recorded/).waitFor();

// 2. Activity shows the split with "your share".
await page.getByRole('link', { name: 'Money' }).click();
await page.getByText('your share $20.00').waitFor();
await snap('activity');

// 3. Pay rent from Bills.
await page.getByRole('radio', { name: 'Bills' }).click();
const rentRow = page.locator('div.border-b', { hasText: 'Rent' }).first();
await rentRow.getByRole('button', { name: 'Mark paid' }).click();
await sheet().getByRole('button', { name: 'Record payment' }).click();
await page.getByText(/Rent paid/).waitFor();
await snap('bills');

// 4. Alex pays back $20.
await page.getByRole('radio', { name: 'People' }).click();
await page.getByRole('button', { name: /Alex/ }).click();
await sheet().getByRole('button', { name: 'Settle up' }).click();
await sheet().getByRole('button', { name: 'Record repayment' }).click();
await page.getByText(/Alex paid you/).waitFor();
await snap('people');

// 5. Balance check: bank app says $900.00.
await page.getByRole('button', { name: /Capture/ }).click();
await sheet().getByRole('button', { name: /^Balance check/ }).click();
await sheet().getByLabel('Your bank app says').fill('900');
await snap('balance-check');
await sheet().getByRole('button', { name: 'Record difference as adjustment' }).click();
await page.getByText(/Balance corrected/).waitFor();

// 6. Today: 900.00 bank + 40.00 cash.
await page.getByRole('link', { name: 'Today' }).click();
await page.waitForTimeout(1200);
await snap('today', true);
const hero = await page.locator('article').first().innerText();

// 7. Reload: everything still there (local + synced).
await page.reload();
await page.getByText('Available balance').waitFor();
const heroAfterReload = await page.locator('article').first().innerText();

await browser.close();
const result = {
  before: before.split('\n').slice(1, 3).join(''),
  todayShows940: hero.includes('940') && hero.includes('.00'),
  persistsAfterReload: heroAfterReload.includes('940'),
  errors,
};
console.log(JSON.stringify(result, null, 2));
process.exit(result.todayShows940 && result.persistsAfterReload && errors.length === 0 ? 0 : 1);
