<div align="center">
  <img src="resources/icon.svg" width="76" height="76" alt="BrowserPilot Logo" />
  <h1>BrowserPilot</h1>
  <p><strong>The desktop browser you are already signed in to, driven by your AI agent and code.</strong></p>
  <p>
    Logins live in isolated local environments. You sign in or clear 2FA once;<br />
    your agent, SDK scripts and multi-task TypeScript <code>.zip</code> plugins continue in that exact same window, with instant human takeover anytime.
  </p>

  <p>
    <a href="https://browser.xyun.dev/en"><img src="https://img.shields.io/badge/Website-browser.xyun.dev-2563eb?style=flat-square" alt="Website" /></a>
    <a href="https://github.com/xy200303/browserpilot/releases/latest"><img src="https://img.shields.io/github/v/release/xy200303/browserpilot?style=flat-square&color=0f172a" alt="Release" /></a>
    <a href="https://browser.xyun.dev/en/guide/quickstart"><img src="https://img.shields.io/badge/MCP-99_Atomic_Tools-2563eb?style=flat-square" alt="99 MCP Tools" /></a>
    <a href="https://browser.xyun.dev/en/guide/sdk"><img src="https://img.shields.io/badge/SDK-Python_%7C_TS_%7C_Go-0f172a?style=flat-square" alt="Python | TS | Go SDK" /></a>
    <img src="https://img.shields.io/badge/Platform-Win_%7C_macOS_%7C_Linux-475569?style=flat-square" alt="Windows | macOS | Linux" />
  </p>

  <p>
    <a href="https://browser.xyun.dev/en">Website</a> ·
    <a href="https://browser.xyun.dev/en/guide/quickstart">Quickstart</a> ·
    <a href="https://browser.xyun.dev/en/guide/sdk">SDK Docs</a> ·
    <a href="https://browser.xyun.dev/en/guide/plugins">Plugins</a> ·
    <a href="https://github.com/xy200303/browserpilot/releases/latest">Downloads</a> ·
    <a href="https://github.com/xy200303/browserpilot-market">Plugin Market</a> ·
    <a href="skills/browserpilot/SKILL.md">SKILL.md</a>
  </p>

  <p>
    <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## 10-Second Live Run

