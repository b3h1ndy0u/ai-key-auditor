// AI Key Auditor — persistent store (dedupe by key, sources unioned, history capped)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

export const DEFAULT_STORE = path.join(os.homedir(), '.ai-key-auditor', 'store.json');
const HISTORY_CAP = 50;

export function loadStore(storePath) {
  try {
    const s = JSON.parse(fs.readFileSync(storePath, 'utf8'));
    if (s && typeof s === 'object' && s.keys && typeof s.keys === 'object')
      return { version: s.version || 1, updatedAt: s.updatedAt || null, keys: s.keys };
  } catch (e) {
    console.error(`store: could not read ${storePath}: ${e.message} — starting fresh`);
  }
  return { version: 1, updatedAt: null, keys: {} };
}

export function saveStore(store, storePath) {
  fs.mkdirSync(path.dirname(storePath), { recursive: true });
  store.updatedAt = new Date().toISOString();
  const tmp = storePath + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2));
  fs.renameSync(tmp, storePath);
}

function srcKey(src) { return `${src.file}|${src.line}|${src.column}`; }

// entry: { key, provider, sources: [{file,line,column,snippet}], latest: {ts,status,headline,balanceUsd,value,risk} }
export function mergeIntoStore(store, entry) {
  const now = entry.latest.ts || new Date().toISOString();
  const existing = store.keys[entry.key];
  if (!existing) {
    store.keys[entry.key] = {
      key: entry.key,
      provider: entry.provider,
      sources: (entry.sources || []).slice(),
      firstSeen: now,
      lastSeen: now,
      latest: entry.latest,
      history: [entry.latest],
    };
    return;
  }
  // union sources
  const seen = new Set((existing.sources || []).map(srcKey));
  for (const src of entry.sources || []) {
    const k = srcKey(src);
    if (!seen.has(k)) { seen.add(k); existing.sources.push(src); }
  }
  // append history (dedupe consecutive identical snapshots)
  const last = (existing.history || [])[existing.history.length - 1];
  if (!last || last.ts !== entry.latest.ts || last.status !== entry.latest.status || last.headline !== entry.latest.headline) {
    existing.history.push(entry.latest);
    if (existing.history.length > HISTORY_CAP) existing.history.splice(0, existing.history.length - HISTORY_CAP);
  }
  existing.latest = entry.latest;
  existing.lastSeen = now;
}
