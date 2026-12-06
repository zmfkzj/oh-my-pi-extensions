# Pi 1.8.0 compatibility and validation

Target: **`@earendil-works/pi-coding-agent@1.8.0`** (released 2026-12-03) with the matching `pi-ai`, `pi-agent-core`, `pi-tui`, `pi-mcp`, `pi-codemode`, `pi-telemetry` and `pi-schema` 1.8.0 packages. The previous target was 1.7.0; there was no release in between. Sources: the [v1.8.0](https://github.com/earendil-works/pi/releases/tag/v1.8.0) release (same text as the installed package's `CHANGELOG.md`), the `pi-mcp`/`pi-schema` changelogs, and the public declarations (`dist/**/*.d.ts` of pi-coding-agent, pi-ai, pi-agent-core, pi-tui, pi-mcp, pi-codemode, pi-schema, pi-telemetry) compared with the 1.7.0 packages, plus pi-coding-agent's `SessionManager` implementation and pi-ai's OpenRouter image catalog. The earlier record is [Pi 1.7.0](pi-1.7.0.md).

## What changed in Pi and what it means here

### Changes that affect this repository

None of these needed a source, test or script change: all eight typechecks and every package suite pass on 1.8.0 unchanged. They change host behaviour that packages here rely on, so they are listed with the check that covers them.

| Pi 1.8.0 change (upstream) | Effect on this repository |
|---|---|
| **Breaking:** `SessionManager.open(path)` without `sessionDir` creates `/new`, `/fork` and `/clone` sessions in the default directory of the session's cwd, not the opened file's folder; `usesDefaultSessionDir()` now says whether a custom directory was given; new `getCustomSessionDir()`. Opening a session no longer creates its directory (it is created with the first session file). | orche's worker sessions (`orche/src/pi/session-factory.ts`, `SessionManager.open(target, dir, cwd)`) and browser's `test/restore.test.ts` pass the directory explicitly, so they keep their location. orche gives workers the main session's `getSessionDir()` (`orche/src/extension/index.ts`); for a main session opened with `pi --session <path>` outside the session store that is now the cwd's default directory, as for Pi's own `/new`. `concurrent-sessions.ts` derives the scan root from the directory name and works for both. Workbench's `tests/pi-session.mjs` reopens a file without a directory only to read it back. orche, browser and Workbench session suites pass. |
| **Breaking:** OpenRouter's chat-completions image API is renamed `openrouter-images` → `openrouter-chat-images`; `openrouter-images` now means `POST /images`. Image models saved by 1.7.0 are migrated on load; custom `models.json` entries must be renamed by hand. | images resolves OpenRouter models through pi-ai's image registry and never names the API; the built-in `google/gemini-2.5-flash-image` is now `openrouter-chat-images`. images' `test/models.test.ts` "uses a built-in OpenRouter image model …" still asserts the chat-completions endpoint, the bearer key and the `imageOutput` cost, and passes. Users who declared an OpenRouter chat image model in their own Pi `models.json` with `"api": "openrouter-images"` must switch it to `openrouter-chat-images` (a Pi configuration, not this repository's). |
| MCP `2026-07-28` (stateless revision): Pi still sends `initialize` first and switches only for servers that reject it; optional `"protocol"` field; `mcp.json` schema; `McpStdioServerConfig`/`McpHttpServerConfig`/`McpServerConfig` are now derived from the published config schema (`MCP_EXPOSURES`, exposure aliases). `cross-spawn` 7.1.2 (Windows quoting of `command`). | browser, pi-gui and codegraph use Pi's built-in MCP through `mcp.json` with servers that accept `initialize`, so nothing changes for them. pi-gui's `src/backend.ts` derives its stdio type from `McpServerConfig` and typechecks against the new schema-derived types. Root `scripts/mcp-lifecycle.test.mjs`, codegraph's `test/pi-mcp.test.ts` and pi-gui's suites pass. Locks: `cross-spawn` 7.0.6 → 7.1.2, `minimatch` 11.0.3 → 11.0.9. |
| SDK: two `prompt()` calls that reach an idle session in the same tick no longer fail with `Agent is already processing a prompt`; the second queues by its `streamingBehavior`. | orche (`src/pi/session-adapter.ts`, `src/specialists/session.ts`, `src/eval/suite.ts`) awaits each `prompt()` before the next, and no package matches that error text. No change; orche's suite passes. |
| `/tree`: `session_before_tree` handlers get the selected user/custom message in `preparation.entriesToSummarize` (`commonAncestorId` is its parent); selecting a user message that is the leaf moves to its parent. `collectEntriesForBranchSummary(…, newLeafId)`. | pi-skillcache only resets its state on `session_before_tree`; Workbench's session check only cancels it. Neither reads `preparation`. Both pass. |

