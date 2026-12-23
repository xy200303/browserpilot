---
icon: Layers
title: Core Concepts
description: How environments, tabs, control states, multi-task .zip plugins and event streams fit together in BrowserPilot.
---

BrowserPilot revolves around five distinct objects:

| Object | What it is | Where it lives | Lifecycle |
| --- | --- | --- | --- |
| **Environment (`env-...`)** | Isolated login store + network config + one window | `envs.json` & `profiles/<env-id>/` | Kept across window closes; wiped only by `env_delete` |
| **Tab (`tab-...`)** | One web page or built-in view inside a window | Window memory (snapshotted to `sessions.json` on close) | Globally unique id, never reused |
| **Tool Call (Step)** | One synchronous MCP / SDK / CLI invocation | Ephemeral; failures attach an `errorShot` | Single request-response |
| **Plugin (`.zip`)** | Multi-task (`tasks[]`), lifecycle-aware TypeScript bundle | Code in `plugins/<slug>/`, data in `plugin-data/<slug>/` | Transactional rollback, `onUninstall`, task-level `matches` & live cancel |
| **Run** | Auditable record of one `plugin_run` task execution | `runs.db` (latest 200) & `runs/` | Stores task name, duration, structured outputs, files, logs & failure shot |

## 1. Environments: Login & Network Isolation

Each environment maps to a dedicated Chromium persistent partition with isolated cookies, localStorage, SQLite history (`history.db`), bookmarks, saved credentials and network rules (`network.json`).

- **One window per environment**: tabs inside the same window share logins. Create separate environments (`env_create`) to run multiple accounts on the same site simultaneously.
- **Live per-environment proxy & fingerprint**: `network_set` updates `direct` / `fixed` (HTTP, SOCKS) / `pac` proxies plus `userAgent`, `acceptLanguages`, `timezone`, `locale` and `webrtcPolicy` per environment without restarting.
- **Closing keeps logins**: closing a window (`env_close`) preserves all cookies; only `env_delete` removes the profile folder (`env-default` cannot be deleted).

## 2. Control States: Traffic Rules for Co-Driving

Because a human and an agent share the same live tab, every tab has an explicit control state:

| State | Visual Indicator | Behavior |
| --- | --- | --- |
| `agent` | Electric-blue guardrail + floating **Take over / Stop** HUD | Agent or plugin is driving; **Take over** switches to `shared`, **Stop** cancels the active run |
| `handoff` | Guardrail lifted, top prompt banner shown | Triggered by `page_handoff` for 2FA, QR scans or checkout review; resumes once completed |
| `shared` | No overlay | Human and automation act together freely; call `page_unlock` when finished |

## 3. 99 Atomic Tools & Sequenced Event Streams

BrowserPilot keeps its core focused on **99 zero-ambiguity atomic primitives** (14 core tools + 85 on-demand tools):

- **Strict single-match rule**: `page_click`, `page_type` and `page_select` require **exactly one** matched element, failing explicitly with match counts instead of guessing the first node.
- **Sequenced event stream (`events_wait`)**: every tool response includes an incrementing sequence number `seq`. Pass `since: seq` to `events_wait` (or use `page.on` / `waitForResponse` in the SDKs) to catch every network response, navigation, console error and download triggered by an action.
- **Background tab execution**: `page_tree`, `page_script`, coordinate clicks and DOM injections run directly on the target `WebContents` without stealing window or tab focus.

## 4. Plugins vs Chrome Extensions

BrowserPilot calls Chrome `.crx` packages **Extensions** and calls its own TypeScript `.zip` automation packages **Plugins**. Let an LLM explore unfamiliar pages once with atomic tools, then compile the flow into a [multi-task `.zip` plugin](/en/guide/plugins) for zero-token replay.
