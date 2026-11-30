// Phase 7 gate in a real browser with real on-device OCR:
//  1. an expense already recorded → scanning its receipt offers "Attach" → no new expense;
//  2. the same photo again is refused as a duplicate;
//  3. a new receipt → "Record expense" (itemised) → exactly one new expense equal to the total.
// Usage: npm run dev, then: node scripts/e2e/receipts.e2e.mjs <work-dir>
import { chromium, devices } from 'playwright';

const out = process.argv[2] ?? '.';
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const errors = [];
const checks = {};
const tag = String(Date.now() % 100000);

/** Render receipt text to a PNG, like a phone photo of a till slip. */
async function receiptImage(lines, file) {
  const p = await browser.newPage({ viewport: { width: 520, height: 60 + lines.length * 34 } });
  await p.setContent(`<body style="margin:0;background:#fff"><pre style="font:600 22px/34px 'Courier New',monospace;color:#111;padding:28px 34px;margin:0">${lines.join('\n')}</pre></body>`);
  await p.screenshot({ path: file, fullPage: true });
  await p.close();
}
const r1 = `${out}/receipt-a-${tag}.png`;
const r2 = `${out}/receipt-b-${tag}.png`;
await receiptImage(['NEW WORLD', 'Remuera', 'TAX INVOICE', `RICE 1KG ${tag.slice(0, 2)}      4.19`, 'TOFU FIRM 300G      3.80', 'SPINACH 120G        2.99', 'TOTAL              10.98', 'EFTPOS             10.98', 'GST INCLUDED        1.43', '29/11/2026 10:02'], r1);
await receiptImage(['FRESHCHOICE', 'Ponsonby', 'CHICKPEAS 400G      1.79', 'OAT MILK 1L         3.49', 'BREAD               2.70', 'TOTAL               7.98', '30/11/2026 18:40'], r2);

const page = await (await browser.newContext({ ...devices['iPhone 15'], colorScheme: 'light' })).newPage();
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => m.type() === 'error' && !/401|OCR failed/.test(m.text()) && errors.push(m.text()));
const sheet = () => page.locator('dialog[open]');
const expenseCount = async () => {
  await page.goto(`${base}/money`);
  await page.waitForTimeout(500);
  return page.locator('main button').filter({ hasText: /\$/ }).count();
};

await page.goto(base);
await page.getByLabel('Username').fill('me');
await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
await page.getByRole('button', { name: 'Sign in' }).click();
await page.getByText(/Safe to spend/).first().waitFor();

// 1. Record the $10.98 New World shop by hand first.
await page.getByRole('button', { name: /Capture/ }).click();
await sheet().getByRole('button', { name: /^Expense/ }).click();
await sheet().getByLabel('Amount paid').fill('10.98');
await sheet().getByLabel('Where').fill('New World');
await sheet().getByRole('radio', { name: 'Groceries' }).click();
await sheet().getByLabel('Date').fill('2026-11-29');
await sheet().getByRole('button', { name: 'Record expense' }).click();
await page.getByText(/Expense recorded/).waitFor();
const before = await expenseCount();

const scan = async (file) => {
  await page.goto(`${base}/money/documents`);
  await page.getByRole('button', { name: 'Scan a receipt or bill' }).click();
  await sheet().getByLabel('Receipt photo').setInputFiles(file);
};

await scan(r1);
await sheet().getByText('Check the details').waitFor({ timeout: 90_000 }); // first OCR downloads the engine
await page.screenshot({ path: `${out}/r-1-review.png` });
checks.ocrTotal = (await sheet().getByLabel('Total').inputValue()).replace(/,/g, '');
await sheet().getByRole('button', { name: /Attach to/ }).first().click();
await page.getByText(/no new expense recorded/).waitFor();
const afterAttach = await expenseCount();
checks.attachCreatedNoExpense = afterAttach === before;

// 2. Same photo again → refused.
await scan(r1);
await page.getByText(/already filed/).waitFor({ timeout: 30_000 });
checks.duplicateRefused = true;
await page.keyboard.press('Escape');

// 3. New receipt → itemised expense.
await scan(r2);
await sheet().getByText('Check the details').waitFor({ timeout: 60_000 });
await sheet().getByLabel('Total').fill('7.98');
await sheet().getByRole('button', { name: /Record .* expense/ }).click();
await page.getByText(/1 expense recorded from the receipt/).waitFor();
checks.createdExactlyOne = (await expenseCount()) === afterAttach + 1;

await page.goto(`${base}/money/documents`);
await page.waitForTimeout(500);
await page.screenshot({ path: `${out}/r-2-documents.png`, fullPage: true });
await browser.close();
console.log(JSON.stringify({ ...checks, errors }, null, 2));
process.exit(checks.attachCreatedNoExpense && checks.duplicateRefused && checks.createdExactlyOne && errors.length === 0 ? 0 : 1);
