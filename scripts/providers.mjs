// AI Key Auditor — Provider detectors, validators & value functions

const UA = { 'User-Agent': 'ai-key-auditor/1.0' };
export function masked(k) { return k.length > 16 ? `${k.slice(0,12)}…${k.slice(-4)}` : `${k.slice(0,4)}…${k.slice(-2)}`; }
export function shortMask(k) {
  const m = k.match(/^([a-z]{2,8}(?:-v?\d)?[-_]?)([0-9a-fA-F]{3})[0-9a-zA-Z_-]{4,}([0-9a-zA-Z]{3})$/i);
  return m ? `${m[1]}${m[2]}...${m[3]}` : masked(k);
}

export function http(ctx, url, opts = {}) {
  const { method='GET', headers={}, body, timeoutMs=ctx.timeout } = opts;
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), timeoutMs);
  const t0 = Date.now();
  return fetch(url, { method, headers: { ...UA, ...headers }, body, signal: ctl.signal }).then(async res => {
    clearTimeout(t);
    const ct = res.headers.get('content-type') || '';
    let raw; try { raw = ct.includes('json') ? await res.json() : await res.text(); } catch { raw = null; }
    return { status: res.status, body: raw, url, method, ms: Date.now()-t0 };
  }).catch(err => { clearTimeout(t); return { status: err.name==='AbortError'?408:0, error:err.message, url, method, ms:Date.now()-t0 }; });
}

const sleep = ms => new Promise(r => setTimeout(r, ms));
function errMsg(body) { if (!body) return ''; if (typeof body==='string') return body.slice(0,120); return (body.error&&(typeof body.error==='string'?body.error:body.error.message)) || body.message||''; }

const PH_PATTERNS_ALL = /^(x{4,}|0{8,}|1{8,})/;
export function isPlaceholder(key) {
  if (key.length < 8) return true;
  const lower = key.toLowerCase();
  if (/^(your|example|placeholder|dummy|fake|redact|changeme|test|sample|insert|lorem|asdf)/.test(lower)) return true;
  const body = lower.replace(/^[a-z]+[-_]?v?\d?[-_]?/, '');
  if (PH_PATTERNS_ALL.test(body) || (/^(.)\1{9,}$/).test(body) || new Set(body).size <= 3 && body.length >= 12) return true;
  if (body.replace(/[^0]/g,'').length >= 16) return true;
  return false;
}

