# Pi 1.12.0 compatibility and validation

Target: **`@earendil-works/pi-coding-agent@1.12.0`** and matching `pi-ai`, `pi-agent-core`, `pi-tui`, `pi-mcp`, `pi-codemode`, `pi-telemetry` and `pi-schema`. Since [Pi 1.10.0](pi-1.10.0.md), the releases were [1.11.0](https://github.com/earendil-works/pi/releases/tag/v1.11.0) (2026-12-21) and [1.12.0](https://github.com/earendil-works/pi/releases/tag/v1.12.0) (2026-12-25). Checked the GitHub notes against the installed `CHANGELOG.md`, `pi-mcp/CHANGELOG.md`, the SDK declarations and the changes in `docs/extensions.md`, `sdk.md`, `models.md` and `custom-provider.md`.

## Changes that affect this repository

| Upstream change | Consequence and verification |
|---|---|
| **1.11.0:** editor `@` completion inserts the path without a marker. File tools now preserve a leading `@` and Unicode spaces. | Orche's anchored `read` and `edit` replaced Pi's but stripped `@`, unlike Pi's `write` and the image branch of `read`. `resolveWorkspacePath` now preserves it, including for AST tools and diagnostics. With both `@note.txt` and `note.txt`, reading and editing the first leaves the second alone. The custom anchored tools still use the supplied spelling, not Pi's private alternate-spelling helpers. |
| **1.11.0:** `find` probes alternate spellings if custom `exists` returns false. An existing entry, even a dangling link, wins. | Orche's `find` used `access` and treated every error as absence. Now `lstat` returns false only for `ENOENT`. A dangling `my　dir` (U+3000) must not make a search return files from `my dir` (ASCII space). |
| Literal paths in image references, pastes and destinations | Images previously removed `@` from all three. `@shot.png` now selects that entry even if `shot.png` exists. Keep the documented `@path` input shortcut only when the literal entry is missing. Output `@art.png` never overwrites `art.png`. This does not change Pi's CLI attachment syntax. |
| **1.11.0:** optional `ToolDefinition.directCallError` and agent-core `missingToolError`; codemode explains how to call script-only tools. The `read` image note includes the path. | No local parser depends on the old error or note. Browser, CodeGraph and pi-gui use Pi's MCP exposure; Orche delegates image reads to Pi and keeps its `outputSchema`. The root tool-surface, MCP, lifecycle and prompt checks exercise the bundled extensions. |
| `ModelRuntime.dispose()` retires replaced runtimes and waits for credential writes. | The root `createAgentSessionRuntime` factory consistently shares one model runtime, never rotates back to a retired one. Orche creates worker sessions via `createAgentSession` and delegates inherited provider requests to the host. No new per-session disposal of a shared runtime. |
| Typed image/classifier entries and overrides in `models.json`, provider API lists, model override header precedence and catalog/auth fixes. | Images already resolves `getModelOfType("image", …)`; Orche queries catalogs by type. CLIProxyAPI's registration, overlay, discovery and loopback streaming pass with the locked provider **0.16.49**. No new runtime dependency or provider configuration is needed. |
| TUI: editor completion and undo, cached rendering and scroll anchors, Markdown file links, theme changes. | Workbench's real Pi editor and session checks cover its completion wrapper and discovery. Images and pi-commit pass their rendering suites. No extension needs to change Pi's rendering internals. |
| **1.12.0:** `semver` 7.8.6 fixes a version-range ReDoS; corrected elapsed time in a bash timeout diagnostic. | The locks take Pi's exact `semver` 7.8.6 and `minimatch` 11.0.13 (npm also resolves `@isaacs/nonrecursive-glob-match` 1.1.13). Orche's bash wrapper does not parse the corrected duration. |

No migration needed for provider-specific model additions, Radius defaults/billing and MCP copy, Google sign-in wording, Windows shell lookup, OAuth callback UI, Git SSH prompting or pi-mcp's optional OAuth `fetch` injection. The extensions do not select these defaults or implement these flows.

## Files and dependency policy

- `browser`, `cliproxyapi`, `codegraph`, `images`, `orche`, `pi-commit`, `pi-gui` and `session-bus`: exact Pi **devDependencies** and `package-lock.json` (`pi-commit`: `bun.lock`). Host-provided peers remain `*`; runtime dependencies, root lock and package versions are unchanged. CLIProxyAPI used `--legacy-peer-deps`. CodeGraph's unrelated transitive versions were retained and the lock checked with `npm ci`.
- `scripts/pi-versions.mjs`, `scripts/pi-harness.mjs`, `scripts/pi-compat.mjs`, `scripts/verify-install.mjs` and `pi-workbench/tests/pi-host.mjs`: exact target 1.12.0. No Pi dependency added to Workbench or any other JS package.
- Orche: `src/tools/{anchors,find}.ts`, `test/tools/{edit,find-gitignore}.test.ts`. Images: `src/{tool,paste}.ts`, `test/{tool,paste}.test.ts`. All four new cases failed before the fixes; the four affected test files then passed (15 Orche, 30 Images).
- Root and package READMEs, root and CLIProxyAPI changelogs. The CLIProxyAPI README now names the version already in its manifest and lock.

## Reproduce the checks

```sh
export OMP_PI_DIR=/home/arthur/.bun/install/global/node_modules/@earendil-works/pi-coding-agent
export OMP_PI_VERSION=1.12.0
npm test
OMP_COMPAT_LOG_DIR=/path/to/short/scratch npm run test:compat
OMP_INSTALL_NPM_CACHE=/path/to/populated/npm-cache OMP_INSTALL_TEST_DIR=/path/to/scratch npm run test:install
```

Use a fresh short scratch directory for sockets. See [offline cache preparation](pi-1.5.0.md#reproduce-the-checks); refresh stale registry metadata for pi-commit's unlocked npm resolution on a scratch copy with `--prefer-online` before the offline check.

### Recorded results (2026-12-27)

Linux x64, Node 24.21.0, npm 11.19.0, Bun 1.4.2. The candidate package directory above supplied the real host; test sessions used isolated agent data and faux models or loopback services. The preflight printed 20 package-local resolutions. `scripts/command-completions.test.mjs` loads all 15 manifest extensions, checks the loader error list and asserts command registrations. The host line was:

```text
Pi under test: /home/arthur/.bun/install/global/node_modules/@earendil-works/pi-coding-agent (pi-coding-agent 1.12.0); pi-ai 1.12.0 at /home/arthur/.bun/install/global/node_modules/@earendil-works/pi-ai; pi-tui 1.12.0 at /home/arthur/.bun/install/global/node_modules/@earendil-works/pi-tui
```

- Baseline: root passed; `test:compat` failed before any suite at `test:compat is the mandatory 1.10.0 gate` (`1.12.0 !== 1.10.0`).
- Root `npm test`: 81/81. Workbench and pi-skillcache `npm run check` passed; pi-tmp `npm test` passed 14/14.
- `npm run test:compat`: **20/22 commands passed, exit 1**. All eight `npm run typecheck` commands passed. Test counts (passed; skips and failures noted): root 81, Orche 3603 (16 skipped, 4 failed), browser 539 (4 skipped), pi-gui 113 (1 skipped), pi-commit 223, session-bus 336 including real CLI RPC smoke, images 146 (1 skipped), CodeGraph 40 with CLI 1.6.2, CLIProxyAPI 75, Workbench 101, pi-skillcache 17, pi-eval-loop 381 (6 skipped, 3 failed). Workbench's `test:pi-session` and `test:pi-editor` passed, each verifying all three host packages at 1.12.0. A negative check with `OMP_PI_VERSION=1.10.0` rejected the old host as expected.
- `npm run test:install`: production-only offline install and clean reinstall passed (7 real-host test files, 19/19 tests per stage, source identity preserved, no bundled development SDK).
- Additional offline SDK probe (`node --import tsx` in Orche): declared a chat, image and classifier model all named `fixture/shared` in a temporary `models.json` with separate image/classifier name overrides. `InheritedProviders.sync` returned the three distinct names and APIs by type, matching the host. Both isolated runtimes were disposed.
- Orche fixture failures: `test/experiments/bottleneck.test.ts` (3) and `delivery-variant.test.ts` (1) require ignored local files under `results/{delivery-validation,quality-validation,mdsd-ab}`. A separate archive of unchanged Orche HEAD with its 1.10.0 lock reproduced the same four `ENOENT` errors (10 passed, 4 failed). No experiment inputs or expectations changed.
- **Handoff (eval-loop):** two `ctrl-confirm-4.test.mjs` cases cannot find the historical `ctrl-confirm-2-holdout` directory. `review-policy.test.mjs` fails the reviewer sandbox's positive visibility control, also recorded in the 1.10.0 run. No change to the evaluator, its data or its tests.

Not verified: real model requests, live OAuth, actual desktop/browser engines, Windows, older Pi hosts or a remote update with published submodule pointers.
