# Pi 1.10.0 compatibility and validation

Target: **`@earendil-works/pi-coding-agent@1.10.0`** (released 2026-12-11) with the matching `pi-ai`, `pi-agent-core`, `pi-tui`, `pi-mcp`, `pi-codemode`, `pi-telemetry` and `pi-schema` 1.10.0 packages. The previous target was 1.8.0, so this record covers **1.9.0** (2026-12-09) and **1.9.1** (2026-12-10) as well. Sources: the [v1.10.0](https://github.com/earendil-works/pi/releases/tag/v1.10.0) release (same text as the installed package's `CHANGELOG.md`), the `pi-mcp` changelog, and the public declarations (`dist/**/*.d.ts` of pi-coding-agent, pi-ai, pi-agent-core, pi-tui, pi-mcp, pi-codemode, pi-schema, pi-telemetry) compared with the 1.8.0 packages, plus pi-coding-agent's codemode tool and system prompt builder. The earlier record is [Pi 1.8.0](pi-1.8.0.md).

## What changed in Pi and what it means here

### Changes that affect this repository

All eight typechecks pass on 1.10.0 without changes. Two orche tests pinned 1.8.0 behaviour (the system prompt's new `model` section) and were fixed; one orche test was added for the codemode breaking change.

| Pi change (upstream) | Effect on this repository |
|---|---|
| **1.9.1:** the system prompt names the model it is sent to in a `model` section (`You are powered by the model <name> (provider: <provider>).`), which follows model switches. **1.10.0** fixes `before_agent_start` (`event.systemPrompt`, `systemPromptOptions`) and `ctx.getSystemPromptOptions()` showing the model of the last reload; new `SystemPromptModel`, `BuildSystemPromptOptions.model`. | Two orche tests failed on 1.10.0: `test/extension/profiles-ultra.test.ts` "one workflow whatever the profile" asserted that workers on different models (`tier-orch/o1`, `strong-orch/s1`) get byte-identical system prompts; it now checks each prompt's `model` section names its own model and compares the rest. `test/pi/length-recovery.test.ts` "the shipped defaults are the benchmark's chosen strategy" compared faux token counts of two strategies whose faux provider ids (`experiments/length-recovery/bench.ts`) carried the strategy and behaviour names, which now reach the prompt (157047 vs 157040 cache-read tokens); the bench now uses a fixed-length random provider id. orche's delegation section, pi-gui's guidance section and Workbench's prompt hook only add or read `systemPromptOptions.sections`/`skills` and do not build a prompt from the options. A worker's prompt now changes when its model changes (as Pi's own does); prompt-cache reuse across a model switch was already lost. |
| **Breaking (1.10.0):** the `codemode` tool's `reachesTools` returns no tools (`() => []`); scripts wait for pending namespaces instead. | orche's read-only window (`guardBusyToolCall`, `orche/src/extension/mode.ts`) blocks tools that declare `reachesTools` at all, not by its result, so codemode stays blocked while a job runs. `orche/test/extension/task-busy.test.ts` now also covers the 1.10.0 shape (`reachesTools: () => []`). Pi's `tool_search` still returns `"all"`. |
| **1.10.0:** `pi.registerPendingNamespace()`/`pi.getPendingNamespaces()`; MCP servers with `codemode`/`deferred` tools are pending namespaces while they connect, listed as connecting in the `codemode` section instead of `mcp_servers`; scripts no longer wait for every server before they start. **1.9.0:** codemode `api()` lookup, shorter description, callable tools and connected MCP servers listed in a `codemode` system prompt section, `codemode.inlineBudget` default 0, case-insensitive tool names. | browser (obscura, `exposure: "codemode"`), pi-gui (`direct`/`deferred`/`codemode`) and codegraph register their servers through Pi's MCP (`registerMcpServer`/`mcp.json`) and do not register late tools from a `tool_call` handler, so they need no pending namespace of their own. Their guidance names the namespace (pi-gui: `mcp__computer_use`), which codemode still accepts. Root `scripts/mcp-lifecycle.test.mjs`, `main-tool-surface.test.mjs`, browser's and codegraph's suites pass. |
| `ExtensionAPI` gains `registerPendingNamespace`/`getPendingNamespaces`; `ToolInfo` (`pi.getAllTools()`) gains `outputSchema`; `ProviderModelConfig` types move to `provider-composer` (re-exported) and gain `rank`, `label`, `samplingParamsByThinkingLevel` and classifier `compat`; pi-ai `Model` gains `rank`/`label`. | Additive. No package implements `ExtensionAPI` as a full object type; cliproxyapi's provider registration and images' model lookups typecheck unchanged. Setting `rank`/`label` for the CLIProxyAPI models would be a feature, not a compatibility need. |
| pi-tui: faster rendering (unchanged rows above the screen reuse the last frame), `SEGMENT_RESET` at the end of every line, `fuzzyFilter(…, getPenalty?)`; non-ASCII width/wrap fast paths. | No package subclasses `TUI` or overrides `prepareTextLine`; pi-commit's and images' TUI tests and Workbench's real-host editor check pass. |

### Changes that do not affect this repository

| Pi change (upstream) | Why it does not matter here |
|---|---|
| GPT-6.3 Astra, Google AI Ultra plan sign-in (`google-ai-ultra`, `google-interactions` API), Radius memberships and default model, llama.cpp labels/ranks/thinking levels, Qwen Token Plan thinking fixes. | No package depends on these providers or defaults. Requests go through Pi's provider code. |
| Exported session header counts all usage; `pi update` keeps a Bun shebang and skips unused `autoload: false` project copies; invalid `keybindings.json` warns; AGENTS.md and symlinked extensions loaded once; cache-miss notice fix. | Host behaviour only; the umbrella manifest has no symlinked extension entries and the packages do not read export headers. |
| pi-mcp: `StdioTransport` close deadline and process-group/tree cleanup, `isMcpInputSchemaDeclarable`, `McpContent` title, `mcpServerSummary` heading filter, OAuth callback 400. | Positive for browser, pi-gui and codegraph (stdio servers no longer outlive Pi or hang `/reload`); none calls these helpers directly. |
| pi-agent-core, pi-schema and pi-telemetry: version bump only (no declaration changes). | — |

## Changes

- The eight TypeScript packages pin their Pi **development** dependencies and locks to 1.10.0 (`pi-commit`: `bun.lock`, via `bun add --exact`). `package.json` files keep their formatting (only the version strings change). Locks change only in `@earendil-works/*` entries, except `codegraph`, where npm re-resolved the hoisted AWS SDK/Smithy siblings, `@babel/runtime` 7.29.17 → 7.29.19 and `ws` 8.23.1 → 8.23.2 within their ranges (as in 1.7.0 and 1.8.0). CLIProxyAPI's lock was updated with `--legacy-peer-deps` as before; its `pi-cliproxyapi-provider` stays at the locked 0.16.38. Host-provided `*` peers and runtime dependencies are unchanged. Not pinned (no Pi development dependency, none added): `pi-workbench`, `pi-skillcache`, `pi-tmp`, `pi-eval-loop` and the root manifest/lock.
- Gates: `scripts/pi-harness.mjs`, `scripts/pi-versions.mjs`, `scripts/pi-compat.mjs`, `scripts/verify-install.mjs` and `pi-workbench/tests/pi-host.mjs` default to 1.10.0.
- Code and tests (orche): `experiments/length-recovery/bench.ts` (fixed-length faux provider id), `test/extension/profiles-ultra.test.ts` (per-model `model` section), `test/extension/task-busy.test.ts` (codemode `reachesTools: () => []` stays blocked). No extension source changed.
- Docs: root README and CHANGELOG, `browser/README.md` (development baseline and the resume/reload range now through 1.10.0), `cliproxyapi/README.md` and `cliproxyapi/CHANGELOG.md` (verified with Pi 1.10.0 and the locked provider 0.16.38; the README still named 0.16.33).
- Other package changelogs are not edited, as in the earlier migrations; this record and the root `CHANGELOG.md` describe the package changes.

## Reproduce the checks

Same as [1.4.0](pi-1.4.0.md#reproduce-the-checks) with a 1.10.0 package directory:

```sh
export OMP_PI_DIR=/path/to/node_modules/@earendil-works/pi-coding-agent   # 1.10.0, with pi-ai/pi-tui 1.10.0 beside it
export OMP_PI_VERSION=1.10.0
export OMP_COMPAT_LOG_DIR=/path/to/scratch/pi1100-results
npm run test:compat      # 22 commands
OMP_INSTALL_NPM_CACHE=/path/to/populated/npm-cache OMP_INSTALL_TEST_DIR=/path/to/scratch npm run test:install
```

The notes of [1.5.0](pi-1.5.0.md#reproduce-the-checks) on filling the offline npm cache for `test:install` and on scratch path length still apply. The runs below used short scratch paths (`/var/tmp/omc110b`, `/var/tmp/omi110`), so orche's `handoff-audit` and pi-gui's `portal-activation` sockets fit.

### Recorded results (2026-12-13)

Linux x64, Node 24.21.0, npm 11.19.0; host = the isolated candidate install `~/.bun/install/global/node_modules/@earendil-works/pi-coding-agent` 1.10.0 (`pi-ai`/`pi-tui` 1.10.0 beside it). Isolated HOME/agent data, no credentials, no paid or live model request. Every check printed `Pi under test: …/pi-coding-agent (pi-coding-agent 1.10.0); pi-ai 1.10.0 …; pi-tui 1.10.0 …`, the preflight resolved every package-local SDK at 1.10.0 (20 lines), and Workbench's host checks printed `Workbench host check: pi-coding-agent@1.10.0` (and `pi-ai`/`pi-tui` 1.10.0) from the same install.

| Check | Result |
|---|---|
| Before the migration, 1.10.0 | `npm test` passed (its `pretest` still checked the 1.8.0 package pins); `npm run test:compat` stopped at its first assertion (`test:compat is the mandatory 1.8.0 gate`), before any package suite ran. |
| Package checks after the pin change | All eight typechecks pass without changes. |
| `npm run test:compat`, first run | 20/22. orche 3596/3606 (8 skipped) with the two `model`-section failures above (fixed); pi-eval-loop as below. Everything else passed, pi-gui 110/111 (1 skipped). |
| `npm run test:compat`, final run | 20/22 commands passed. Root 76/76; orche 3598 (8 skipped); browser 537 (4 skipped: no real obscura/Chrome E2E); pi-commit 223; session-bus 336; images 141 (1 live test skipped); codegraph 40; cliproxyapi 55; Workbench 94 plus both real-host session/editor checks; pi-skillcache 17; all eight typechecks. Failed, none from Pi: pi-gui 109/111 (1 skipped), `portal-activation` "KDE portal activation waits for the private Wayland socket" saw the backend's `start` but not yet its `owner` event (a timing race in a test that loads no Pi; it passed in the first run, 5/5 in five isolated reruns and 111/111 in a separate `npm test`); pi-eval-loop 379/385 (5 skipped), `review-policy` "reviewer sandbox … positive controls visible" (also failed in the 1.6.0, 1.7.0 and 1.8.0 runs; eval-loop-owned, reported to its maintainers). |
| `npm test` (root), without `OMP_PI_DIR`/`OMP_PI_VERSION` | 76/76 (the default run finds the 1.10.0 candidate install). |
| Workbench `npm run check`, pi-skillcache `npm run check`, pi-tmp `npm test` | Passed (pi-tmp 14/14). |
| `npm run test:install` | Passed: current-tree artifact, `npm ci --omit=dev --legacy-peer-deps --offline` with bootstrap, no bundled development SDK, 7 real-host test files, then clean reinstall and the same checks (offline cache filled as described in 1.5.0). |

Not verified: real model behaviour (including how models react to the `model` section), live OAuth/cloud authentication, a real slow-connecting MCP server as a pending namespace, a real desktop or browser engine, terminal rendering of long transcripts in a real terminal, Windows, an older-host smoke run, and a remote `pi update` of the umbrella (submodule changes are uncommitted, so no gitlink can point at them yet).