export const DETECTORS = [
  { provider:'anthropic', re:/(?<![A-Za-z0-9])sk-ant-api03-[0-9A-Za-z_-]{50,255}(?![A-Za-z0-9])/g },
  { provider:'openrouter', re:/(?<![A-Za-z0-9])sk-or-v1-[0-9a-fA-F]{40,128}(?![A-Za-z0-9])/g },
  { provider:'openai',     re:/(?<![A-Za-z0-9])sk-proj-[0-9A-Za-z_-]{20,255}(?![A-Za-z0-9])/g },
  { provider:'openai',     re:/(?<![A-Za-z0-9])sk-svcacct-[0-9A-Za-z_-]{20,255}(?![A-Za-z0-9])/g },
  { provider:'groq',       re:/(?<![A-Za-z0-9])gsk_[0-9A-Za-z]{48,64}(?![A-Za-z0-9])/g },
  { provider:'deepseek',   re:/(?<![A-Za-z0-9])sk-[0-9a-f]{32}(?![A-Za-z0-9])/g },
  { provider:'openai',     re:/(?<![A-Za-z0-9])sk-[0-9A-Za-z]{48}(?![A-Za-z0-9])/g },
  { provider:'nvidia',     re:/(?<![A-Za-z0-9])nvapi-[0-9A-Za-z_-]{48,128}(?![A-Za-z0-9])/g },
  { provider:'xai',        re:/(?<![A-Za-z0-9])xai-[0-9A-Za-z_-]{16,255}(?![A-Za-z0-9])/g },
  { provider:'gemini',     re:/(?<![A-Za-z0-9])AIza[0-9A-Za-z_-]{35}(?![A-Za-z0-9])/g },
  { provider:'huggingface',re:/(?<![A-Za-z0-9])hf_[0-9A-Za-z]{34}(?![A-Za-z0-9])/g },
  { provider:'perplexity', re:/(?<![A-Za-z0-9])pplx-[0-9A-Za-z]{36,255}(?![A-Za-z0-9])/g },
  { provider:'cerebras',   re:/(?<![A-Za-z0-9_-])csk[-_][0-9A-Za-z_-]{48}(?![A-Za-z0-9_-])/g },
  { provider:'fireworks',  re:/(?<![A-Za-z0-9])fw_[0-9A-Za-z_-]{40,255}(?![A-Za-z0-9])/g },
  { provider:'replicate',  re:/(?<![A-Za-z0-9])r8_[0-9A-Za-z_-]{36,255}(?![A-Za-z0-9])/g },
  { provider:'elevenlabs', re:/(?<![A-Za-z0-9])[sS][kK]_[0-9A-Za-z]{30,64}(?![A-Za-z0-9])/g },
  { provider:'together',   re:/(?<![A-Za-z0-9])tgp_v1_[0-9A-Za-z_-]{43}(?![A-Za-z0-9])/g },
  { provider:'cohere',     re:/(?<![A-Za-z0-9])[a-zA-Z0-9_]*cohere[a-zA-Z0-9_-]*(?:api[_-]?(?:key|token|secret))?\s*[=:]\s*["']?([A-Za-z0-9]{40})(?![A-Za-z0-9])/gi },
  { provider:'cohere',     re:/(?<![A-Za-z0-9_-])co-[A-Za-z0-9]{24,64}(?![A-Za-z0-9_-])/g },
  { provider:'mistral',    re:/(?<![A-Za-z0-9])[a-zA-Z0-9_]*mistral[a-zA-Z0-9_-]*(?:api[_-]?(?:key|token|secret))?\s*[=:]\s*["']?([A-Za-z0-9]{16,64})(?![A-Za-z0-9])/gi },
];

export const SINGLE = {
  anthropic:/^sk-ant-api03-[0-9A-Za-z_-]{50,255}$/, openrouter:/^sk-or-v1-[0-9a-fA-F]{40,128}$/,
  openai:/^(sk-proj-|sk-svcacct-)[0-9A-Za-z_-]{20,255}$|^sk-[0-9A-Za-z]{48}$/,
  deepseek:/^sk-[0-9a-f]{32}$/, groq:/^gsk_[0-9A-Za-z]{48,64}$/,
  nvidia:/^nvapi-[0-9A-Za-z_-]{48,128}$/, xai:/^xai-[0-9A-Za-z_-]{16,255}$/,
  gemini:/^AIza[0-9A-Za-z_-]{35}$/, huggingface:/^hf_[0-9A-Za-z]{34}$/,
  perplexity:/^pplx-[0-9A-Za-z]{36,255}$/, cerebras:/^csk[-_][0-9A-Za-z_-]{48}$/,
  fireworks:/^fw_[0-9A-Za-z_-]{40,255}$/, replicate:/^r8_[0-9A-Za-z_-]{36,255}$/,
  elevenlabs:/^[sS][kK]_[0-9A-Za-z]{30,64}$/, together:/^tgp_v1_[0-9A-Za-z_-]{43}$/,
  cohere:/^[A-Za-z0-9]{40}$|^co-[A-Za-z0-9]{24,64}$/, mistral:/^[A-Za-z0-9]{16,64}$/,
};

export function riskOf(v) {
  if (v.status==='valid') return (v.value&&typeof v.value.cashUsd==='number'&&v.value.cashUsd>0) ? 'critical' : 'high';
  if (v.status==='invalid') return 'info';
  if (v.status==='rate_limited') return 'high';
  return 'unknown';
}

export function extractLine(line, file, lineNo) {
  const found = [];
  for (const d of DETECTORS) { d.re.lastIndex=0; let m; while ((m=d.re.exec(line))!==null) {
    const val = m[1] || m[0]; if (!val) continue;
    const col = m.index + m[0].length - val.length + 1; // key sits at end of full match (1-based column)
    found.push({ key: val, provider: d.provider, col });
    if (d.re.lastIndex === m.index) d.re.lastIndex++;
  }}
  return found;
}

// ─── validators (read-only) ─────────────────────────────────────────────────
// Each returns { status, headline, detail, endpoints[], raw }

async function validateOpenRouter(key, ctx) {
  const endpoints = [], raw = {};
  const h = { Authorization: `Bearer ${key}` };
  const k1 = await http(ctx, 'https://openrouter.ai/api/v1/auth/key', { headers: h });
  endpoints.push(`GET https://openrouter.ai/api/v1/auth/key → ${k1.status}`);
  raw['GET /api/v1/auth/key'] = { status: k1.status, body: k1.body };
  if (k1.status === 401 || k1.status === 403)
    return { status:'invalid', headline:`OpenRouter rejected the key (${k1.status} — ${errMsg(k1.body) || 'user not found'})`, detail:{}, endpoints, raw };
  if (k1.status !== 200)
    return { status:'unknown', headline:`OpenRouter auth check inconclusive (${k1.status || k1.error})`, detail:{}, endpoints, raw };
  await sleep(ctx.rateMs);
  const k2 = await http(ctx, 'https://openrouter.ai/api/v1/credits', { headers: h });
  endpoints.push(`GET https://openrouter.ai/api/v1/credits → ${k2.status}`);
  raw['GET /api/v1/credits'] = { status: k2.status, body: k2.body };
  const kd = (k1.body && k1.body.data) || {};
  const cd = (k2.body && k2.body.data) || {};
  const norm = n => { if (n == null) return null; const v = n > 1e5 ? n / 1e6 : n; return Math.round(v * 10000) / 10000; };
  let cashUsd = null;
  if (cd.total_credits != null && cd.total_usage != null)
    cashUsd = Math.round((norm(cd.total_credits) - norm(cd.total_usage)) * 100) / 100;
  const detail = { label: kd.label || null, isFreeTier: Boolean(kd.is_free_tier), usageUsd: norm(kd.usage), limit: kd.limit != null ? norm(kd.limit) : null, rateLimit: kd.rate_limit || null, totalCredits: norm(cd.total_credits), totalUsage: norm(cd.total_usage), cashUsd };
  const label = kd.label || shortMask(key);
  return { status:'valid', headline:`Live OpenRouter key — "${label}"`, detail, endpoints, raw };
}

async function validateGemini(key, ctx) {
  const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(key)}`;
  const r = await http(ctx, url);
  const clean = url.replace(key, '[key]');
  const endpoints = [`GET ${clean} → ${r.status}`];
  const raw = { 'GET /v1beta/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.models) || [];
    return { status:'valid', headline:`Live Gemini key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.name).filter(Boolean) }, endpoints, raw };
  }
  const msg = errMsg(r.body);
  if (r.status === 400 || r.status === 401)
    return { status:'invalid', headline:`Google rejected the key (${r.status} — ${msg || 'API key not valid'})`, detail:{}, endpoints, raw };
  if (r.status === 403)
    return { status:'unknown', headline:`Google API not enabled for this project (${r.status} — key may be valid)`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Google check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

const NIM_PROBE_MODELS = ['meta/llama-3.2-1b-instruct', 'meta/llama-3.1-8b-instruct', 'mistralai/mistral-7b-instruct-v0.1', 'nvidia/llama-3.2-1b-instruct'];

async function validateNvidia(key, ctx) {
  if (!ctx.probe)
    return { status:'unknown', headline:'NVIDIA probe disabled (--no-probe)', detail:{}, endpoints:['skipped (probe disabled)'], raw:{} };
  const url = 'https://integrate.api.nvidia.com/v1/chat/completions';
  const endpoints = [], raw = {};
  let last = null;
  for (const model of NIM_PROBE_MODELS) {
    await sleep(ctx.rateMs);
    const r = await http(ctx, url, { method:'POST', headers:{ 'Content-Type':'application/json', Authorization:`Bearer ${key}` }, body: JSON.stringify({ model, messages:[{ role:'user', content:'hi' }], max_tokens: 1, temperature: 0 }) });
    endpoints.push(`POST ${url} → ${r.status} (${model})`);
    raw[`POST /v1/chat/completions ${model}`] = { status: r.status, body: r.body };
    last = r;
    if (r.status === 200) {
      const c = r.body && r.body.choices && r.body.choices[0];
      return { status:'valid', headline:'Live NVIDIA NIM key — 1-token chat probe succeeded', detail:{ probeModel: model, response: c && c.message ? c.message.content : null, usage: (r.body && r.body.usage) || null }, endpoints, raw };
    }
    if (r.status === 404 || r.status === 410) continue; // model EOL — try next
    break;
  }
  if (!last) return { status:'unknown', headline:'NVIDIA probe produced no response', detail:{}, endpoints, raw };
  const st = last.status;
  if (st === 401 || st === 403)
    return { status:'invalid', headline:`NVIDIA rejected the key (${st} — ${errMsg(last.body) || 'authorization failed'})`, detail:{}, endpoints, raw };
  if (st === 429)
    return { status:'rate_limited', headline:'NVIDIA rate-limited the probe (429 — key may be valid)', detail:{}, endpoints, raw };
  return { status:'unknown', headline:`NVIDIA probe inconclusive (${st || last.error})`, detail:{}, endpoints, raw };
}

async function validateXai(key, ctx) {
  const r = await http(ctx, 'https://api.x.ai/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.x.ai/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live xAI key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`xAI rejected the key (${errMsg(r.body) || 'incorrect API key'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`xAI check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateDeepSeek(key, ctx) {
  const h = { Authorization:`Bearer ${key}` };
  const r1 = await http(ctx, 'https://api.deepseek.com/models', { headers: h });
  const endpoints = [`GET https://api.deepseek.com/models → ${r1.status}`];
  const raw = { 'GET /models': { status: r1.status, body: r1.body } };
  if (r1.status === 401 || r1.status === 403)
    return { status:'invalid', headline:`DeepSeek rejected the key (${r1.status} — ${errMsg(r1.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  await sleep(ctx.rateMs);
  const r2 = await http(ctx, 'https://api.deepseek.com/user/balance', { headers: h });
  endpoints.push(`GET https://api.deepseek.com/user/balance → ${r2.status}`);
  raw['GET /user/balance'] = { status: r2.status, body: r2.body };
  if (r1.status !== 200 && r2.status !== 200)
    return { status:'unknown', headline:`DeepSeek check inconclusive (${r1.status || r2.status || r1.error || r2.error})`, detail:{}, endpoints, raw };
  const models = ((r1.body && r1.body.data) || []).map(m => m.id);
  const b = (r2.body && r2.body.balance) || (r2.body && r2.body.object === 'user.balance' ? r2.body : {}) || {};
  let balance = null;
  if (r2.status === 200 && b.total_balance != null) balance = Math.round(b.total_balance * 100) / 100;
  else if (r2.status === 200) balance = 0;
  const detail = { models, balance, vouchers: b.total_grant != null ? b.total_grant : null, subscription: b.is_subscribed || null };
  return { status:'valid', headline:`Live DeepSeek key — ${models.length} model(s), balance $${balance ?? '?'}`, detail, endpoints, raw };
}

async function validateAnthropic(key, ctx) {
  const r = await http(ctx, 'https://api.anthropic.com/v1/models', { headers:{ 'x-api-key':key, 'anthropic-version':'2023-06-01' } });
  const endpoints = [`GET https://api.anthropic.com/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Anthropic key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401)
    return { status:'invalid', headline:`Anthropic rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Anthropic check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateGroq(key, ctx) {
  const r = await http(ctx, 'https://api.groq.com/openai/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.groq.com/openai/v1/models → ${r.status}`];
  const raw = { 'GET /openai/v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Groq key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Groq rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Groq check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateOpenAI(key, ctx) {
  const h = { Authorization:`Bearer ${key}` };
  const r1 = await http(ctx, 'https://api.openai.com/v1/models', { headers: h });
  const endpoints = [`GET https://api.openai.com/v1/models → ${r1.status}`];
  const raw = { 'GET /v1/models': { status: r1.status, body: r1.body } };
  if (r1.status === 401 || r1.status === 403)
    return { status:'invalid', headline:`OpenAI rejected the key (${r1.status} — ${errMsg(r1.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  let models = [];
  if (r1.status === 200) {
    const data = r1.body && r1.body.data;
    if (Array.isArray(data)) models = data.map(m => m.id);
  }
  await sleep(ctx.rateMs);
  const r2 = await http(ctx, 'https://api.openai.com/v1/usage', { headers: h });
  endpoints.push(`GET https://api.openai.com/v1/usage → ${r2.status}`);
  raw['GET /v1/usage'] = { status: r2.status, body: r2.body };
  const detail = { models };
  if (r2.status === 200 && r2.body) detail.usage = r2.body;
  return { status:'valid', headline:`Live OpenAI key — ${models.length} model(s) accessible`, detail, endpoints, raw };
}

async function validatePerplexity(key, ctx) {
  const r = await http(ctx, 'https://api.perplexity.ai/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.perplexity.ai/models → ${r.status}`];
  const raw = { 'GET /models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Perplexity key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Perplexity rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Perplexity check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateCerebras(key, ctx) {
  const r = await http(ctx, 'https://api.cerebras.ai/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.cerebras.ai/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Cerebras key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Cerebras rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Cerebras check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateFireworks(key, ctx) {
  const r = await http(ctx, 'https://api.fireworks.ai/inference/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.fireworks.ai/inference/v1/models → ${r.status}`];
  const raw = { 'GET /inference/v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Fireworks key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Fireworks rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Fireworks check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateReplicate(key, ctx) {
  const h = { Authorization:`Bearer ${key}` };
  const endpoints = [], raw = {};
  let totalModels = new Set(), page = '', depth = 0;
  while (depth < 3) {
    await sleep(ctx.rateMs);
    const url = page ? `https://api.replicate.com/v1/models?cursor=${encodeURIComponent(page)}` : 'https://api.replicate.com/v1/models';
    const r = await http(ctx, url, { headers: h });
    endpoints.push(`GET ${url.replace(key,'[key]')} → ${r.status}`);
    raw[`GET /v1/models`] = { status: r.status, body: r.body };
    if (r.status === 200 && r.body && r.body.results) {
      for (const m of r.body.results) totalModels.add(m.name);
      page = r.body.next || null;
      if (!page) break;
    } else break;
    depth++;
  }
  const models = [...totalModels];
  return { status:'valid', headline:`Live Replicate key — ${models.length} model(s) accessible`, detail:{ models }, endpoints, raw };
}

async function validateElevenLabs(key, ctx) {
  // elevenlabs is case-insensitive for the prefix; normalize to lowercase sk_ for auth
  const h = { 'xi-api-key': key };
  const r1 = await http(ctx, 'https://api.elevenlabs.io/v1/voices', { headers: h });
  const endpoints = [`GET https://api.elevenlabs.io/v1/voices → ${r1.status}`];
  const raw = { 'GET /v1/voices': { status: r1.status, body: r1.body } };
  if (r1.status === 401 || r1.status === 403)
    return { status:'invalid', headline:`ElevenLabs rejected the key (${r1.status} — ${errMsg(r1.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  await sleep(ctx.rateMs);
  const r2 = await http(ctx, 'https://api.elevenlabs.io/v1/user', { headers: h });
  endpoints.push(`GET https://api.elevenlabs.io/v1/user → ${r2.status}`);
  raw['GET /v1/user'] = { status: r2.status, body: r2.body };
  const voices = (r1.status===200 && r1.body) ? Array.isArray(r1.body) ? r1.body.length : (r1.body.voices || []).length : 0;
  const detail = { voiceCount: voices, subscription: r2.status===200 ? r2.body && r2.body.subscription : null };
  return { status:'valid', headline:`Live ElevenLabs key — ${voices} voice(s) accessible`, detail, endpoints, raw };
}

async function validateTogether(key, ctx) {
  const r = await http(ctx, 'https://api.together.xyz/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.together.xyz/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Together key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Together rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Together check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateMistral(key, ctx) {
  const r = await http(ctx, 'https://api.mistral.ai/v1/models', { headers:{ Authorization:`Bearer ${key}` } });
  const endpoints = [`GET https://api.mistral.ai/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.data) || [];
    return { status:'valid', headline:`Live Mistral key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.id) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Mistral rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Mistral check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateCohere(key, ctx) {
  const h = { Authorization:`Bearer ${key}`, 'Cohere-Version':'2024-07-01' };
  const r = await http(ctx, 'https://api.cohere.com/v1/models', { headers: h });
  const endpoints = [`GET https://api.cohere.com/v1/models → ${r.status}`];
  const raw = { 'GET /v1/models': { status: r.status, body: r.body } };
  if (r.status === 200) {
    const models = (r.body && r.body.models) || [];
    return { status:'valid', headline:`Live Cohere key — ${models.length} model(s) accessible`, detail:{ models: models.map(m => m.name) }, endpoints, raw };
  }
  if (r.status === 401 || r.status === 403)
    return { status:'invalid', headline:`Cohere rejected the key (${r.status} — ${errMsg(r.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  return { status:'unknown', headline:`Cohere check inconclusive (${r.status || r.error})`, detail:{}, endpoints, raw };
}

async function validateHuggingFace(key, ctx) {
  const h = { Authorization:`Bearer ${key}` };
  const r1 = await http(ctx, 'https://huggingface.co/api/whoami', { headers: h });
  const endpoints = [`GET https://huggingface.co/api/whoami → ${r1.status}`];
  const raw = { 'GET /api/whoami': { status: r1.status, body: r1.body } };
  if (r1.status === 401 || r1.status === 403)
    return { status:'invalid', headline:`Hugging Face rejected the key (${r1.status} — ${errMsg(r1.body) || 'authentication error'})`, detail:{}, endpoints, raw };
  await sleep(ctx.rateMs);
  const r2 = await http(ctx, 'https://huggingface.co/api/models?limit=1', { headers: h });
  endpoints.push(`GET https://huggingface.co/api/models → ${r2.status}`);
  raw['GET /api/models'] = { status: r2.status, body: null };
  const user = (r1.status===200 && r1.body && r1.body.name) || null;
  const orgs = (r1.status===200 && r1.body && r1.body.orgs) || [];
  return { status:'valid', headline:`Live Hugging Face token — user: ${user || 'unknown'}${orgs.length ? `, orgs: ${orgs.join(',')}` : ''}`, detail:{ user, orgs }, endpoints, raw };
}

// ─── PROVIDERS registry ──────────────────────────────────────────────────────
export const PROVIDERS = [
  { id:'openrouter',      name:'OpenRouter',     rateIntervalMs:400, freeTier:'free tier',         validate:validateOpenRouter },
  { id:'gemini',          name:'Gemini (GCP)',   rateIntervalMs:250, freeTier:'AI Studio free tier (per-model daily limits)', validate:validateGemini },
  { id:'nvidia',          name:'NVIDIA NIM',     rateIntervalMs:400, freeTier:'1000 registration credits', validate:validateNvidia },
  { id:'xai',             name:'xAI (Grok)',     rateIntervalMs:250, freeTier:'account credits',       validate:validateXai },
  { id:'deepseek',        name:'DeepSeek',       rateIntervalMs:250, freeTier:'$0.10 signup credit',   validate:validateDeepSeek },
  { id:'anthropic',       name:'Anthropic',      rateIntervalMs:250, freeTier:'rate-limited (Console)', validate:validateAnthropic },
  { id:'groq',            name:'Groq',           rateIntervalMs:250, freeTier:'generous daily token quota', validate:validateGroq },
  { id:'openai',          name:'OpenAI',         rateIntervalMs:250, freeTier:'trial / usage dashboard', validate:validateOpenAI },
  { id:'perplexity',      name:'Perplexity',     rateIntervalMs:250, freeTier:'daily query limits',    validate:validatePerplexity },
  { id:'cerebras',        name:'Cerebras',       rateIntervalMs:250, freeTier:'token-limited free tier', validate:validateCerebras },
  { id:'fireworks',       name:'Fireworks AI',   rateIntervalMs:250, freeTier:'new-account credits',  validate:validateFireworks },
  { id:'replicate',       name:'Replicate',      rateIntervalMs:300, freeTier:'monthly credit allowance', validate:validateReplicate },
  { id:'elevenlabs',      name:'ElevenLabs',     rateIntervalMs:250, freeTier:'10k chars/month (free tier)', validate:validateElevenLabs },
  { id:'together',        name:'Together AI',    rateIntervalMs:250, freeTier:'new-account credits',   validate:validateTogether },
  { id:'mistral',         name:'Mistral',        rateIntervalMs:250, freeTier:'rate-limited free tier', validate:validateMistral },
  { id:'cohere',          name:'Cohere',         rateIntervalMs:250, freeTier:'100M trial tokens',     validate:validateCohere },
  { id:'huggingface',     name:'Hugging Face',   rateIntervalMs:300, freeTier:'model access via HF Inference', validate:validateHuggingFace },
];

export function valueFor(providerId, v) {
  const prov = PROVIDERS.find(p => p.id === providerId);
  if (!prov) return null;
  const isFree = prov.freeTier && typeof v.detail?.isFreeTier !== 'undefined' ? !!v.detail.isFreeTier : false;
  const baseNotes = [];
  let cashUsd = null, freeTierStr = null, estimatedUsd = null, basis = 'unknown';
  if (providerId === 'openrouter') {
    if (v.status === 'valid' && v.detail) {
      cashUsd = v.detail.cashUsd;
      freeTierStr = v.detail.isFreeTier ? 'free tier' : null;
      estimatedUsd = cashUsd != null ? cashUsd : null;
      basis = 'balance-endpoint';
      if (v.detail.isFreeTier) baseNotes.push('free-tier key (is_free_tier=true)');
      const rl = v.detail.rateLimit;
      if (rl && rl.requests && rl.intervalSec) baseNotes.push(`rate limit: ${rl.requests} req / ${rl.intervalSec}s`);
      else if (v.detail.limit != null) baseNotes.push(`spend limit: $${v.detail.limit}`);
      if (cashUsd == null || cashUsd <= 0) baseNotes.push('no purchased-credit balance (free models only)');
    }
  } else if (providerId === 'deepseek') {
    if (v.status === 'valid' && v.detail) {
      cashUsd = v.detail.balance != null ? Math.round(v.detail.balance * 100) / 100 : 0;
      freeTierStr = '$0.10 signup credit (new accounts)';
      estimatedUsd = cashUsd;
      basis = 'balance-endpoint';
      if (cashUsd === 0) baseNotes.push('balance is zero');
    }
  } else {
    if (v.status === 'valid') {
      freeTierStr = prov.freeTier || null;
      basis = 'free-tier';
      const mc = v.detail && v.detail.models ? v.detail.models.length : '?';
      baseNotes.push(`No balance endpoint — value is free-tier quota access, not cash`);
      if (mc !== '?') baseNotes.push(`${mc} models accessible`);
    }
  }
  return { cashUsd, freeTier: freeTierStr, estimatedUsd, basis, notes: v.status === 'valid' ? baseNotes : ['no live data'] };
}

export function headlineFor(providerId, v) {
  if (!v || !v.headline) return 'not validated (--no-validate)';
  return v.headline;
}

// backward-compat helpers
export const akHttp = http;
export const akErrMsg = errMsg;