### Changes that do not affect this repository

| Pi 1.8.0 change (upstream) | Why it does not matter here |
|---|---|
| **Breaking:** `getShellConfig()` returns `commandTransport: "env"` for Git Bash/`bash.exe` on Windows (`SHELL_COMMAND_ENV_VAR` = `PI_BASH_COMMAND`). | No package calls `getShellConfig()`; packages that run shell commands use Pi's bash tool or their own `spawn`. Windows only. |
| `pi.appendUsage()` / `UsageRecord`: extensions can record usage the session's messages do not carry (for example a subagent's). | Optional. orche reports worker usage through its own ledger and status; adopting `appendUsage` (for footer totals) would be a feature and needs a guard for older hosts (`*` peers). Possible follow-up, not a compatibility need. |
| pi-tui: `Input.setValue` puts the cursor after a prefilled value, undo fixes, Shift+Backspace/Shift+Delete defaults, `decodePrintableKey`, quote colours in Markdown. | No package subclasses `Input`/`Editor` or overrides these keybindings; Workbench's real-host editor check passes. |
| Terminal loss without SIGHUP now runs the session shutdown (`session_shutdown`) and exits 129; `terminal_lost` crash kind; uncaught `EPIPE`/`EIO` elsewhere are crashes. | Positive for packages: orche, browser, pi-gui, session-bus and codegraph already clean up in `session_shutdown` handlers, which now also run when the terminal disappears. Not exercised in a real terminal here. |
| Codemode: OpenRouter `POST /images` models, decision models (Baseten, OpenCode), `models.classify()`/`generateImages()` pass the session id, `tools`/`console` redeclaration fix. | No package uses codemode `models.*`; images uses its own tool and the registry (above). |
| llama.cpp `/model` unloaded models and `context_length`, `opencode` default model `kimi-k3.1-pro`, `pi auth print-*` fixes, second `/login` state fix, retry of Google `MALFORMED_RESPONSE`/Bedrock throttling/`upstream SSE stream failed`, DeepSeek/Groq/Gemini signature fixes, OpenAI Codex WebSocket history, OpenRouter reasoning details (`parseOpenAIReasoningDetail`), WSL detection (`isWSL(platform, env)`), GNU screen colours, HTML export `$`, `@` autocomplete, skills no longer kept in memory, `minimatch` pattern limit. | No package depends on these providers, defaults or internals (`isWSL` and the OpenRouter reasoning helpers are not imported). Requests go through Pi's provider code. |
| pi-agent-core, pi-codemode, pi-schema and pi-telemetry: version bump only (no declaration changes). | — |

## Changes

- The eight TypeScript packages pin their Pi **development** dependencies and locks to 1.8.0 (`pi-commit`: `bun.lock`, via `bun install`). `package.json` files keep their formatting (only the version strings change). With them the locks follow pi-coding-agent/pi-mcp 1.8.0's pinned dependencies: `cross-spawn` 7.0.6 → 7.1.2 and `minimatch` 11.0.3 → 11.0.9; in `codegraph`, where the AWS SDK is hoisted, npm also re-resolved its AWS SDK/Smithy siblings, `@babel/runtime` 7.29.16 → 7.29.17 and `@anthropic-ai/sdk`'s `standardwebhooks` 1.3.0 → 1.4.2 within their ranges (as in 1.7.0). CLIProxyAPI's lock was updated with `--legacy-peer-deps` as before; its `pi-cliproxyapi-provider` stays at the locked 0.16.32. Host-provided `*` peers and runtime dependencies are unchanged. Not pinned (no Pi development dependency, none added): `pi-workbench`, `pi-skillcache`, `pi-tmp`, `pi-eval-loop` and the root manifest/lock.
- Gates: `scripts/pi-harness.mjs`, `scripts/pi-versions.mjs`, `scripts/pi-compat.mjs`, `scripts/verify-install.mjs` and `pi-workbench/tests/pi-host.mjs` default to 1.8.0.
- Code and tests: none. No extension source, type or test needed a change.
- Docs: root README and CHANGELOG, `browser/README.md` (development baseline and the resume/reload range now through 1.8.0), `cliproxyapi/README.md` and `cliproxyapi/CHANGELOG.md` (verified with Pi 1.8.0 and the locked provider 0.16.32; the README still named 0.16.27).
- Other package changelogs are not edited, as in the earlier migrations; this record and the root `CHANGELOG.md` describe the package changes.

## Reproduce the checks

