// Phase 9 check in a real browser: every insight card renders with a "How is this calculated?"
// disclosure that lists records and assumptions; the affordability checker gives a verdict.
// Usage: npm run dev, then: node scripts/e2e/insights.e2e.mjs <screenshot-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const page = await (await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' })).newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !m.text().includes('401') && errors.push(m.text()));

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText(/Safe to spend/).first().waitFor();
await page.goto(`${base}/money?tab=insights`);
await page.getByText('Can I afford it?').waitFor();
await page.getByLabel('Something you’re thinking of buying').fill('25');
const verdict = await page.getByText(/^(Comfortable|Tight|Not right now)$/).first().innerText();

const disclosures = page.locator('details');
const count = await disclosures.count();
let traced = 0;
for (let k = 0; k < count; k++) {
  const d = disclosures.nth(k);
  await d.locator('summary').click();
  const text = await d.innerText();
  if (/From your records/.test(text) && /Assumptions/.test(text)) traced++;
}
await page.screenshot({ path: `${out}/i-1-insights.png`, fullPage: true });
await browser.close();
const result = { verdict, insightCards: count, tracedCards: traced, errors };
console.log(JSON.stringify(result, null, 2));
process.exit(count >= 6 && traced === count && errors.length === 0 ? 0 : 1);
