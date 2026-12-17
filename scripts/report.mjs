// AI Key Auditor — JSON / CSV / MD / HTML report writers
import fs from 'node:fs';
import path from 'node:path';

const PROVIDER_NAMES = {
  anthropic:'Anthropic', openrouter:'OpenRouter', gemini:'Gemini (GCP)', nvidia:'NVIDIA NIM',
  xai:'xAI (Grok)', deepseek:'DeepSeek', groq:'Groq', openai:'OpenAI', perplexity:'Perplexity',
  cerebras:'Cerebras', fireworks:'Fireworks AI', replicate:'Replicate', elevenlabs:'ElevenLabs',
  together:'Together AI', mistral:'Mistral', cohere:'Cohere', huggingface:'Hugging Face',
};

export function listDesigns() {
  const dir = path.join(path.dirname(new URL(import.meta.url).pathname), 'templates');
  try { return fs.readdirSync(dir).filter(d => d.endsWith('.html')); } catch { return []; }
}

function masked(key) {
  if (!key || key.length <= 16) return key;
  return `${key.slice(0,12)}…${key.slice(-4)}`;
}

export function writeReports(data, opts = {}) {
  const { formats = ['json','csv','md','html'], outDir, reveal = false, design = 'v1' } = opts;
  fs.mkdirSync(outDir, { recursive: true });
  const rows = data.rows || [];

  // JSON
  if (formats.includes('json')) {
    const st = countBy(rows, 'status'), rk = countBy(rows, 'risk');
    const j = { generatedAt: data.generatedAt, source: data.source, design, durationMs: data.durationMs, filesScanned: data.filesScanned, bytesScanned: data.bytesScanned, totalKeys: rows.length, summary: { byStatus: st, byRisk: rk }, keys: rows };
    fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(j, null, 2));
  }

  // CSV
  if (formats.includes('csv')) {
    const hdr = ['provider','key','status','headline','balanceUsd','cashUsd','freeTier','estimatedUsd','basis','risk','models','sources','firstSeen','lastSeen'];
    const esc = v => { if (v == null) return ''; const s = String(v); return /[,\"\r\n]/.test(s) ? `"${s.replace(/"/g,'""')}"` : s; };
    const csvLines = [hdr.map(esc).join(',')];
    for (const r of rows) {
      const v = r.value || {};
      const models = r.detail && Array.isArray(r.detail.models) ? r.detail.models.join('; ') : '';
      const srcs = (r.sources || []).map(s => `${path.basename(s.file)}:${s.line}`).join(' | ');
      csvLines.push([esc(r.provider), esc(reveal ? r.key : masked(r.key)), esc(r.status), esc(r.headline), esc(r.balanceUsd ?? ''), esc(v.cashUsd ?? ''), esc(v.freeTier || ''), esc(v.estimatedUsd ?? ''), esc(v.basis || ''), esc(r.risk || ''), esc(models), esc(srcs), esc(r.firstSeen), esc(r.lastSeen)].join(','));
    }
    fs.writeFileSync(path.join(outDir, 'results.csv'), csvLines.join('\n') + '\n');
  }

  // MD
  if (formats.includes('md')) {
    const lines = [`# AI Key Audit Report`, '', `Generated: ${data.generatedAt}`, `Source: ${data.source}`, `Design: ${design}`, `Duration: ${(data.durationMs || 0).toFixed(0)}ms`, `Files scanned: ${data.filesScanned}  |  Bytes scanned: ${data.bytesScanned}`];
    lines.push(`**Total keys:** ${rows.length}  `, '**By status:**');
    const st = countBy(rows, 'status');
    for (const s of ['valid', 'invalid', 'unknown', 'rate_limited']) { if (st[s]) lines.push(`- ${s}: ${st[s]}`); }
    lines.push('**By risk:**');
    const rk = countBy(rows, 'risk');
    for (const s of ['critical', 'high', 'info', 'unknown']) { if (rk[s]) lines.push(`- ${s}: ${rk[s]}`); }
    lines.push('');
    lines.push('| Provider | Status | Risk | Headline | Models | Cash | Free tier | Sources |');
    lines.push('|----------|--------|------|----------|--------|------|-----------|---------|');
    for (const r of rows) {
      const v = r.value || {};
      const mc = r.detail && r.detail.models ? r.detail.models.length : '-';
      const src = r.sources && r.sources.length ? `${r.sources.length} source(s)` : '';
      lines.push(`| ${provName(r.provider)} | ${r.status} | ${r.risk || ''} | ${escMd(r.headline)} | ${mc} | $${v.cashUsd ?? '?'} | ${escMd(v.freeTier || '-')} | ${src} |`);
    }
    fs.writeFileSync(path.join(outDir, 'results.md'), lines.join('\n') + '\n');
  }

  // HTML (single-file report)
  if (formats.includes('html')) {
    const tpl = readTemplate(design);
    const coreJs = fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), 'core.js'), 'utf8');
    const dataJson = JSON.stringify({ generatedAt: data.generatedAt, source: data.source, design, durationMs: data.durationMs, filesScanned: data.filesScanned, bytesScanned: data.bytesScanned, keys: rows });
    // Escape <script / </script so they cannot prematurely terminate the outer
    // <script> block when the JSON is embedded in HTML.  In a JS string
    // <\/script> is parsed back to </script> so the value stays correct.
    const safeDataJson = dataJson.replace(/<\/script/gi, '<\\/script').replace(/<script/gi, '<\\/script');
    // Use function replacement so that `$'` / `$$` / `$&` in coreJs or dataJson are NOT
    // interpreted as special replacement patterns by String.prototype.replace.
    let html = tpl.replace(/\/\*__CORE_JS__\*\//, () => coreJs)
                  .replace(/\/\*__DATA__\*\//, () => safeDataJson + '; if (window.AK && window.AK.init) window.AK.init();');
    fs.writeFileSync(path.join(outDir, 'report.html'), html);
  }

  console.log(`reports written to ${outDir}`);
}

function countBy(arr, key) {
  const out = {};
  for (const item of arr) { out[item[key] || '?'] = (out[item[key] || '?'] || 0) + 1; }
  return out;
}

function escMd(s) { return String(s).replace(/`/g, '\\`').replace(/[-*|]/g, '\\$&'); }
function provName(id) { return PROVIDER_NAMES[id] || id; }

const TEMPLATE_ROOT = path.join(path.dirname(new URL(import.meta.url).pathname), 'templates');
function readTemplate(design) {
  const p = path.join(TEMPLATE_ROOT, design + '.html');
  if (!fs.existsSync(p)) throw new Error(`design '${design}' not found — use --list-designs`);
  return fs.readFileSync(p, 'utf8');
}
