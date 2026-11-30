---
title: Core Concepts
description: How environments, tabs, control states, node workflows and event streams fit together in BrowserPilot.
---

# Core Concepts

Everything in BrowserPilot revolves around five distinct objects:

| Object | What it is | Where it lives | Lifecycle |
| --- | --- | --- | --- |
| **Environment (`env-...`)** | Isolated login store + network config + one window | `envs.json` & `profiles/<env-id>/` | Kept across window closes; wiped only by `env_delete` |
| **Tab (`tab-...`)** | One web page or built-in view inside a window | Window memory (snapshotted to `sessions.json` on close) | Globally unique id, never reused after close |
| **Tool Call (Step)** | One synchronous MCP / SDK / CLI invocation | Ephemeral; failures attach an `errorShot` | Single request-response |
| **Workflow** | Reusable directed graph built from 22 node types | JSON files under `workflows/` | Recorded, edited visually, exported or shared |
| **Run** | Auditable record of one `workflow_run` execution | `runs.json` (latest 200) & `runs/` | Captures status, stopping node, outputs, CSVs and error screenshot |

## 1. Environments: Login & Network Isolation

Each environment maps to a dedicated Chromium persistent partition with its own cookies, localStorage, SQLite history (`history.db`), bookmarks, saved credentials and network rules (`network.json`).

- **One window per environment**: all tabs in that window share logins. Need multiple accounts on the same site? Create one environment per account (`env_create`).
- **Live per-environment proxy & fingerprint**: `network_set` configures `direct` / `fixed` (HTTP, SOCKS) / `pac` proxies plus `userAgent`, `acceptLanguages`, `timezone`, `locale` and `webrtcPolicy` per environment immediately without restarting.
- **Closing keeps logins**: closing a window (`env_close`) preserves every cookie; only `env_delete` removes the profile directory (`env-default` cannot be deleted).

## 2. Control States: Traffic Rules for Co-Driving

Because a human and an agent share the same live tab, every tab has an explicit control state:

| State | Visual Indicator | Behavior |
| --- | --- | --- |
| `agent` | Semi-transparent overlay + **Take over** button | Agent or script is driving; clicking **Take over** switches immediately to `shared` |
| `handoff` | Overlay lifted, top prompt banner shown | Triggered by `page_handoff` or a Handoff node for 2FA, QR codes or checkout confirmation; re-locks once the next target appears (up to 10 min) |
| `shared` | No overlay | Human and automation act together without pausing; call `page_unlock` when finished |

## 3. Strict Locators & Sequenced Event Streams

- **Strict single-match rule**: `page_click`, `page_type` and `page_select` require **exactly one** matched element. Zero or multiple matches fail explicitly with match counts instead of guessing the first node.
- **Zero-drop event stream (`events_wait`)**: every tool response carries an incrementing sequence number `seq`. Pass `since: seq` to `events_wait` (or use `page.on` / `waitForResponse` in the SDKs) to capture every network response, navigation, console error and download triggered by an action.

## 4. Workflows: Explore Once, Replay with Zero Tokens

Let an LLM explore a new task step-by-step first, then lock it down:

1. **Record (`workflow_record`)**: wrap a working tool sequence with `action: "start"` and `action: "stop"` to save it directly as a workflow graph.
2. **Compose visually or via JSON**: connect 22 node types (Start, End, Branch, Loop, Open, Click, Fill, Select, Key, Scroll, Swipe, Stroke, Upload, Wait, Extract, CSV Export, Page Script, Sandboxed Code, Raw CDP, HTTP Request, Download, Handoff, Geetest Captcha).

`workflow_run` and `workflow_batch` execute the graph inside the main process with **zero LLM round-trips** and full run logging.

## Next Steps

- Automate from code: [Python / TypeScript / Go SDK](/en/guide/sdk)
- Try end-to-end examples: [Copyable Recipes](/en/guide/recipes)
