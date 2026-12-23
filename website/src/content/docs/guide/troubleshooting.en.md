---
icon: Wrench
title: Troubleshooting & Local Data
description: Solutions for multiple selector matches, cross-origin iframes, MCP 401 errors, on-demand tool lookup, and a complete map of local data files.
---

Most tool errors can be diagnosed directly from the returned message and its attached `errorShot` screenshot. For plugin task runs, open the **Runs** view to inspect the failing step, print logs and failure screenshot.

## 1. Locators & Page Scripts

### "Matched N elements"

`page_click`, `page_type` and `page_select` require **exactly one** match so BrowserPilot never clicks the wrong button silently.

- Call `page_query` first to inspect each candidate's `index`, visible text and bounding `rect`.
- Narrow the target with `within` (supports `:has-text("...")`), pass `index` (0-based), or target by `role` + `name` / `label`.

### Timeouts, Shadow DOM & Cross-Origin iframes

- Pass `pierce: true` to search open Shadow DOM and same-origin iframes, with automatic fallback to cross-origin iframes (OOPIFs).
- To target a specific cross-origin iframe directly, pass `frame` (a URL substring of that `<iframe>`) or use `page.frameLocator(...)` in the SDKs.
- If an element is covered by a sticky header or modal ad, run `page_overlay { "action": "dismiss" }` or `page_scroll` first.

### `page_script` Syntax Errors

`page_script` evaluates a **JavaScript expression**, not a bare function body:

- Invalid: `return { title: document.title }`
- Valid: `(() => ({ title: document.title }))()`

## 2. MCP, SDK & CLI Connectivity

### Why does my agent only see 14 tools?

BrowserPilot defaults to **on-demand (`search`)** mode so 99 schemas do not bloat your model's context window. Have the agent call `search_tools` (e.g. `{"query": "cookie"}` for compact signatures, then `{"name": "cookie_set"}` for the full schema), or switch **Settings → General → Tool list** to **Full**.

### `401 Unauthorized` or Connection Refused

1. Confirm BrowserPilot is running and **Settings → General → MCP** is enabled.
2. Read the current `url`, `api` and `token` from `mcp.json` (changing the port rewrites this file).
3. Ensure `127.0.0.1` bypasses any global HTTP proxy (the official CLI and SDKs bypass loopback proxies automatically).

### Non-ASCII Arguments in CLI

Always place non-ASCII or nested JSON arguments in a UTF-8 file and invoke `browserpilot call <tool> --json-file args.json` instead of inline shell quoting.

## 3. Where Local Data Lives

All state stays inside your OS user data folder (`%APPDATA%\BrowserPilot` on Windows, `~/Library/Application Support/BrowserPilot` on macOS, `~/.config/BrowserPilot` on Linux):

| Data | Relative Path |
| --- | --- |
| MCP / API endpoint & token | `mcp.json` |
| Environments, tab groups, settings | `envs.json`, `groups.json`, `settings.json` |
| Installed `.zip` plugins, persistent data & runs | `plugins/<slug>/`, `plugin-data/<slug>/`, `runs.db`, `runs/` |
| Per-environment SQLite history & proxy config | `profiles/<env-id>/browserpilot/` (`history.db`, `network.json`) |
| Per-environment Chromium cookie partition | `Partitions/<env-id>/` |
| Viewport screenshots & CSV exports | `screenshots/`, `exports/` |
| Managed ffmpeg binary | `tools/` |
| Page downloads, saved media & recordings | System `Downloads` folder by default (configurable via Settings or `download_manage`) |

Copy the entire folder to back up your environments and plugins.
