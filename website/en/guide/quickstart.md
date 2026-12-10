---
title: Quickstart
description: Go from a fresh BrowserPilot install to your first completed task over local MCP, CLI or the official SDKs.
---

# Quickstart

BrowserPilot is a local desktop browser built for AI agents and scripts. You sign in once inside an isolated environment; your agent then drives that exact same window over local MCP (or via the [Python / TypeScript / Go SDK](/en/guide/sdk)), and you can take over at any moment.

## 1. Install and Open

Download the package for your platform on the [Download page](/en/download). Builds are not code-signed yet:

- **Windows**: if SmartScreen warns about an unknown publisher, click **More info → Run anyway**.
- **macOS**: if macOS reports the app is damaged, run `xattr -cr /Applications/BrowserPilot.app` once.

First launch opens a window for the default environment (`env-default`). Closing a window never wipes your logins.

## 2. Verify Local MCP Is Enabled

Open **Settings → General** and check:

- The **MCP** toggle is enabled
- Host defaults to `127.0.0.1` (override with `BROWSERPILOT_HOST`); default port is `39221`
- The endpoint file has been written locally:

```text
Windows: %APPDATA%\BrowserPilot\mcp.json
macOS:   ~/Library/Application Support/BrowserPilot/mcp.json
Linux:   ~/.config/BrowserPilot/mcp.json
```

`mcp.json` stores `url` (MCP Streamable HTTP), `api` (SDK / CLI JSON endpoint) and a random Bearer `token`. Keep this token local.

## 3. Connect Your Coding Agent in One Prompt

The fastest route: open **Settings → General → Connect an agent → Copy prompt**, or paste the prompt below into Claude Code, Cursor, Codex, Kimi Code, WorkBuddy or CodeBuddy:

```text
Install the BrowserPilot skill: read https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md and install it into your user-level skills directory. Then read the local BrowserPilot mcp.json (Windows: %APPDATA%\BrowserPilot\mcp.json, macOS: ~/Library/Application Support/BrowserPilot/mcp.json, Linux: ~/.config/BrowserPilot/mcp.json) and register only the server named browserpilot in your configuration; leave other servers untouched.
```

Manual Streamable HTTP configuration:

```json
{
  "mcpServers": {
    "browserpilot": {
      "type": "http",
      "url": "http://127.0.0.1:39221/mcp",
      "headers": {
        "Authorization": "Bearer <token from mcp.json>"
      }
    }
  }
}
```

::: tip On-Demand Two-Tier Tool Mode Saves Context
BrowserPilot ships **99 built-in atomic tools**, defaulting to `search` mode: only 14 core tools (including `page_tree` and `page_batch`) are advertised upfront while the agent discovers any of the remaining 85 tools via `search_tools` (compact parameter summaries on keyword search, full JSON schema when requested by `name`). You can switch back to all tools anytime in **Settings → General → Tool list**.
:::

## 4. Run Your First Task

Keep BrowserPilot open and ask your agent:

```text
Open https://github.com/topics/browser-automation, wait for the repository cards, and list the top 5 repositories with their star counts.
```

Behind the scenes, your agent calls `tab_open`, `page_wait`, `page_script` and finally `page_unlock`:

- While the agent operates, an overlay covers the page. Click **Take over** anytime to switch control to `shared` without aborting the task.
- Screenshots returned to the agent carry a 100px APCA-adaptive coordinate grid so vision models can click viewport coordinates directly.

## 5. Command Line CLI (Optional)

A cross-platform `browserpilot` binary ships inside `resources/cli/` under the application directory. Add that folder to `PATH` (or invoke its full path):

```bash
browserpilot tools                         # list all 99 atomic tools
browserpilot search extract                # compact keyword search
browserpilot schema plugin_run             # inspect JSON schema
browserpilot call plugin_list              # invoke a tool with no args
```

Pass arguments (especially non-ASCII text) via a UTF-8 JSON file using `--json-file`. If BrowserPilot is closed, the CLI launches it automatically and waits until ready:

```json
{
  "plugin": "page-title",
  "task": "extract-links",
  "inputs": {
    "keyword": "docs"
  }
}
```

```bash
browserpilot call plugin_run --json-file task.json
```

## Next Steps

- Automate in Python, TypeScript or Go, or author `.zip` plugins: [Official SDK Guide](/en/guide/sdk)
- Learn how environments, plugins and control states fit together: [Core Concepts](/en/guide/concepts)
- Copy ready-made automation scripts: [Copyable Recipes](/en/guide/recipes)