[![Answering a live online exam in Wenjuanxing: 5/5 correct, 100 points](website/public/demos/run-poster.jpg)](https://browser.xyun.dev/en#demo)

> Opening a live general-knowledge exam, reading each question, selecting answers and submitting: 5 out of 5, 100 points in 10 seconds inside the real desktop window (play on the [website](https://browser.xyun.dev/en#demo) or open [run.mp4](website/public/demos/run.mp4)).

---

## Why BrowserPilot?

Raw Playwright scripts struggle with expiring login dumps and mid-run 2FA prompts, while browser-extension MCPs share a single profile and burn LLM tokens re-planning every repeated run. BrowserPilot brings four pieces together inside one desktop browser process:

1. **Same-Window Human-Agent Co-Driving (`agent` ⇄ `handoff` ⇄ `shared`)**
   An overlay guards the page while automation runs. Click **Take over** anytime to reclaim control without aborting the run, or let your agent call `page_handoff` to pause for QR codes, SMS verification or checkout review and resume once completed.
2. **Isolated Multi-Account Environments & Live Proxies**
   Each environment maps to its own persistent Chromium partition and window; closing a window keeps your logins. Configure per-environment HTTP/SOCKS proxies, PAC scripts, User-Agent, locale, timezone and WebRTC policy on the fly via `network_set`.
3. **Low-Latency, Token-Lean MCP + SDKs + CLI**
   Drive the same browser over local Streamable HTTP **MCP** (`/mcp`, exposing 14 core tools upfront + two-tier `search_tools` across all 99 atomic tools), Playwright-style **Python / TypeScript / Go SDKs** (`/api/*`), or the bundled cross-platform **CLI**. Includes warm CDP leases, deduplicated incremental `page_tree` (`mode: 'interactive'`, `diff: true`), single-round-trip `page_batch`, and pure main-process APCA JPEG grid screenshots.
4. **Multi-Task & Full-Lifecycle TypeScript `.zip` Plugins**
   Explore a site with an agent once, then package a domain suite of tasks (`tasks[]`) and lifecycle hooks (`onInstall`, `onUpgrade`, `onUninstall`, `beforeTask`, `afterTask`) with persistent `ctx.storage` (`plugin-data/<slug>`) into a single `.zip` plugin archive via `definePlugin` or `plugin_record`. Replay any task locally via `plugin_run` / `plugin_batch` with **zero LLM token cost**.

---

## 60-Second Quickstart

### 1. Install the Desktop App

Download the build for your OS from [GitHub Releases](https://github.com/xy200303/browserpilot/releases/latest) and launch it (local MCP listens on `127.0.0.1:39221` by default):

| Platform | Artifacts | First-Launch Note (Unsigned Builds) |
| --- | --- | --- |
| **Windows x64** | `BrowserPilot.Setup.<ver>.exe` / `win.zip` | SmartScreen: click **More info → Run anyway** |
| **macOS (Apple Silicon)** | `BrowserPilot-<ver>-arm64.dmg` / `arm64-mac.zip` | Drag to Applications, then run `xattr -cr /Applications/BrowserPilot.app` |
| **Linux x64** | `BrowserPilot-<ver>.AppImage` / `amd64.deb` | `chmod +x` and run (requires desktop display or `Xvfb`) |

### 2. Connect Your Preferred Stack

#### Option A: One-Prompt Full Install for Coding Agents (App + Skill + MCP)

Send this single prompt to Claude Code, Cursor, Codex, Kimi Code, WorkBuddy or CodeBuddy (downloads and launches BrowserPilot automatically if not installed yet; or click **Settings → General → Copy prompt** inside an existing install):

```text
Install and connect the latest BrowserPilot desktop app end-to-end: 1) If BrowserPilot is not installed yet, query https://api.github.com/repos/xy200303/browserpilot/releases/latest and download the package for this OS (Windows x64: extract BrowserPilot-*-win.zip to %LOCALAPPDATA%\Programs\BrowserPilot and launch BrowserPilot.exe; macOS arm64: extract BrowserPilot-*-arm64-mac.zip to /Applications/BrowserPilot.app, run xattr -cr, and open it; Linux x64: download BrowserPilot-*.AppImage, chmod +x, and launch), then add its resources/cli folder to PATH; 2) Read https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md and install it into your user-level skills directory; 3) Wait for and read local mcp.json (Windows: %APPDATA%\BrowserPilot\mcp.json, macOS: ~/Library/Application Support/BrowserPilot/mcp.json, Linux: ~/.config/BrowserPilot/mcp.json), register only the Streamable HTTP MCP server named browserpilot (with its Bearer token) in your config while leaving other servers untouched, and call env_list to verify.
```

#### Option B: Programmatic Automation (Python / TypeScript / Go SDKs)

By default, `launch()` reads your local `mcp.json` and connects to `/api/*` (auto-starting BrowserPilot if closed, with no second Chromium download). Pass `api` and `token` (or `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`) to target a remote BrowserPilot server instead (full reference in [sdk/README.md](sdk/README.md)):

```bash
pip install browserpilot-sdk                              # Python
npm install browserpilot-sdk                              # TypeScript / Node.js
go get github.com/xy200303/browserpilot/sdk/go@latest     # Go
```

```python
from browserpilot import launch

with launch() as bp:
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")
    page.locator("article").wait_for(timeout=15)
    print("Interactive tree:\n", page.tree(mode="interactive", max_lines=20))
    shot = page.screenshot()  # 1x CSS JPEG with 100px APCA-adaptive coordinate grid
    page.unlock()
```

```ts
import { launch } from 'browserpilot-sdk'

const bp = await launch()
const page = await bp.newPage({ env: 'env-default' })
await page.goto('https://example.com')
await page.getByRole('link').click()
await bp.plugins.run('page-title', {}, { task: 'metadata', tabId: page.id })
await page.unlock()
await bp.close()
```

#### Option C: Cross-Platform CLI

The bundled `browserpilot` binary lives inside `resources/cli/` under the install directory (`browserpilot.exe` on Windows). Locally it reads `mcp.json` and calls `/api/*` by default (auto-starting the app if closed); pass `--api <url> --token <token>` for remote servers:

```bash
browserpilot tools                                                  # list all 99 atomic tools
browserpilot search extract                                         # compact keyword search
browserpilot schema plugin_run                                      # inspect full JSON schema
browserpilot call plugin_run --plugin page-title --task metadata    # run a specific plugin task
```

---

## Core Capabilities

| Area | Highlights |
| --- | --- |
| **Fast Locators, `page_tree` & `page_batch`** | Locate by `text`, `role` + `name`, `label`, CSS, XPath or `page_tree` `ref`; Blink C++ `queryAXTree` fast-path + zero-polling `MutationObserver` waits (`page_wait`); single-shot `Input.insertText` typing; `page_batch` executes multi-step sequences in 1 round-trip with `returnTree` / `finalTree` piggybacking. |
| **Multi-Task & Full-Lifecycle `.zip` Plugins** | Standard TS project (`manifest.json` `tasks[]` + `dist/index.js` + `assets/`) with transactional `onInstall`/`onUpgrade` rollback, `onUninstall`, `beforeTask`/`afterTask`, upgrade-safe `ctx.storage` (`plugin-data/<slug>`), task-level URL `matches`, live cancellation, and a 4-channel `ResultWorkbench`. |
| **Online Doc Extraction & Authenticated Fetch** | `page_extract_doc` auto-scrolls and deduplicates virtual-scroll or Canvas online docs/sheets (Tencent Docs, Feishu/Lark, Notion) into full Markdown and structured tables; `page_fetch` sends requests and local multipart files inside the tab's real session with zero plaintext Cookie exposure. |
| **Main-Process APCA Grid & Window Capture** | `page_screenshot` renders an APCA contrast-tuned 100px coordinate grid directly on BGRA bitmaps in the main process (zero IPC, fast 1x JPEG) and accepts `returnImage: false` for zero-token disk saves; `window_screenshot` composites the entire app shell; `window_record` records headed windows to MP4. |
| **Streaming Media Extraction** | `page_save_media` handles direct assets, Bilibili / Douyin / YouTube two-track DASH merges into MP4, and `m3u8` manifests (auto-downloading `ffmpeg` on first use), with `page_record_video` `captureStream` fallback. |
| **Zero-Setup HTTP Inspection & Scoped Downloads** | `net_recent` inspects recent XHR/Fetch requests anytime without prior capture setup and redacts `Cookie`/`Authorization`; `net_capture_*` records full bodies & HARs; `download_manage` (`expect`/`await`) binds per-tab downloads to exact paths with MD5/SHA-256 verification. |
| **Isolated Local Data** | Per-environment SQLite history, bookmarks, session snapshots, cookie export/import and OS-keychain-encrypted credential autofill. |

---

## Plugin Center & Multi-Task `.zip` Packages

Click **Plugins** on the right of the address bar to run tasks matched to the current site (`matches` rules at plugin or individual task level), browse [xy200303/browserpilot-market](https://github.com/xy200303/browserpilot-market), or drag and drop a compiled `.zip` plugin archive directly into BrowserPilot. BrowserPilot calls its automation packages **Plugins** (reserving **Extensions** for Chrome `.crx` extensions); start from [examples/plugin-template](examples/plugin-template) or record live steps into a TypeScript project via `plugin_record`.

---

## Development & Repository Layout

```bash
npm install
npm run dev            # Electron + Vite HMR
npm run typecheck      # Node main + Web renderer type checks
npm run i18n:check     # Bilingual key parity check
npm run tools:check    # 99-tool search alias validation
npm run cli:build      # Build Go CLI
npm run build          # Production bundle
npm run dist:win       # Package installer (dist:mac / dist:linux)
```

Preview the Fumapress website and docs locally with `cd website && npm ci && npm run dev`.

```text
├── src/main/          # Electron main process: environments, locators, warm CDP, APCA grid, media
│   ├── media/         #   video / image / audio / canvas extraction & ffmpeg muxing
│   └── services/      #   MCP & /api server, multi-task .zip plugin runtime, 99-tool catalog, SQLite stores
├── src/preload/       # Context-isolated bridges & page signals
├── src/renderer/      # React 19 + Tailwind v4 Cockpit UI (shell, popovers, rail, plugin center, settings)
├── examples/          # Multi-task + full-lifecycle TypeScript plugin template (examples/plugin-template)
├── cli/               # Cross-platform Go CLI over the local /api tool catalog
├── sdk/               # Official Python, TypeScript and Go SDKs + plugin types & tool schema snapshot
├── skills/            # Agent skill instructions (SKILL.md)
└── website/           # Official website & bilingual docs (https://browser.xyun.dev)
```

---

## Notes & Feedback

- The source code is public for inspection; no open-source redistribution `LICENSE` is attached yet. Please contact the author before redistributing.
- Bug reports and feature requests are welcome in [GitHub Issues](https://github.com/xy200303/browserpilot/issues).
