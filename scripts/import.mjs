// import.mjs — Import previously exported JSON/CSV results into the store.
//
// Reads results.json or results.csv files produced by audit.mjs exports,
// parses them into record format, and merges them into the persistent store.
//
// Usage:
//   import { importResults } from './import.mjs';
//   const { added, updated } = await importResults({ file, store, revalidate });

import { readFileSync, existsSync } from 'node:fs';
import { loadStore, saveStore, mergeRecords, defaultStorePath } from './store.mjs';
import { validateKey } from './providers.mjs';

// ---------------------------------------------------------------------------
// Parse JSON export
// ---------------------------------------------------------------------------

function parseJsonExport(text) {
  const data = JSON.parse(text);
  // results.json has shape: { records: [...], summary: {...} }
  const records = data.records || data.keys || [];
  return records.map((r) => ({
    key: r.key,
    provider: r.provider,
    sources: r.sources || [],
    validation: r.validation || { status: 'unknown', headline: 'imported', detail: {}, endpoints: [], raw: {}, ts: null },
    value: r.value || null,
    risk: r.risk || 'unknown',
  }));
}

// ---------------------------------------------------------------------------
// Parse CSV export
// ---------------------------------------------------------------------------

function parseCsvExport(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  if (lines.length < 2) return [];

  const header = lines[0].split(',');
  const idx = {};
  header.forEach((h, i) => { idx[h.trim()] = i; });

  const records = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = lines[i].split(',');
    const get = (name) => (idx[name] != null ? cols[idx[name]] : '');
    const key = get('key');
    const provider = get('provider');
    if (!key || !provider) continue;
    records.push({
      key,
      provider,
      sources: [],
      validation: {
        status: get('status') || 'unknown',
        headline: get('headline') || 'imported from CSV',
        detail: {},
        endpoints: [],
        raw: {},
        ts: null,
      },
      value: null,
      risk: get('risk') || 'unknown',
    });
  }
  return records;
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

/**
 * Import previously exported results into the store.
 *
 * @param {Object} opts
 * @param {string} opts.file - Path to results.json or results.csv
 * @param {string} opts.store - Store path (default ~/.ai-key-auditor/store.json)
 * @param {boolean} opts.revalidate - Re-validate imported keys against live APIs
 * @param {Object} opts.ctx - Validation context { timeoutMs, allowProbe }
 *
 * @returns {Promise<{ added: number, updated: number, total: number }>}
 */
export async function importResults(opts = {}) {
  const { file, store = defaultStorePath(), revalidate = false, ctx = { timeoutMs: 15000, allowProbe: true } } = opts;

  if (!file || !existsSync(file)) {
    throw new Error(`Import file not found: ${file}`);
  }

  const text = readFileSync(file, 'utf8');
  const isJson = file.endsWith('.json');
  const records = isJson ? parseJsonExport(text) : parseCsvExport(text);

  console.log(`Parsed ${records.length} record(s) from ${file}`);

  // Optionally re-validate imported keys
  if (revalidate) {
    console.log('Re-validating imported keys…');
    for (const rec of records) {
      try {
        const validation = await validateKey(rec.key, rec.provider, ctx);
        rec.validation = { ...validation, ts: new Date().toISOString() };
        // Note: value/risk would need PROVIDERS[rec.provider]?.value() but
        // we don't have easy access here; callers can re-run audit.mjs for full
        // value/risk computation.
      } catch (e) {
        rec.validation = { status: 'error', headline: `Re-validation error: ${e?.message || e}`, detail: {}, endpoints: [], raw: {}, ts: new Date().toISOString() };
      }
    }
  }

  // Merge into store
  const storeData = loadStore(store);
  const { added, updated } = mergeRecords(storeData, records);
  saveStore(store, storeData);

  console.log(`Import complete: ${added} new, ${updated} updated → ${store}`);

  return { added, updated, total: records.length };
}
