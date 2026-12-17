#!/usr/bin/env node
// AI Key Auditor — CLI: extract → pattern check → validate → value → risk → reports → store
import fs from 'node:fs';
import path from 'node:path';
import { PROVIDERS, SINGLE, isPlaceholder, extractLine, masked, riskOf, valueFor } from './providers.mjs';
import { loadStore, saveStore, mergeIntoStore, DEFAULT_STORE } from './store.mjs';
import { writeReports, listDesigns } from './report.mjs';

// ─── arg parsing ────────────────────────────────────────────────────────────
function parseArgs(argv) {
  const a = { validate: true, probe: true, concurrency: 5, timeout: 15000, formats: ['json', 'csv', 'md', 'html'],
              providers: null, design: 'v1', out: null, store: DEFAULT_STORE, useStore: true,
              clearStore: false, reveal: false, fromStore: false, file: null, dir: null, text: null };
  for (let i = 0; i < argv.length; i++) {
    const x = argv[i];
    const next = () => argv[++i];
    switch (x) {
      case '--file': a.file = next(); break;
      case '--dir': a.dir = next(); break;
      case '--text': a.text = next(); break;
      case '--no-validate': a.validate = false; break;
      case '--no-probe': a.probe = false; break;
      case '--providers': a.providers = next().split(',').map(s => s.trim()).filter(Boolean); break;
      case '--concurrency': a.concurrency = Math.max(1, parseInt(next(), 10) || 5); break;
      case '--timeout': a.timeout = Math.max(1000, parseInt(next(), 10) || 15000); break;
      case '--formats': a.formats = next().split(',').map(s => s.trim()).filter(Boolean); break;
      case '--out': a.out = next(); break;
      case '--store': a.store = next(); break;
      case '--no-store': a.useStore = false; break;
      case '--clear-store': a.clearStore = true; break;
      case '--reveal': a.reveal = true; break;
      case '--from-store': a.fromStore = true; break;
      case '--design': a.design = next(); break;
      case '--list-designs': a.listDesigns = true; break;
      case '--help': case '-h': a.help = true; break;
      default: if (x.startsWith('-')) console.error(`unknown option: ${x}`), process.exit(2);
    }
  }
  return a;
}

function printHelp() {
  console.log(`ai-key-auditor — extract, validate & value leaked AI provider API keys

usage:
  node audit.mjs --file /path/to/dump.txt          scan a file
  node audit.mjs --dir /path/to/repo               scan a directory recursively
  node audit.mjs --text "OPENROUTER_API_KEY=..."   scan inline text
  cat dump.txt | node audit.mjs                    scan stdin

options:
  --providers p1,p2        only these providers (default: all enabled)
  --no-validate            extraction only, no network calls
  --no-probe               disable the NVIDIA 1-token chat probe
  --concurrency N          parallel validations (default 5)
  --timeout MS             per-request timeout (default 15000)
  --formats f1,f2          subset of json,csv,md,html (default all)
  --out DIR                output directory (default ./ai-key-audit-<timestamp>)
  --store PATH             custom store path (default ~/.ai-key-auditor/store.json)
  --no-store               skip store read/write
  --clear-store            wipe the store before this run
  --reveal                 write full (unmasked) keys into CSV/MD
  --from-store             regenerate reports from the store only (no scan, no network)
  --design NAME            HTML report design (default v1); see --list-designs
  --list-designs           list available designs`);
}

// ─── file discovery & scanning ───────────────────────────────────────────────
function listFiles(dir) {
  const out = [];
  const walk = d => {
    let ents;
    try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of ents) {
      const p = path.join(d, e.name);
      if (e.isSymbolicLink()) continue;
      if (e.isDirectory()) walk(p);
      else if (e.isFile()) out.push(p);
    }
  };
  walk(dir);
  return out;
}

const SKIP_RE = /(\.git[\/\\]|node_modules[\/\\]|\.png$|\.jpe?g$|\.gif$|\.webp$|\.ico$|\.woff2?$|\.pdf$|\.zip$|\.tar$|\.gz$|\.bz2$|\.7z$|\.rar$|\.mp[34]$|\.mov$|\.avi$|\.exe$|\.dll$|\.so$|\.dylib$|\.class$|\.pyc$|\.bin$|\.dat$|\.db$|\.sqlite)/i;

