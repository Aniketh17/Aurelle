// Phase 10: automated accessibility audit (axe-core, WCAG 2.2 A/AA) of every main screen and the
// capture sheet, in light and dark. Usage: npm run dev, then: node scripts/e2e/a11y.e2e.mjs
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { chromium, devices } from 'playwright';

const require = createRequire(import.meta.url);
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const base = process.env.BASE_URL ?? 'http://localhost:5173';
const browser = await chromium.launch();
const report = [];

async function audit(page, label) {
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(async () =>
    // @ts-expect-error injected
    window.axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }),
  );
  for (const v of res.violations) {
    report.push({ screen: label, rule: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 4).map((n) => `${n.target.join(' ')} :: ${n.failureSummary?.split('\n')[1] ?? ''}`) });
  }
}

for (const scheme of ['light', 'dark']) {
  const ctx = await browser.newContext({ ...devices['iPhone 15'], colorScheme: scheme, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await page.goto(base);
  await page.getByLabel('Username').waitFor();
  await audit(page, `${scheme} sign-in`);
  await page.getByLabel('Username').fill('me');
  await page.getByLabel('Password', { exact: true }).fill('local-dev-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByText(/Safe to spend/).first().waitFor();
  for (const path of ['/', '/money', '/money?tab=budgets', '/money?tab=bills', '/money?tab=people', '/money?tab=insights', '/lists', '/pantry', '/pantry?tab=cook', '/money/documents', '/settings']) {
    await page.goto(`${base}${path}`);
    await page.waitForTimeout(800);
    await audit(page, `${scheme} ${path}`);
  }
  await page.goto(base);
  await page.getByRole('button', { name: /Capture/ }).click();
  await page.waitForTimeout(400);
  await audit(page, `${scheme} capture`);
  await page.getByRole('button', { name: /Expense/ }).click();
  await page.waitForTimeout(400);
  await audit(page, `${scheme} expense sheet`);
  await ctx.close();
}
await browser.close();
console.log(JSON.stringify(report, null, 1));
console.log(`violations: ${report.length}`);
process.exit(report.length ? 1 : 0);
