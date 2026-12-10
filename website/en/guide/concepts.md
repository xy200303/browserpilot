---
title: Core Concepts
description: How environments, tabs, control states, TypeScript .zip plugins and event streams fit together in BrowserPilot.
---

# Core Concepts

Everything in BrowserPilot revolves around five distinct objects:

| Object | What it is | Where it lives | Lifecycle |
| --- | --- | --- | --- |
| **Environment (`env-...`)** | Isolated login store + network config + one window | `envs.json` & `profiles/<env-id>/` | Kept across window closes; wiped only by `env_delete` |
| **Tab (`tab-...`)** | One web page or built-in view inside a window | Window memory (snapshotted to `sessions.json` on close) | Globally unique id, never reused after close |
| **Tool Call (Step)** | One synchronous MCP / SDK / CLI invocation | Ephemeral; failures attach an `errorShot` | Single request-response |
| **Plugin (`.zip`)** | Multi-task (`tasks[]`), lifecycle-aware TypeScript package | Code in `plugins/<slug>/`, data in `plugin-data/<slug>/` | Transactional install/upgrade rollback, `onUninstall`, task-level `matches` & live cancellation |
| **Run** | Auditable record of one `plugin_run` task execution | `runs.db` (latest 200) & `runs/` | Captures plugin & task name, duration, structured outputs, file artifacts, logs & failure shot |

## 1. Environments: Login & Network Isolation

Each environment maps to a dedicated Chromium persistent partition with its own cookies, localStorage, SQLite history (`history.db`), bookmarks, saved credentials and network rules (`network.json`).

- **One window per environment**: all tabs in that window share logins. Need multiple accounts on the same site? Create one environment per account (`env_create`).
- **Live per-environment proxy & fingerprint**: `network_set` configures `direct` / `fixed` (HTTP, SOCKS) / `pac` proxies plus `userAgent`, `acceptLanguages`, `timezone`, `locale` and `webrtcPolicy` per environment immediately without restarting.
- **Closing keeps logins**: closing a window (`env_close`) preserves every cookie; only `env_delete` removes the profile directory (`env-default` cannot be deleted).

## 2. Control States: Traffic Rules for Co-Driving

Because a human and an agent share the same live tab, every tab has an explicit control state:

| State | Visual Indicator | Behavior |
| --- | --- | --- |
| `agent` | Electric-blue frame + floating **Take over / Stop** HUD | Agent or plugin is driving; **Take over** switches to `shared`, **Stop** cancels the active run |
| `handoff` | Overlay lifted, top prompt banner shown | Triggered by `page_handoff` for 2FA, QR codes or checkout confirmation; resumes once finished |
| `shared` | No overlay | Human and automation act together without pausing; call `page_unlock` when finished |

## 3. Pure Atomic Tools & Sequenced Event Streams

BrowserPilot keeps its core strictly focused on **99 zero-ambiguity atomic browser primitives** (14 core tools + 85 on-demand tools):

- **Strict single-match rule**: `page_click`, `page_type` and `page_select` require **exactly one** matched element. Zero or multiple matches fail explicitly with match counts instead of guessing the first node.
- **Zero-drop event stream (`events_wait`)**: every tool response carries an incrementing sequence number `seq`. Pass `since: seq` to `events_wait` (or use `page.on` / `waitForResponse` in the SDKs) to capture every network response, navigation, console error and download triggered by an action.

## 4. Plugins: Explore Once, Ship as a `.zip` with Zero Tokens

BrowserPilot names its automation packages **Plugins** (reserving **Extensions** for Chrome `.crx` extensions). Let an LLM explore a new task step-by-step first, then compile it into a reusable TypeScript `.zip` plugin:

1. **Record into a multi-task TS project (`plugin_record`)**: wrap a working tool sequence with `action: "start"` and `action: "stop"` (`outDir`) to scaffold a ready-to-build `definePlugin` TypeScript directory.
2. **Multi-task suites & full lifecycle**: author plugins with `definePlugin` from `browserpilot-sdk/plugin` (see `examples/plugin-template/`), declaring multiple `tasks` alongside `onInstall`, `onUpgrade`, `onUninstall`, `beforeTask` and `afterTask` hooks plus upgrade-safe persistent storage (`ctx.storage` under `plugin-data/<slug>`).
3. **Task-level `matches` & 4-channel workbench**: declare `matches` URL patterns, `targetMode` (`active-page` / `new-tab` / `pure`) and `params` per task in `manifest.json`; run via `plugin_run` or `plugin_batch` with zero LLM round-trips and full 4-channel result previews.

## Next Steps

- Automate from code or author `.zip` plugins: [Python / TypeScript / Go SDK](/en/guide/sdk)
- Try end-to-end examples: [Copyable Recipes](/en/guide/recipes)
