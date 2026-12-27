# Deferred tool search and prompt caching

Pi's built-in BM25 search includes parameter names and descriptions and namespace text. These can match unrelated tools, especially on servers with large schemas. Loading a match declares its entire schema, even if it is never called. In an offline Pi 1.12.0 replay restricted to the eight ElevenLabs declarations returned in the reported session, the original notification query loaded eight tools with native search and zero with the guard. This is a regression case, not an estimate of recall on other catalogs.

## Selection

`extensions/tool-search` uses the host's `createToolSearchExtension()` with read-only activation for ranking. It retains the inactive default, `model-only` exposure and `reachesTools` hook for late MCP registration. Only Pi's eligible, not-yet-active `deferred` and `codemode` hits are considered. The active set changes once, after filtering, so a rejected tool never appears in a system patch. Existing declarations, including those restored from a previous session, remain active. Codemode scripts' own search is unchanged.

- Prefer a short query such as `computer_use`, `browser tabs` or `elevenlabs music`. A matching whole or local name takes precedence. Otherwise count distinct meaningful words in names and descriptions, not schemas. A single word must hit the name. Longer queries must match at least two words and at least half the terms; description-only matches need all terms. Sort by coverage, then name hits, then Pi's ranking. This intentionally trades some recall for fewer incidental loads.
- `limit` remains a positive integer (default 8). Charge each selected declaration `ceil(UTF-8 bytes of compact JSON {name,description,parameters} / 3)` against 4,096 estimated tokens per call. This is not a provider token count, turn-wide cap or lifetime limit. Skip tools that do not fit and try smaller hits. The result lists up to eight skipped names (also bounded by `limit`).
- An exact, case-sensitive **full name** as the entire trimmed query, e.g. `mcp__studio__music_export`, explicitly requests just that tool and may exceed the budget. A short name is not an override. No search executes the loaded tool.

## Responses experiment

`node scripts/additional-tools-cache.mjs --live` makes **20 model requests** with synthetic data. It consumes inference quota and may incur charges. Set `CLIPROXYAPI_API_KEY` and optionally `CLIPROXYAPI_BASE_URL` (loopback only; default `http://127.0.0.1:8317/v1`). Without `--live` it makes no requests. Tests use a mock transport.

Each group uses a new key and prefix, repeats the baseline request, appends a developer notice and optionally a final `additional_tools` item, then appends assistant output and a short user message twice. The control adds only the notice. Input items are never reordered or replaced. Read `input_tokens` and `input_tokens_details.cached_tokens` from actual responses. The raw gap is `min(previous input, current input) − current cached_tokens`; it can be negative and is not a bill.

One run on 2026-12-27, CLIProxyAPI `/v1/responses`, `gpt-6.3-astra`, low effort, non-streaming. Each baseline was 4,981 input tokens. Both the repeat and the update read 4,978 tokens in every group.

| Added tools | Input increase including notice | First follow-up cache read | First gap | Second gap |
|---:|---:|---:|---:|---:|
| 0 | 17 | 4,978 | 20 | 3 |
| 1 | 365 | 4,978 | 368 | 3 |
| 16 | 4,038 | 4,978 | 4,041 | 3 |
| 96 | 23,567 | 4,978 | 23,570 | 3 |

The first follow-up reused the baseline but not the trailing update, even for the notice alone. Relative to control the additional gap equaled the added tool tokens (348, 4,021 and 23,550). The second follow-up reused the expanded prefix. This supports limiting unnecessary additions, not a particular size threshold. The probe varies tool count with size, uses a shorter prefix than the incident and does not establish a provider-internal mechanism or a guarantee for other routes. The 4,096 estimate is a policy choice, not a cache boundary.
