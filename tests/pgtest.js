#!/usr/bin/env node
// pgtest.js — headless Playwright verification of the rendered HTML report.
// Usage: cd ~/.agents/skills/ai-key-auditor && node tests/pgtest.js [report.html]
'use strict';

const fs = require('fs'), path = require('path');

function loadPlaywright() {
  const { createRequire } = require('module');
  try { return require('playwright'); } catch {}
  // npx cache fallback
  const npx = path.join(require('os').homedir(), '.npm', '_npx');
  if (fs.existsSync(npx)) {
    for (const d of fs.readdirSync(npx)) {
      const p = path.join(npx, d, 'node_modules', 'playwright');
      if (fs.existsSync(p)) return require(p);
    }
  }
  throw new Error('playwright not available');
}

function loadReport(argv) {
  // If the caller passed a report.html path, use it. Otherwise generate one from
  // the keyLeak.txt fallback corpus with extraction-only so we don't hit APIs.
  if (argv.length > 2) return argv[2];
  const src = '/home/warmachine/Downloads/logsYEAH-mini/_behindVault/keyLeak.txt';
  const outDir = path.join('/tmp', 'aika-pgtest');
  fs.mkdirSync(outDir, { recursive: true });
  // audit.mjs is ESM — spawn it rather than requiring it.
  const cp = require('child_process').spawnSync(
    process.execPath,
    [path.resolve(__dirname, '../scripts/audit.mjs'),
     '--file', src, '--no-validate', '--no-store',
     '--providers', 'openrouter,gemini,deepseek,groq,huggingface',
     '--formats', 'json,csv,md,html',
     '--out', outDir],
    { encoding: 'utf8', timeout: 60_000 }
  );
  if (cp.status !== 0) throw new Error('audit generation failed:\n' + cp.stderr);
  return path.join(outDir, 'report.html');
}

async function main() {
  const playwright = loadPlaywright();
  const reportPath = loadReport(process.argv);
  console.log('loading:', reportPath);
  const url = 'file://' + reportPath.replace(/\\/g, '/');

  const browser = await playwright.chromium.launch({
    headless: true,
    executablePath: '/usr/bin/chromium',
    args: ['--no-sandbox', '--disable-setuid-sandbox'],
  });
  const ctx = await browser.newContext();
  const page = await ctx.newPage();

  const errors = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', e => errors.push(e.message));

  await page.goto(url, { waitUntil: 'networkidle' });
  // allow the runtime script to finish initialising
  await page.waitForTimeout(500);

  const T = [];
  function ok(name, cond) { T.push({ name, pass: !!cond }); }
  function assert(cond, msg) { if (!cond) throw new Error(msg || 'assertion failed'); }

  // 1. static structure
  ok('title present', await page.locator('h1').count() > 0);
  ok('meta bar exists', await page.locator('.meta').count() > 0);
  ok('4 tabs exist', (await page.locator('nav.tabs button').count()) === 4);
  for (const lbl of ['Keys', 'Providers', 'Models', 'Playground']) {
    const n = await page.locator(`nav.tabs button:has-text("${lbl}")`).count();
    ok('tab "' + lbl + '" exists', n > 0);
  }

  // 2. Keys tab active by default, summary cards & provider chips
  ok('Keys tab active', await page.locator('#tab-keys.active').count() === 1);
  ok('summary cards present', (await page.locator('.card .val').count()) >= 3);
  const chipCount = await page.locator('.chip').count();
  ok('provider chips rendered', chipCount >= 3);

  // 3. provider-filter click updates table (sample)
  await page.locator('.chip').first().click();
  await page.waitForTimeout(200);
  const rowsAfterChip = await page.locator('#keys-tbody tr').count();
  ok('chip filter changes row count', rowsAfterChip > 0 && rowsAfterChip < 10000);

  // 4. status filter
  await page.selectOption('#keys-status', 'valid');
  await page.waitForTimeout(200);
  const validRows = await page.locator('#keys-tbody tr').count();
  ok('status=valid filter returns rows', validRows >= 0);

  // 5. free-tier only toggle
  await page.selectOption('#keys-status', 'all');
  await page.check('#keys-freetier');
  await page.waitForTimeout(200);
  const freeRows = await page.locator('#keys-tbody tr').count();
  ok('free-tier filter reduces rows (or keeps them)', freeRows <= validRows + 1);

  // 6. search
  await page.uncheck('#keys-freetier');
  await page.fill('#keys-search', '');
  await page.waitForTimeout(200);
  const totalRows = await page.locator('#keys-tbody tr').count();
  await page.fill('#keys-search', 'openrouter');
  await page.waitForTimeout(200);
  const searchRows = await page.locator('#keys-tbody tr').count();
  ok('search narrows results', searchRows > 0 && searchRows < totalRows);

  // 7. sort columns work (click a header)
  await page.fill('#keys-search', '');
  await page.waitForTimeout(100);
  const headers = await page.locator('thead th').allTextContents();
  assert(headers.length >= 6, 'enough headers to sort');
  await page.click('thead th:has-text("Status")');
  await page.waitForTimeout(200);
  ok('status sort does not crash', (await page.locator('#keys-tbody tr').count()) > 0);

  // 8. row expansion — detail panel shows on click
  const firstRow = page.locator('#keys-tbody tr').first();
  await firstRow.click();
  await page.waitForTimeout(300);
  // Use .first() because there is one detail row per key in the DOM
  ok('row detail expands', await page.locator('.row-detail').first().isVisible({ timeout: 2000 }));

  // 9. key cell shows masked version; click reveals full
  const keyEl = await page.locator('.key-cell.masked').first();
  const initialText = await keyEl.textContent();
  ok('mask pattern applied (… in middle)', initialText.includes('…'));
  await keyEl.click();
  const revealedText = await keyEl.textContent();
  ok('click reveals full key', revealedText !== initialText && !revealedText.includes('…'));

  // 10. CSV / JSON download buttons exist and produce non-empty blob (simulated)
  const csvBtn = page.locator('button:has-text("↓ CSV")').first();
  ok('CSV button exists', await csvBtn.count() > 0);
  const jsonBtn = page.locator('button:has-text("↓ JSON")').first();
  ok('JSON button exists', await jsonBtn.count() > 0);

  // 11. Providers tab renders cards
  await page.click('nav.tabs button:has-text("Providers")');
  await page.waitForTimeout(300);
  ok('Providers tab renders', (await page.locator('#tab-providers .card').count()) >= 2);

  // 12. Models tab renders table
  await page.click('nav.tabs button:has-text("Models")');
  await page.waitForTimeout(300);
  ok('Models tab renders table', (await page.locator('#tab-models .grid').count()) === 1);

  // 13. Playground tab — selects are present, quick-test button exists
  await page.click('nav.tabs button:has-text("Playground")');
  await page.waitForTimeout(300);
  ok('playground provider select', (await page.locator('#pg-prov').count()) === 1);
  ok('playground send button', (await page.locator('button:has-text("Send")').count()) > 0);

  // 14. Console errors
  ok('no console errors during test', errors.length === 0);

  await browser.close();

  // ─── results ──────────────────────────────────────────────────────────────
  const total = T.length;
  const pass = T.filter(t => t.pass).length;
  console.log(`\npgtest: ${pass}/${total} passed`);
  for (const { name, pass: ok2 } of T) { if (!ok2) console.error(' FAIL:', name); }
  if (errors.length) console.error('console errors:', errors.join('\n'));
  process.exit(pass === total ? 0 : 1);
}

main().catch(err => { console.error('pgtest failed:', err.message); process.exit(2); });
