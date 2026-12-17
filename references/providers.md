# Provider Endpoints & Detection Details

> Keep this in sync with `scripts/providers.mjs` when adding or changing providers.

## Provider Registry (`PROVIDERS[]`)

| ID | Display Name | Rate Interval (ms) | Free Tier Hint | Validate Fn |
|---|---|---|---|---|
| openrouter | OpenRouter | 400 | free tier | `validateOpenRouter` |
| gemini | Gemini (GCP) | 250 | AI Studio free tier (per-model daily limits) | `validateGemini` |
| nvidia | NVIDIA NIM | 400 | 1000 registration credits | `validateNvidia` |
| xai | xAI (Grok) | 250 | account credits | `validateXai` |
| deepseek | DeepSeek | 250 | $0.10 signup credit | `validateDeepSeek` |
| anthropic | Anthropic | 250 | rate-limited (Console) | `validateAnthropic` |
| groq | Groq | 250 | generous daily token quota | `validateGroq` |
| openai | OpenAI | 250 | trial / usage dashboard | `validateOpenAI` |
| perplexity | Perplexity | 250 | daily query limits | `validatePerplexity` |
| cerebras | Cerebras | 250 | token-limited free tier | `validateCerebras` |
| fireworks | Fireworks AI | 250 | new-account credits | `validateFireworks` |
| replicate | Replicate | 300 | monthly credit allowance | `validateReplicate` |
| elevenlabs | ElevenLabs | 250 | 10k chars/month (free tier) | `validateElevenLabs` |
| together | Together AI | 250 | new-account credits | `validateTogether` |
| mistral | Mistral | 250 | rate-limited free tier | `validateMistral` |
| cohere | Cohere | 250 | 100M trial tokens | `validateCohere` |
| huggingface | Hugging Face | 300 | model access via HF Inference | `validateHuggingFace` |

## Detection Regexes (`DETECTORS[]`)

### OpenRouter
- Pattern: `sk-or-v1-[0-9a-fA-F]{40,128}`
- Anchor: word boundary
- Full-string check: `/^sk-or-v1-[0-9a-fA-F]{40,128}$/`

### Gemini / GCP
- Pattern: `AIza[0-9A-Za-z_-]{35}`
- Covers Google Maps, Firebase, Gemini API keys (all use the same 39-char prefix)
- Full-string check: `/^AIza[0-9A-Za-z_-]{35}$/`

### NVIDIA NIM
- Pattern: `nvapi-[0-9A-Za-z_-]{48,128}`
- Validation probes POST to `/v1/chat/completions` with 1-token messages.
- Probe model order (fall-through on 404/410): `meta/llama-3.2-1b-instruct`, `meta/llama-3.1-8b-instruct`, `mistralai/mistral-7b-instruct-v0.1`, `nvidia/llama-3.2-1b-instruct`.
- 429 → rate_limited (key may still be valid but throttled).
- Full-string check: `/^nvapi-[0-9A-Za-z_-]{48,128}$/`

### xAI (Grok)
- Pattern: `xai-[0-9A-Za-z_-]{16,}`
- Validation GET `/v1/models`.
- Full-string check: `/^xai-[0-9A-Za-z_-]{16,255}$/`

### DeepSeek
- Pattern: `sk-[0-9a-f]{32}` (must come *before* the generic OpenAI bare-sk rule to avoid misclassification)
- Validation: GET `/models`, GET `/user/balance`.
- Balance is in USD (float). Vouchers (`total_grant`) and subscription flag included.
- Full-string check: `/^sk-[0-9a-f]{32}$/`

### OpenAI
- **Project keys:** `sk-proj-[0-9A-Za-z_-]{20,}` — most common in the wild.
- **Service-account keys:** `sk-svcacct-[0-9A-Za-z_-]{20,}`
- **Legacy bare keys:** `sk-[0-9A-Za-z]{48}` (exactly 48 chars)
- Validation: GET `/v1/models`. Usage endpoint `/v1/usage` is included in detail when available.
- Full-string checks: `/^(sk-proj-|sk-svcacct-)[0-9A-Za-z_-]{20,255}$/`, `/^sk-[0-9A-Za-z]{48}$/`

### Anthropic
- Pattern: `sk-ant-api03-[0-9A-Za-z_-]{50,}`
- Validation GET `/v1/models`. Requires `x-api-key` and `anthropic-version: 2023-06-01`.
- Full-string check: `/^sk-ant-api03-[0-9A-Za-z_-]{50,255}$/`

### Groq
- Pattern: `gsk_[0-9A-Za-z]{48,}`
- Validation GET `/openai/v1/models`.
- Full-string check: `/^gsk_[0-9A-Za-z]{48,64}$/`

### Perplexity
- Pattern: `pplx-[0-9A-Za-z]{36,}`
- Validation GET `/models`.
- Full-string check: `/^pplx-[0-9A-Za-z]{36,255}$/`

### Cerebras
- Pattern: `csk[-_][0-9A-Za-z_-]{48}` — exactly 52 total characters (4-char prefix + 48). The negative lookbehind excludes Pinecone's `pcsk_` / `pcsk-`.
- Validation GET `/v1/models`.
- Full-string check: `/^csk[-_][0-9A-Za-z_-]{48}$/`

### Fireworks AI
- Pattern: `fw_[0-9A-Za-z_-]{40,}`
- Validation GET `/inference/v1/models`.
- Full-string check: `/^fw_[0-9A-Za-z_-]{40,255}$/`

