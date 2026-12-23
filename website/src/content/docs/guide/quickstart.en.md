---
icon: Rocket
title: Quick start
description: Go from a fresh BrowserPilot install to your first completed task over local MCP, CLI or the official SDKs.
---

BrowserPilot is a local desktop browser built for AI agents and scripts. Sign in once inside an isolated environment; your agent then drives that exact same window over local MCP or the [Python / TypeScript / Go SDKs](/en/guide/sdk), and you can take over anytime.

## 1. One-Prompt Full Install via Your Agent (Recommended)

You do not even need to download the installer manually — paste the prompt below into Claude Code, Cursor, Codex, Kimi Code, WorkBuddy or CodeBuddy, and your agent will download and launch the BrowserPilot desktop app for your OS, wire up the CLI, install the skill, and register local MCP automatically:

```text
Install and connect the latest BrowserPilot desktop app end-to-end: 1) If BrowserPilot is not installed yet, query https://api.github.com/repos/xy200303/browserpilot/releases/latest and download the package for this OS (Windows x64: extract BrowserPilot-*-win.zip to %LOCALAPPDATA%\Programs\BrowserPilot and launch BrowserPilot.exe; macOS arm64: extract BrowserPilot-*-arm64-mac.zip to /Applications/BrowserPilot.app, run xattr -cr, and open it; Linux x64: download BrowserPilot-*.AppImage, chmod +x, and launch), then add its resources/cli folder to PATH; 2) Read https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md and install it into your user-level skills directory; 3) Wait for and read local mcp.json (Windows: %APPDATA%\BrowserPilot\mcp.json, macOS: ~/Library/Application Support/BrowserPilot/mcp.json, Linux: ~/.config/BrowserPilot/mcp.json), register only the Streamable HTTP MCP server named browserpilot (with its Bearer token) in your config while leaving other servers untouched, and call env_list to verify.
```

Prefer manual installation? Grab the package for your OS on the [Download page](/en/download) (on Windows SmartScreen click **More info → Run anyway**; on macOS run `xattr -cr /Applications/BrowserPilot.app` once). Closing a window never clears your logins.

## 2. Verify Local MCP & Manual Config

Open **Settings → General** and check:

- The **MCP** toggle is enabled
- Host defaults to `127.0.0.1` (override via `BROWSERPILOT_HOST`); default port is `39221`
- The local endpoint file exists:

```text
Windows: %APPDATA%\BrowserPilot\mcp.json
macOS:   ~/Library/Application Support/BrowserPilot/mcp.json
Linux:   ~/.config/BrowserPilot/mcp.json
```

`mcp.json` stores `url` (MCP Streamable HTTP), `api` (SDK / CLI JSON endpoint) and a random Bearer `token`. Keep this token local.

## 3. Connect Your Coding Agent in One Prompt

Open **Settings → General → Connect an agent → Copy prompt**, or paste the prompt below into Claude Code, Cursor, Codex, Kimi Code, WorkBuddy or CodeBuddy:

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

> **Two-tier on-demand tool lookup**: BrowserPilot ships **99 atomic tools** and defaults to `search` mode. Only 14 core tools (including `page_tree` and `page_batch`) are advertised upfront, while your agent discovers the remaining 85 tools via `search_tools` (compact signatures on keyword search, full JSON schema when queried by `name`). Switch to all tools anytime in **Settings → General → Tool list**.

## 4. Run Your First Task

Keep BrowserPilot open and ask your agent:

```text
Open https://github.com/topics/browser-automation, wait for the repository cards, and list the top 5 repositories with their star counts.
```

Your agent calls `tab_open`, `page_wait`, `page_script` and finally `page_unlock`:

- While the agent acts, an electric-blue guardrail protects the page. Click **Take over** anytime to switch control to `shared` without aborting the session.
- Viewport screenshots carry a 100px APCA-adaptive coordinate grid so vision models can click coordinates directly via `shotId`.

## 5. Command Line CLI (Optional)

A cross-platform `browserpilot` binary ships under `resources/cli/` inside the installation directory:

```bash
browserpilot tools                         # list all 99 atomic tools
browserpilot search extract                # compact keyword search
browserpilot schema plugin_run             # inspect full JSON schema
browserpilot call plugin_list              # invoke a tool with no arguments
```

Pass nested or non-ASCII arguments through a UTF-8 JSON file via `--json-file` (if BrowserPilot is closed, the CLI launches it automatically):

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

- Automate in Python, TypeScript or Go: [Official SDK Guide](/en/guide/sdk)
- Package multi-task, lifecycle-aware `.zip` plugins: [Multi-Task & Lifecycle Plugins](/en/guide/plugins)
- Understand environments, tabs and control states: [Core Concepts](/en/guide/concepts)
