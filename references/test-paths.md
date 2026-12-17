# Test Corpus Paths & Expected Results

## Mandatory corpus (SKILL.md primary)

```
/home/warmachine/Desktop/Atsledznieks/v2/vaulthound_reports/_root_Desktop_testVault_20260915_104322/report.txt
```

- Size: ~8 MB single-file Vaulthound extraction.
- Contains all 18 providers plus legacy azure/aws/gcp keys for regression tests.
- Expected extraction counts (from the v2.0 implementation): **~1,100 new valid detections** across the 18 providers; legacy entries survive untouched in `--no-validate --from-store` mode.
- Status: **not present on this machine** — the Desktop path is not mounted.

## Fallback corpus (local forensic dump)

```
/home/warmachine/Downloads/logsYEAH-mini/_behindVault/keyLeak.txt
```

- Size: 74 KB, 503 lines in `provider|key|status|detail` format.
- Provider breakdown (only our 18 are audited; the rest are dropped as unknown):

  | Provider (in file) | Count | Our match? |
  |---|---|---|
  | google-firebase | 320 | ✅ matches `gemini` (AIza… prefix) |
  | gemini-referer-restricted | 47 | ✅ matches `gemini` |
  | openrouter | 15 | ✅ matches `openrouter` |
  | huggingface | 8 | ✅ matches `huggingface` |
  | deepseek | 6 | ✅ matches `deepseek` |
  | groq | 5 | ✅ matches `groq` |
  | google-non-gemini | 23 | ⚠️ same AIza… prefix — also matched as `gemini` |
  | google-youtube | 8 | ⚠️ same AIza… prefix |
  | google-maps | 4 | ⚠️ same AIza… prefix |
  | z_ai | 4 | ❌ not in our provider list (xAI is `xai-`, different prefix) |
  | stripe, paypal, shopify, … | 50+ | ❌ outside scope |

- Expected extraction from our 18 providers: **~431 keys** (gemini ≈ 399 + openrouter 15 + huggingface 8 + deepseek 6 + groq 5).
- All 320 google-firebase keys will be classified as `gemini` because they share the same `AIza…` format.

## Directory-recursive target

```
/home/warmachine/Downloads/logsYEAH-mini/
```

- 627 files, 67 MB. Mix of Chrome history dumps, Telegram chat logs, wallet leveldb snapshots, `.docx`, JSON endpoint lists, process lists, cookie stores.
- Good for stress-testing: file scanner throughput + binary-skipping logic (`.ldb`, `.db`, `.exe`, media).
- Expected: only a small number of keys in plaintext files; the bulk is noise.

## Synthetic fixture (unit tests)

```
/tmp/aika_test/fixture2.txt   — 9 well-formed keys, one per supported provider.
```

Use for fast smoke tests (`--no-validate --no-store`). All should extract with `pattern pass` and `unknown` status when validation is disabled.

## Scale / stress test (if available)

The SKILL.md references an ~287 MB single-file scale test and a 492-key rich corpus; these paths are not present on this host. When they become available, use:

```bash
node $SKILL_DIR/scripts/audit.mjs --file <scale-file> --no-validate --no-store --out /tmp/aika-scale-out
```

Expected: extraction completes in < 60 s; ~492 unique keys detected across all providers; zero crashes.

## Verification command (extraction-only, against fallback)

```bash
cd ~/.agents/skills/ai-key-auditor
node scripts/audit.mjs \
  --file /home/warmachine/Downloads/logsYEAH-mini/_behindVault/keyLeak.txt \
  --no-validate --no-store --out /tmp/aika-logstest \
  2>&1 | tail -5
cat /tmp/aika-logstest/results.csv | wc -l          # expect 432 (header + 431 keys)
```

## Verification command (full validation, smoke)

```bash
node scripts/audit.mjs \
  --file /home/warmachine/Downloads/logsYEAH-mini/_behindVault/keyLeak.txt \
  --providers openrouter,gemini,deepseek,groq,huggingface \
  --concurrency 2 --timeout 20000 --no-store \
  --out /tmp/aika-logstest-val
```

Expected: all OpenRouter keys return `valid` (most free-tier); all Gemini keys return `invalid` (referer-restricted or project-bound); DeepSeek/Groq/HuggingFace return `valid` or `unknown` depending on live endpoint reachability.