### Replicate
- Pattern: `r8_[0-9A-Za-z_-]{36,}`
- Validation paginates `/v1/models` (up to 3 pages). Returns model names.
- Full-string check: `/^r8_[0-9A-Za-z_-]{36,255}$/`

### ElevenLabs
- Pattern: `sk_` followed by 30–64 base62 chars; case-insensitive on the prefix (`Sk_`, `sK_`, `sk_`) so the regex is `[sS][kK]_`.
- Validation: GET `/v1/voices` (counts accessible voices), GET `/v1/user` (subscription info). Auth via `xi-api-key` header.
- Full-string check: `/^[sS][kK]_[0-9A-Za-z]{30,64}$/`

### Together AI
- Pattern: `tgp_v1_[0-9A-Za-z_-]{43}` — fixed 50-character total.
- Validation GET `/v1/models`.
- Full-string check: `/^tgp_v1_[0-9A-Za-z_-]{43}$/`

### Cohere
Cohere keys have no fixed prefix (40-char opaque base62 tokens), so detection requires a keyword anchor. Two patterns are supported:

- **Keyword-anchored (classic):** matches lines like `COHERE_API_KEY = <key>`, `cohere_token: key`, etc. Regex is case-insensitive on the anchor portion (`cohere`/`co_api_key`/`co_token`).
  - Pattern captured group: `[A-Za-z0-9]{40}`
- **Prefix-based (newer dashboard keys):** `co-[0-9A-Za-z]{24,}`

Validation: GET `/v1/models` with `Authorization: Bearer <key>` and `Cohere-Version: 2024-07-01`.

### Mistral
- Also no fixed prefix; detection requires keyword anchor (`mistral`, `MISTRAL_API_KEY`, etc.).
- Pattern captured group: `[A-Za-z0-9]{16,64}`.

Validation: GET `/v1/models` with `Authorization: Bearer <key>`.

## Value & Risk Semantics

| status | cashUsd > 0? | risk | headline pattern |
|---|---|---|---|
| valid | yes | **critical** | "Live … key — <detail>" |
| valid | no (free-tier) | **high** | same, but `value.basis='free-tier'` |
| invalid | n/a | info | "<Provider> rejected the key (<status>)" |
| rate_limited | n/a | high | "<Provider> rate-limited the probe (429)" |
| unknown | n/a | unknown | inconclusive headline or `not validated` |

### Cash valuation

- **OpenRouter:** cash = `total_credits - total_usage`, both in USD (micro-USD if > 1e5). Best available.
- **DeepSeek:** cash = `balance.total_balance` from `/user/balance`. Vouchers + subscription noted.
- **All others:** free-tier only (`value.basis='free-tier'`). Model counts and scope are informative but not monetary.

### OpenRouter balance quirks

- `total_credits` / `total_usage` may be in micro-USD (divide by 1e6) — the code normalises when > 1e5.
- Free-tier keys report negative cashUsd (e.g., `$-0.20`) because OpenRouter's credits include a $0.20 trial allowance already consumed; risk remains `high` due to active free-tier access.

## Validation Endpoints Summary

| Provider | Primary auth check | Models / balance endpoint(s) | Auth header |
|---|---|---|---|
| OpenRouter | `GET /api/v1/auth/key` | `/api/v1/credits`, `/models` | `Bearer <key>` |
| Gemini | `GET /v1beta/models?key=…` | same (returns 200 with models) | query param |
| NVIDIA NIM | `POST /v1/chat/completions` (1 token) | none (public) | `Bearer <key>` |
| xAI | `GET /v1/models` | same | `Bearer <key>` |
| DeepSeek | `GET /models` | `/user/balance` | `Bearer <key>` |
| Anthropic | `GET /v1/models` | same | `x-api-key: <key>` |
| Groq | `GET /openai/v1/models` | same | `Bearer <key>` |
| OpenAI | `GET /v1/models` | `/v1/usage` (optional) | `Bearer <key>` |
| Perplexity | `GET /models` | same | `Bearer <key>` |
| Cerebras | `GET /v1/models` | same | `Bearer <key>` |
| Fireworks | `GET /inference/v1/models` | same | `Bearer <key>` |
| Replicate | paginated `GET /v1/models` | same | `Bearer <key>` |
| ElevenLabs | `GET /v1/voices` | `/v1/user` | `xi-api-key: <key>` |
| Together | `GET /v1/models` | same | `Bearer <key>` |
| Mistral | `GET /v1/models` | same | `Bearer <key>` |
| Cohere | `GET /v1/models` | same | `Bearer <key>` + `Cohere-Version` |
| Hugging Face | `GET /api/whoami` | `/api/models?limit=1` (via Link header) | `Bearer <key>` |

All endpoints are read-only. No writes, no completions unless explicitly invoked in the Playground tab.

## Adding a New Provider

1. Add detection regex to `DETECTORS[]` (specific-prefix patterns first; keyword-anchored ones last).
2. Add full-string pattern to `SINGLE[]`.
3. Implement `validateXxx(key, ctx)` returning `{ status, headline, detail, endpoints[], raw }`.
4. Register in `PROVIDERS[]` with `id`, `name`, `rateIntervalMs`, `freeTier`, and the validator reference.
5. Optionally add a case to `valueFor()` if the provider exposes cash balance data.
6. Add entry (provider, display name) to the HTML UI config (`core.js`).
7. Update this file documenting endpoints and quirks.
