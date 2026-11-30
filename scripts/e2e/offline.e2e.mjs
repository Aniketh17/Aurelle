// Phase 10: offline-first check. Record an expense with the network off, see it applied locally and
// queued, reconnect, and confirm a second device receives it through sync.
// Precondition: local DB has completed onboarding. Usage: npm run dev, then: node scripts/e2e/offline.e2e.mjs <dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const merchant = `Offline Cafe ${Date.now() % 100000}`;
const browser = await chromium.launch();
const errors = [];

async function signIn(ctx) {
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(base);
  await page.getByLabel('Username').fill('me');
  await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText('Available balance').first().waitFor();
  return page;
}

// Device A goes offline and records an expense.
const a = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' });
const pa = await signIn(a);
await a.setOffline(true);
await pa.evaluate(() => window.dispatchEvent(new Event('offline')));
await pa.getByText(/Offline — everything still works/).waitFor();
const sheet = () => pa.locator('dialog[open]');
await pa.getByRole('button', { name: /Capture/ }).click();
await sheet().getByRole('button', { name: /^Expense/ }).click();
await sheet().getByLabel('Amount paid').fill('7.5');
await sheet().getByLabel('Where').fill(merchant);
await sheet().getByRole('radio', { name: 'Eating out' }).click();
await sheet().getByRole('button', { name: 'Record expense' }).click();
await pa.getByText(/Expense recorded/).waitFor();
await pa.getByText(/1 change will sync later/).waitFor();
await pa.getByRole('link', { name: 'Money' }).click();
await pa.getByText(merchant).first().waitFor();
const shownOffline = true;
await pa.screenshot({ path: `${out}/o-1-offline.png` });

// Back online: the queue drains.
await a.setOffline(false);
await pa.evaluate(() => window.dispatchEvent(new Event('online')));
await pa.getByText(/Offline — everything still works/).waitFor({ state: 'detached', timeout: 20_000 });
await pa.waitForTimeout(1500);

// Device B (fresh browser, its own sign-in) sees it.
const b = await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'dark' });
const pb = await signIn(b);
await pb.goto(`${base}/money`);
await pb.getByText(merchant).first().waitFor({ timeout: 20_000 });
await pb.screenshot({ path: `${out}/o-2-other-device.png` });

await browser.close();
console.log(JSON.stringify({ merchant, shownOffline, syncedToSecondDevice: true, errors }, null, 2));
process.exit(errors.length ? 1 : 0);
