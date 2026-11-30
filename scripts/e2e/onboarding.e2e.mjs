// End-to-end check of the Phase 2 gate: complete onboarding in a real browser, reload,
// and confirm the configuration survives (locally and on the server).
// Usage: start `npm run dev`, then: node scripts/e2e/onboarding.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const user = process.env.E2E_USER ?? 'me';
const pass = process.env.E2E_PASS ?? 'local-dev-password';

const browser = await chromium.launch();
const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));

let shot = 0;
const snap = async (name) => page.screenshot({ path: `${out}/ob-${String(++shot).padStart(2, '0')}-${name}.png` });
const cont = () => page.getByRole('button', { name: 'Continue' }).click();

await page.goto(base);
await page.getByLabel('Username').fill(user);
await page.getByLabel('Password', { exact: true }).fill(pass);
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByRole('link', { name: /Begin setup|Continue setup/ }).click();

// 1 You
await page.getByLabel('Your first name (optional)').fill('Ari');
await snap('you');
await cont();

// 2 Balance — first try to continue empty: validation must stop us.
await cont();
await page.getByText('Enter the balance').waitFor();
await snap('balance-error');
await page.getByLabel(/balance$/).first().fill('1284.60');
await page.getByRole('button', { name: 'Add cash or savings' }).click();
await page.getByLabel('Balance', { exact: true }).fill('40');
await snap('balance');
await cont();

// 3 Income
await page.getByRole('radio', { name: /Regular pay/ }).click();
await page.getByLabel('Amount you receive (after tax)').fill('1150');
await page.getByLabel('Next payday').fill('2026-12-10');
await snap('income');
await cont();

// 4 Bills
await page.getByRole('button', { name: 'Rent' }).click();
await page.getByRole('button', { name: 'Electricity' }).click();
const amounts = page.getByLabel(/^Amount$|Usual amount/);
await amounts.nth(0).fill('290');
await amounts.nth(1).fill('140');
const due = page.getByLabel('Next due');
await due.nth(0).fill('2026-12-04');
await due.nth(1).fill('2026-12-12');
await snap('bills');
await cont();

// 5 Budgets
await page.getByLabel('Groceries per fortnight').fill('220');
await page.getByLabel('Eating out per fortnight').fill('80');
await snap('budgets');
await cont();

// 6 Buffer
await page.getByLabel('Emergency buffer').fill('300');
await snap('buffer');
await cont();

// 7 Pantry → skip, 8 Shopping
await page.getByRole('button', { name: 'Skip for now' }).click();
await page.getByRole('button', { name: 'Pak’nSave' }).click();
await snap('shopping');
await cont();

// 9 Review
await page.getByText('Here’s your starting point.').waitFor();
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/ob-${String(++shot).padStart(2, '0')}-review.png`, fullPage: true });
await page.getByRole('button', { name: 'Create my ledger' }).click();
await page.getByText(/Your ledger is ready/).waitFor();
await snap('complete');
await page.getByText('Available balance').waitFor({ timeout: 10_000 });
await page.waitForTimeout(1500); // let sync push
await page.screenshot({ path: `${out}/ob-${String(++shot).padStart(2, '0')}-today.png`, fullPage: true });

// Gate: reload — configuration retained.
await page.reload();
await page.getByText('Available balance').waitFor();
const hero = await page.locator('article').first().innerText();
const ok1 = hero.includes('1,324') && hero.includes('.60');
const upcoming = await page.getByText('Rent').count();

// Gate: server has it too (fresh browser context = another device).
const ctx2 = await browser.newContext({ ...devices['iPhone 15'] });
const p2 = await ctx2.newPage();
await p2.goto(base);
await p2.getByLabel('Username').fill(user);
await p2.getByLabel('Password', { exact: true }).fill(pass);
await p2.getByRole('button', { name: 'Sign in' }).click();
await p2.getByText('Available balance').waitFor({ timeout: 15_000 });
const hero2 = await p2.locator('article').first().innerText();
await p2.screenshot({ path: `${out}/ob-${String(++shot).padStart(2, '0')}-second-device.png` });

await browser.close();
const result = {
  retainedAfterReload: ok1,
  rentShownInComingUp: upcoming > 0,
  secondDeviceSeesBaseline: hero2.includes('1,324'),
  errors,
};
console.log(JSON.stringify(result, null, 2));
process.exit(result.retainedAfterReload && result.secondDeviceSeesBaseline && errors.length === 0 ? 0 : 1);