// extract from one text source; returns candidates [{key, provider, sources:[]}]
function extractFromText(text, fileLabel, candidates) {
  const lines = text.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const hits = extractLine(line, fileLabel, i + 1);
    for (const h of hits) {
      const start = Math.max(0, h.col - 17);
      const snippet = line.slice(start, start + 100).replace(/\s+/g, ' ') + (start + 100 < line.length ? '…' : '');
      const src = { file: fileLabel, line: i + 1, column: h.col, snippet: snippet.slice(0, 160) };
      let c = candidates.get(h.key);
      if (!c) { c = { key: h.key, provider: h.provider, sources: [] }; candidates.set(h.key, c); }
      if (!c.sources.some(s => s.file === src.file && s.line === src.line && s.column === src.column))
        c.sources.push(src);
    }
  }
}

// ─── main ────────────────────────────────────────────────────────────────────
const args = parseArgs(process.argv.slice(2));

if (args.help) { printHelp(); process.exit(0); }
if (args.listDesigns) {
  console.log('available designs:');
  for (const d of listDesigns()) console.log('  ' + d);
  process.exit(0);
}

if (args.fromStore) {
  const store = args.clearStore ? { version: 1, updatedAt: null, keys: {} } : loadStore(args.store);
  if (args.clearStore && args.useStore) saveStore(store, args.store);
  const provSet = args.providers ? new Set(args.providers) : null;
  const rows = Object.values(store.keys)
    .filter(e => !provSet || provSet.has(e.provider))
    .map(e => ({
      key: e.key, provider: e.provider, sources: e.sources || [],
      firstSeen: e.firstSeen, lastSeen: e.lastSeen, history: e.history || [],
      status: (e.latest || {}).status || 'unknown',
      headline: (e.latest || {}).headline || 'not validated',
      balanceUsd: (e.latest || {}).balanceUsd ?? null,
      value: (e.latest || {}).value || null,
      risk: (e.latest || {}).risk || 'unknown',
      detail: null, endpoints: null, raw: null,
      ts: (e.latest || {}).ts || null,
    }));
  const outDir = args.out || path.join(process.cwd(), `ai-key-audit-${ts()}`);
  writeReports({ generatedAt: new Date().toISOString(), source: `--from-store (${args.store})`, design: args.design, rows }, {
    formats: ['json', 'csv', 'md', 'html'], outDir, reveal: args.reveal,
  });
  console.log(`store: ${args.store} — ${rows.length} key(s) → ${outDir}`);
  process.exit(0);
}

if (!args.file && !args.dir && !args.text) {
  // stdin
  const buf = fs.readFileSync(0, 'utf8');
  if (!buf.trim()) { console.error('nothing to scan (use --file, --dir, --text or pipe stdin)'); process.exit(2); }
  args.text = buf;
}

let store = null;
if (args.useStore) {
  store = args.clearStore ? { version: 1, updatedAt: null, keys: {} } : loadStore(args.store);
  if (args.clearStore) saveStore(store, args.store);
}

// 1. extract
const candidates = new Map();
const t0 = Date.now();
let filesScanned = 0, bytesScanned = 0, droppedPlaceholder = 0;

const scanFile = (p, label) => {
  let st;
  try { st = fs.statSync(p); } catch { return; }
  if (!st.isFile() || st.size > 500e6) return;
  if (SKIP_RE.test(p)) return;
  let text;
  try { text = fs.readFileSync(p, 'utf8'); } catch { return; }
  bytesScanned += text.length;
  filesScanned++;
  extractFromText(text, label, candidates);
};

if (args.file) {
  scanFile(args.file, args.file);
} else if (args.dir) {
  const files = listFiles(args.dir);
  for (const f of files) {
    if (SKIP_RE.test(f)) continue;
    scanFile(f, path.isAbsolute(f) ? f : path.resolve(f));
    if (filesScanned % 50 === 0 && filesScanned) process.stderr.write(`  … ${filesScanned} files, ${candidates.size} keys so far\n`);
  }
} else if (args.text != null) {
  extractFromText(args.text, args.text.length < 400 ? '--text' : '--text (stdin)', candidates);
}