Same as [1.4.0](pi-1.4.0.md#reproduce-the-checks) with a 1.8.0 package directory:

```sh
export OMP_PI_DIR=/path/to/node_modules/@earendil-works/pi-coding-agent   # 1.8.0, with pi-ai/pi-tui 1.8.0 beside it
export OMP_PI_VERSION=1.8.0
export OMP_COMPAT_LOG_DIR=/path/to/scratch/pi180-results
npm run test:compat      # 22 commands
OMP_INSTALL_NPM_CACHE=/path/to/populated/npm-cache OMP_INSTALL_TEST_DIR=/path/to/scratch npm run test:install
```

The notes of [1.5.0](pi-1.5.0.md#reproduce-the-checks) on filling the offline npm cache for `test:install` and on scratch path length still apply: under a scratch directory of about 100 characters, pi-gui's `test/portal-activation.test.ts` (D-Bus socket under `TMPDIR`) and orche's `test/experiments/handoff-audit.test.ts` (tsx's IPC socket `<TMPDIR>/tsx-1000/<pid>.pipe`) exceed the Unix socket path limit.

### Recorded results (2026-12-06)

Linux x64, Node 24.21.0, npm 11.19.0; host = the isolated candidate install `~/.bun/install/global/node_modules/@earendil-works/pi-coding-agent` 1.8.0 (`pi-ai`/`pi-tui` 1.8.0 beside it). Isolated HOME/agent data, no credentials, no paid or live model request. Every check printed `Pi under test: …/pi-coding-agent (pi-coding-agent 1.8.0); pi-ai 1.8.0 …; pi-tui 1.8.0 …`, the preflight resolved every package-local SDK at 1.8.0 (20 lines), and Workbench's host checks printed `Workbench host check: pi-coding-agent@1.8.0` (and `pi-ai`/`pi-tui` 1.8.0) from the same install.

| Check | Result |
|---|---|
| Before the migration, 1.8.0 | `npm test` passed (its `pretest` still checked the 1.7.0 package pins); `npm run test:compat` stopped at its first assertion (`test:compat is the mandatory 1.7.0 gate`), before any package suite ran. |
| Package checks after the pin change | All eight typechecks pass without changes. |
| `npm test` (root), with and without `OMP_PI_DIR`/`OMP_PI_VERSION=1.8.0` | 76/76 both times (the default run also finds the 1.8.0 candidate install), including `command-completions` (every bundled extension loaded from the manifest in a real Pi session). |
| `npm run test:compat` | 19/22 commands passed. Root 76/76; browser 537 (4 skipped: no real obscura/Chrome E2E); pi-commit 223; session-bus 336; images 141 (1 live test skipped); codegraph 39; cliproxyapi 55; Workbench 94 plus both real-host session/editor checks; pi-skillcache 17; all eight typechecks. Failed, none from Pi: orche 3534/3543 (8 skipped), only `handoff-audit` (`listen EINVAL` on the tsx pipe under the long scratch path); pi-gui 105/109 (1 skipped), the three `portal-activation` cases (`timed out waiting for the private bus socket`); pi-eval-loop 380/385 (3 skipped): `explore-runtime` (`runtime start failed: … runtime supervisor not running`, in its own isolated gateway runtime `src/isolated-runtime.mjs`, which loads no Pi; it fails the same way with a short `TMPDIR`) and `review-policy` "reviewer sandbox … positive controls visible" (also failed in the 1.7.0 and 1.6.0 runs on this host). Both are eval-loop-owned and reported to its maintainers. |
| Those orche and pi-gui cases separately | With a short `/proc/<pid>/fd/<n>` `TMPDIR` alias of the scratch directory: `orche/test/experiments/handoff-audit.test.ts` 4/4, `pi-gui/test/portal-activation.test.ts` 5/5. |
| Workbench `npm run check`, pi-skillcache `npm run check`, pi-tmp `npm test` | Passed (pi-tmp 14/14). |
| `npm run test:install` | Passed: current-tree artifact, `npm ci --omit=dev --legacy-peer-deps --offline` with bootstrap, no bundled development SDK, 7 real-host test files, then clean reinstall and the same checks (offline cache filled as described in 1.5.0). |

Not verified: real model behaviour, live OAuth/cloud authentication, a real MCP server on the `2026-07-28` revision, a real desktop or browser engine, Kitty/iTerm2 image rendering in a real terminal, OpenRouter's live chat image endpoint, terminal-loss shutdown in a real terminal, Windows (`getShellConfig()` env transport), an older-host smoke run, and a remote `pi update` of the umbrella (submodule changes are uncommitted, so no gitlink can point at them yet).
