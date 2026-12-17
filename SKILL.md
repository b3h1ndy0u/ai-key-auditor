---
name: ai-key-auditor
description: "Extract, validate, and value leaked AI provider API keys
  (OpenRouter, Google Gemini, NVIDIA NIM, xAI/Grok, DeepSeek, Anthropic, Groq,
  OpenAI, Perplexity, Cerebras, Fireworks AI, Replicate, ElevenLabs, Together
  AI, Mistral, Cohere, Hugging Face) from bulk text or files. Pattern-checks
  each key, calls the provider's read-only API for
  balance/status/limits/free-tier, estimates each key's dollar value, and writes
  JSON + CSV + Markdown plus a single-file interactive HTML report (4 tabs:
  keys, providers, models, playground — filtering, sorting, CSV/JSON export, key
  reveal, in-browser chat testing against the audited keys). Maintains a
  persistent results store across runs. Use when the user wants to audit,
  validate, check, or value AI API keys found in text, files, repos, dumps, or
  scan output."
---

# AI Key Auditor

Extracts AI provider API keys from bulk text or files, validates them against
each provider's live read-only API, estimates each key's value, and writes
four report formats plus a persistent store.

**Enabled providers (18):** `openrouter`, `gemini`, `nvidia`, `xai`, `deepseek`,
`anthropic`, `groq`, `openai`, `perplexity`, `cerebras`, `fireworks`, `replicate`,
`elevenlabs`, `together`, `mistral`, `cohere`, `huggingface`.
(See `references/providers.md` for endpoint details and how to add more.)

## When to use

- The user pastes bulk text / a dump / scan output and wants AI keys found, checked, and valued.
- The user points at a file or directory and wants leaked AI API keys audited.
- The user asks to re-check previously found keys (`--from-store`).

## Quick start

All commands run from the skill's `scripts/` directory (Node 18+, no dependencies):

```bash
SKILL_DIR=~/.agents/skills/ai-key-auditor

# Scan a file (extract + validate + value + all 4 reports + store update)
node $SKILL_DIR/scripts/audit.mjs --file /path/to/dump.txt

# Scan a directory recursively
node $SKILL_DIR/scripts/audit.mjs --dir /path/to/repo

# Scan inline text
node $SKILL_DIR/scripts/audit.mjs --text "OPENROUTER_API_KEY=sk-or-v1-..."

# Scan stdin
cat dump.txt | node $SKILL_DIR/scripts/audit.mjs

# Extraction only, no network
node $SKILL_DIR/scripts/audit.mjs --file dump.txt --no-validate

# Regenerate reports from the persistent store (no re-scan, no network)
node $SKILL_DIR/scripts/audit.mjs --from-store
```

Reports land in `./ai-key-audit-<timestamp>/` by default (override with `--out`):

| File | Contents |
| --- | --- |
| `results.json` | Full structured data: per-key validation detail, endpoints called, raw API responses, value, risk, history |
| `results.csv` | Flat table (masked keys unless `--reveal`) |
| `results.md` | Summary + per-provider table + key table |
| `report.html` | **Single-file interactive dashboard** — open in any browser, works offline |

The HTML report (`report.html`) has four tabs:

- **Keys** — summary stat cards, clickable provider chips, text search,
  provider/status filters, **free-tier filter** (valid keys carrying a
  free-tier quota — usable for free models even at $0/negative balance),
  sortable columns, row expansion (full detail, endpoint calls, raw API JSON,
  validation history), masked keys with per-key and global reveal, and
  CSV/JSON export of the *currently filtered* view plus dedicated
  **↓ CSV ·free / ↓ JSON ·free** buttons that export only the working
  free-tier keys.
- **Providers** — per-provider dashboard cards: valid/invalid/unknown counts,
  free-tier key counts, total cash value, model counts, free-tier notes.