// filter placeholders + unknown providers
const providerSet = new Set(PROVIDERS.map(p => p.id));
const enabled = args.providers ? new Set(args.providers) : null;
const rows = [];
for (const c of candidates.values()) {
  if (!providerSet.has(c.provider)) { droppedPlaceholder++; continue; }
  if (enabled && !enabled.has(c.provider)) continue;
  if (isPlaceholder(c.key)) { droppedPlaceholder++; continue; }
  // pattern gate
  const pat = SINGLE[c.provider];
  if (pat && !pat.test(c.key)) {
    rows.push({ key: c.key, provider: c.provider, sources: c.sources, status: 'invalid',
                headline: `${PROVIDERS.find(p => p.id === c.provider).name} key failed pattern check`,
                balanceUsd: null, value: { cashUsd: null, freeTier: null, estimatedUsd: null, basis: 'unknown', notes: ['no live data'] },
                risk: 'info', detail: null, endpoints: [], raw: null, ts: new Date().toISOString() });
    continue;
  }
  rows.push({ key: c.key, provider: c.provider, sources: c.sources, _pending: true });
}

const pending = rows.filter(r => r._pending);
console.error(`scan: ${filesScanned} file(s), ${(bytesScanned / 1e6).toFixed(1)} MB → ${candidates.size} candidate(s), ${pending.length} to validate (${droppedPlaceholder} filtered)\n`);

if (!args.validate) {
  for (const r of pending) {
    r.status = 'unknown';
    r.headline = 'not validated (--no-validate)';
    r.balanceUsd = null;
    r.value = { cashUsd: null, freeTier: null, estimatedUsd: null, basis: 'unknown', notes: ['no live data'] };
    r.risk = 'unknown';
    r.detail = null; r.endpoints = []; r.raw = null;
    r.ts = new Date().toISOString();
  }
} else {
  // 2. validate (concurrency + per-provider rate limit)
  const lastCall = new Map();
  const validateRow = async (row) => {
    const prov = PROVIDERS.find(p => p.id === row.provider);
    const ctx = { timeout: args.timeout, probe: args.probe, rateMs: prov.rateIntervalMs };
    // per-provider rate limit
    const last = lastCall.get(row.provider) || 0;
    const wait = last + prov.rateIntervalMs - Date.now();
    if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastCall.set(row.provider, Date.now());
    let v;
    try { v = await prov.validate(row.key, ctx); }
    catch (e) { v = { status: 'unknown', headline: `validation error: ${e.message}`, detail: {}, endpoints: [], raw: {} }; }
    row.status = v.status;
    row.headline = v.headline;
    row.detail = v.detail || null;
    row.endpoints = v.endpoints || [];
    row.raw = v.raw || null;
    row.balanceUsd = v.detail && v.detail.cashUsd != null ? v.detail.cashUsd
                    : (v.detail && v.detail.balance != null ? v.detail.balance : null);
    row.value = valueFor(row.provider, { status: v.status, detail: v.detail });
    row.risk = riskOf({ status: v.status, value: row.value });
    row.ts = new Date().toISOString();
  };
  await runPool(pending, args.concurrency, validateRow, i => {
    const r = pending[i];
    console.error(`  [${i + 1}/${pending.length}] ${r.provider} ${masked(r.key)} → ${r.status} — ${r.headline}`);
  });
}

// 3. store
if (store) {
  for (const r of rows) {
    mergeIntoStore(store, {
      key: r.key, provider: r.provider, sources: r.sources,
      latest: { ts: r.ts, status: r.status, headline: r.headline, balanceUsd: r.balanceUsd, value: r.value, risk: r.risk },
    });
  }
  saveStore(store, args.store);
  console.error(`\nstore: ${args.store} — now ${Object.keys(store.keys).length} key(s)`);
}

// 4. reports
const outDir = args.out || path.join(process.cwd(), `ai-key-audit-${ts()}`);
const sourceLabel = args.file ? `--file ${args.file}` : args.dir ? `--dir ${args.dir}` : '--text';
writeReports({
  generatedAt: new Date().toISOString(),
  source: sourceLabel,
  design: args.design,
  durationMs: Date.now() - t0,
  filesScanned, bytesScanned,
  rows: rows.map(({ _pending, ...r }) => r),
}, { formats: args.formats, outDir, reveal: args.reveal, design: args.design });
console.log(`\nreports → ${outDir}`);

function ts() {
  const d = new Date(), p = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}_${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`;
}

// generic concurrency pool with progress callback
async function runPool(items, size, worker, onDone) {
  let i = 0, done = 0;
  const runners = Array.from({ length: Math.min(size, items.length) }, async () => {
    while (i < items.length) {
      const idx = i++;
      await worker(items[idx]);
      onDone && onDone(idx);
      done++;
    }
  });
  await Promise.all(runners);
}