- **Models** — model catalog merged with validated-key model lists:
  provider filter, search, sortable rows (name, provider, source, keys with
  access), **free models badged**, CSV export, and a **▶ test** button that
  deep-links to the Playground with that provider + model pre-selected.
- **Playground** — light, minimal in-browser chat tester wired to the audited
  keys: pick provider → key (masked label with balance, one-click **⧉ copy
  key**) → model (free-tier models listed first and labelled "(free)",
  live **model filter** input, **free models only** checkbox), optional
  system prompt, temperature/max-tokens/stream controls, Send (Ctrl/⌘+Enter)
  and **quick test** (16-token smoke test), Stop, live token/usage readouts,
  **raw JSON panel** with copy button, and a click-to-re-review **request log**
  (pill status, latency, tokens, http status). A **smart hint** line reacts to
  the selected key + model (e.g. "key overdrawn $-1.02 · free model — safe,
  no credits needed"). When a router model (e.g. OpenRouter free router) picks
  a different upstream, the usage strip shows **routed `<actual model>`** —
  also on log re-view. Reasoning models that return `content: null` are read
  from `reasoning`/`message.reasoning` instead of dumping raw JSON. Prefers
  streaming when the provider supports it; falls back to plain JSON. NVIDIA
  NIM has no CORS headers, so browser sends report `sent (opaque)` — the call
  still hits the API and counts against the key; readable error statuses
  (401/402/…) appear for OpenRouter, Gemini, xAI and DeepSeek.

The report is a zero-dependency single file that works from `file://`.

### HTML report design

`v1` (terminal) — dark phosphor console, dense tables, status LEDs — is the
shipped design (default; `--design v1`). `--list-designs` lists whatever is
present in `scripts/templates/`.

```bash
# List available designs
node $SKILL_DIR/scripts/audit.mjs --list-designs

# Audit with a specific design
node $SKILL_DIR/scripts/audit.mjs --dir /path/to/repo --design v1

# Regenerate the HTML from an existing results.json (no re-validation, no network)
node $SKILL_DIR/scripts/report.mjs --data /path/to/results.json --design v1 --out report.html
```

## Pipeline

1. **Extract** — per-provider regexes with boundary guards find candidate keys
   with file/line/snippet context. Placeholder/test keys (`your-…`, `xxxx…`,
   all-zeros, repeated chars) are dropped. Keys are deduped by value.
2. **Pattern check** — each candidate is matched against its provider's
   full-string pattern before any network call.
3. **Validate** — read-only live calls (concurrency 5, per-provider rate
   limit, 15 s timeout):
   - OpenRouter: `GET /api/v1/auth/key` + `GET /api/v1/credits` → label, usage, limit, free-tier flag, rate limit, total credits
   - Gemini: `GET /v1beta/models?key=***` → key validity + model count
   - NVIDIA NIM: 1-token chat probe (`max_tokens=1`) — its `/v1/models` is public and gives no auth signal; probe models are tried in order with EOL fallback
   - xAI: `GET /v1/models` → key validity + model count
   - DeepSeek: `GET /models` + `GET /user/balance` → model count, cash balance, vouchers, subscription
   - Anthropic: `GET /v1/models` → key validity + model count
   - Groq: `GET /openai/v1/models` → key validity + model count (OpenAI-compatible)
   - OpenAI: `GET /v1/models` + `GET /v1/usage` → model count + usage data
   - Perplexity: `GET /models` → key validity + model count
   - Cerebras: `GET /v1/models` → key validity + model count
   - Fireworks AI: `GET /inference/v1/models` → key validity + model count
   - Replicate: `GET /v1/models` → key validity + model count (paginated)
   - ElevenLabs: `GET /v1/voices` + `GET /v1/user` → voice count + subscription tier
   - Together AI: `GET /v1/models` → key validity + model count
   - Mistral: `GET /v1/models` → key validity + model count
   - Cohere: `GET /v1/models` → key validity + model count
   - Hugging Face: `GET /api/models` + `GET /api/whoami` → model count + user/org info
4. **Value** — cash balance where the provider exposes one (OpenRouter
   `limit − usage`, DeepSeek `total_balance`); free-tier basis otherwise
   (Gemini/NIM/xAI/Anthropic/Groq/OpenAI/Perplexity/Cerebras/Fireworks/Replicate/ElevenLabs/Together/Mistral/Cohere/HF have no balance endpoint).
5. **Risk** — `critical` = valid key with positive cash balance; `high` =
   valid key (free-tier quota); `info` = invalid; `unknown` = inconclusive.
6. **Store** — results merge into `~/.ai-key-auditor/store.json` (deduped by
   key, sources unioned, validation history appended, capped at 50 entries).

## Safety

- Every default call is **read-only** (GET /models, /balance, /auth/key,
  /credits, /usage, /voices, /user, /whoami). Nothing is created, deleted, or charged.
- The only exception in the *pipeline* is the NVIDIA 1-token chat probe (the
  sole validation path for NIM keys). It costs ~1 token. Disable with
  `--no-probe` (NVIDIA keys then report `unknown`).
- The HTML report's **Playground** tab also sends real chat POSTs, but only
  when the user clicks Send/Quick test — a Quick test is capped at 16 output
  tokens. Warn before bulk-testing a low-balance key from the Playground.
- Keys are **masked by default** in CSV/MD (first 12 + last 4 chars). In the
  HTML reports the full key is always visible in the row with a one-click copy
  button; the key select in the Playground shows a masked label.
  Use `--reveal` only when the user explicitly wants full keys in CSV/MD.
- Validation sends keys to the provider's own API — that is the point of the
  tool, but mention it if the user is auditing keys they do not own.
- **Secret masking in logs/console**: The CLI masks keys in all console output
  (first 12 + last 4 chars). Use `--reveal` only for explicit unmasked export.
- **Placeholder filtering**: Keys matching common placeholder patterns
  (`your-`, `xxxx`, `example`, `placeholder`, `dummy`, `fake`, `redact`,
  `changeme`, `0000...`, repeated chars) are automatically dropped during extraction.

## Mandatory Test Corpus

**Every validation run MUST use the VaultHound test corpus** to verify extraction
and validation logic:

```
Path: /home/warmachine/Desktop/Atsledznieks/v2/vaulthound_reports/_root_Desktop_testVault_20260915_104322/report.txt
```

This file contains 3,455 findings (29 CRITICAL: GCP/OpenAI/AWS keys; 3,049 HIGH:
passwords/Twilio). Key formats present:
- GCP API Keys: `AIzaSy...` (19 keys)
- OpenAI API Keys: `sk-...` (9 keys) — bare sk- format (distinguished from DeepSeek by length)
- AWS Access Key IDs: `AKIA...` (3 keys)
- HuggingFace Tokens: `hf_...` (several)

Run extraction-only test against this corpus:
```bash
node $SKILL_DIR/scripts/audit.mjs --file "/home/warmachine/Desktop/Atsledznieks/v2/vaulthound_reports/_root_Desktop_testVault_20260915_104322/report.txt" --no-validate --providers openrouter,gemini,nvidia,xai,deepseek,anthropic,groq,openai,perplexity,cerebras,fireworks,replicate,elevenlabs,together,mistral,cohere,huggingface
```

Expected extraction (no validation): ~20 keys (6 Gemini, 5 OpenAI, 6 HuggingFace, 3 Cohere-pattern matches).

**All console output and reports MUST mask secrets** — never log full keys.

## Workflow for Adding New Providers

To add a new provider, follow this exact sequence in `scripts/providers.mjs`:

1. **Add detector to `DETECTORS` array** (order matters!):
   - Specific prefixes first (e.g., `sk-ant-api03-`, `gsk_`, `sk-proj-`)
   - Generic patterns last (e.g., bare `sk-` for DeepSeek)
   - Use boundary guards: `(?<![A-Za-z0-9])` prefix, `(?![A-Za-z0-9])` suffix
   - Include provider name in comment

2. **Add full-string pattern to `SINGLE` object**:
   - Used for pre-check before network call
   - Must match exactly what detector captures

3. **Add placeholder hints to `PLACEHOLDER_HINTS`**:
   - Common test/placeholder patterns for the new provider
   - Update `isPlaceholder()` regex to strip the new prefix

4. **Implement `validate<Provider>(key, ctx)` function**:
   - Use read-only endpoints only (GET /models, /balance, /auth, etc.)
   - Return `{ status, headline, detail, endpoints[], raw }`
   - Handle 401/403 → `invalid`; network/timeout → `unknown`; 429 → `rate_limited`
   - Include model count, balance, tier info in `detail`

5. **Add entry to `PROVIDERS` registry**:
   - `id`, `name`, `freeTier` string, `rateIntervalMs` (default 250)
   - `validate` function reference
   - `value(v)` function returning `{ cashUsd, freeTier, estimatedUsd, basis, notes[] }`

6. **Add UI config to `scripts/core.js`** (for Playground tab):
   - `chat` endpoint, `models` endpoint, `modelsAuth` (header/query/none)
   - `auth` function, `extra` headers, `cors`, `stream`
   - `catalog` (static model list), `freeModels` (free tier models)

7. **Test against mandatory corpus**:
   ```bash
   node $SKILL_DIR/scripts/audit.mjs --file "/home/warmachine/Desktop/Atsledznieks/v2/vaulthound_reports/_root_Desktop_testVault_20260915_104322/report.txt" --no-validate --providers <new-provider>
   ```

8. **Verify no regression on existing providers**:
   ```bash
   node $SKILL_DIR/scripts/audit.mjs --file "/home/warmachine/Desktop/Atsledznieks/v2/vaulthound_reports/_root_Desktop_testVault_20260915_104322/report.txt" --no-validate
   ```

9. **Run browser verification** (if HTML report changed):
   ```bash
   cd $SKILL_DIR && node tests/pgtest.js
   ```

## Step-by-Step Verification & Reporting Standards

After any change (new provider, bug fix, UI update), perform:

1. **Extraction test** — run against mandatory corpus with `--no-validate`, verify key counts match expectations
2. **Validation smoke test** — run with `--validate --concurrency 1 --timeout 20000` on 1-2 known-good keys per new provider (if available), verify `valid` status and detail fields populated
3. **Error handling test** — run with invalid keys, verify `invalid` status with clear headline
4. **HTML report test** — open generated `report.html` in browser, verify:
   - Keys tab: provider chips, filters, free-tier badge, row expansion, exports work
   - Providers tab: new provider card appears with correct counts
   - Models tab: new provider models listed, free badges correct, ▶ test links work
   - Playground tab: provider selectable, model dropdown populated, chat sends request
5. **Store persistence test** — run twice with same input, verify store deduplicates and appends history
6. **Masking verification** — check CSV/MD output masks keys; HTML shows full key with copy button
7. **Document findings** — report: (a) files modified, (b) provider metadata capabilities & limits per API, (c) test results with keys masked, (d) any remaining edge cases

## Provider Capabilities Summary

| Provider | Balance Endpoint | Model List | Free Tier | Quota Info | Notes |
| --- | --- | --- | --- | --- | --- |
| OpenRouter | ✅ `/credits` | ✅ `/models` | ✅ `is_free_tier` | ✅ rate limit, spending cap | Balance = `total_credits − total_usage`; best cash valuation |
| Gemini | ❌ | ✅ `/models` | ✅ AI Studio | Per-model daily limits | Free-tier only |
| NVIDIA NIM | ❌ | Public | ✅ 1000 credits | Registration credits | 1-token probe only; 404/410 on a probe model means the model is EOL, so the validator falls through to the next model |
| xAI | ❌ | ✅ `/models` | ✅ Varies | Account credits | Free-tier only |
| DeepSeek | ✅ `/user/balance` | ✅ `/models` | ✅ $0.10 signup | Balance + vouchers | Cash valuation |
| Anthropic | ❌ | ✅ `/models` | ✅ Console | Rate-limited | Free-tier only |
| Groq | ❌ | ✅ `/models` | ✅ Generous | Daily tokens | Free-tier only |
| OpenAI | ❌ (usage only) | ✅ `/models` | ✅ Trial | Usage dashboard | No cash balance API |
| Perplexity | ❌ | ✅ `/models` | ✅ Daily | Query limits | Free-tier only |
| Cerebras | ❌ | ✅ `/models` | ✅ Token limits | Free tier | Free-tier only |
| Fireworks | ❌ | ✅ `/models` | ✅ Credits | New accounts | Free-tier only |
| Replicate | ❌ | ✅ `/models` | ✅ Monthly | Credits | Free-tier only |
| ElevenLabs | ❌ | ✅ `/voices` | ✅ 10k chars | Subscription tier | Voice API |
| Together | ❌ | ✅ `/models` | ✅ Credits | New accounts | Free-tier only |
| Mistral | ❌ | ✅ `/models` | ✅ Rate-limited | Free tier | Free-tier only |
| Cohere | ❌ | ✅ `/models` | ✅ 100M tokens | Trial | Free-tier only |
| Hugging Face | ❌ | ✅ `/models` | ✅ Model access | User/org info | Free-tier only |

## Useful options

```
--providers openrouter,deepseek   only these providers
--design v1                       HTML report design (default v1); --list-designs
--concurrency 10                  parallel validations (default 5)
--timeout 20000                   per-request timeout ms (default 15000)
--formats json,html               subset of outputs (default all)
--out /path/to/dir                output directory
--store /path/store.json          custom store path
--no-store                        skip store read/write
--clear-store                     wipe the store
--reveal                          write full (unmasked) keys into CSV/MD
--no-probe                        disable NVIDIA 1-token chat probe
--from-store                      regenerate reports from store only
```

## Interpreting results

- `valid` + cash > 0 → **critical**: live key with spendable balance.
- `valid` + free-tier basis → **high**: live key, quota-abusable, no cash.
- `invalid` → dead/revoked key; still useful as an exposure finding.
- `rate_limited` (NVIDIA 429) → key may be valid but throttled/out of credits.
- `unknown` → inconclusive (network error, public endpoint without probe,
  all probe models EOL). Re-run later or with `--no-probe` off.

## Testing

Browser-verify a rendered report (Playwright, CommonJS, headless Chromium —
20 checks: static features, filters, free badges, Gemini dedup, live quick
test, log, raw JSON, clipboard, console errors, screenshots):

```bash
cd ~/.agents/skills/ai-key-auditor && node tests/pgtest.js
```

Ready-made corpora for scale/corpus testing (saved 2026-12-06):
see `references/test-paths.md` — includes a 287 MB single-file scale test,
a 492-key rich corpus, and directory-recursive targets.

## Extending

To add a provider, edit `scripts/providers.mjs`: add a detector to
`DETECTORS`, a full-string pattern to `SINGLE`, a `validate()` function, and a
registry entry in `PROVIDERS` (with `value()`). Keep validation read-only;
document the endpoint in `references/providers.md`.

Also update `scripts/core.js` UI config for Playground support.

## References

- `scripts/providers.mjs` — detection regexes, validators, value estimation, provider registry
- `scripts/audit.mjs` — CLI, extraction, concurrency, rate limiting, report emission
- `scripts/store.mjs` — persistent store merge/history
- `scripts/report.mjs` — JSON/CSV/MD/HTML writers, design templates
- `scripts/core.js` — HTML report runtime (window.AK), Playground chat adapters
- `scripts/templates/v1.html` — terminal-style dark theme
- `references/providers.md` — endpoint documentation (update when adding providers)
- `references/test-paths.md` — test corpus paths and expected results