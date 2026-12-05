<div align="center">
  <img src="resources/icon.svg" width="76" height="76" alt="BrowserPilot Logo" />
  <h1>BrowserPilot</h1>
  <p><strong>The desktop browser you are already signed in to — driven by your AI agent and code.</strong></p>
  <p>
    Logins live in isolated local environments. You sign in or clear 2FA once;<br />
    your agent, SDK scripts and workflows continue in that exact same window — no second headless browser, no cookie dumps, instant takeover anytime.
  </p>

  <p>
    <a href="https://browser.xyun.dev/en/"><img src="https://img.shields.io/badge/Website-browser.xyun.dev-2563eb?style=flat-square" alt="Website" /></a>
    <a href="https://github.com/xy200303/browserpilot/releases/latest"><img src="https://img.shields.io/github/v/release/xy200303/browserpilot?style=flat-square&color=0f172a" alt="Release" /></a>
    <a href="https://browser.xyun.dev/en/guide/quickstart.html"><img src="https://img.shields.io/badge/MCP-105_Tools-2563eb?style=flat-square" alt="105 MCP Tools" /></a>
    <a href="https://browser.xyun.dev/en/guide/sdk.html"><img src="https://img.shields.io/badge/SDK-Python_%7C_TS_%7C_Go-0f172a?style=flat-square" alt="Python | TS | Go SDK" /></a>
    <img src="https://img.shields.io/badge/Platform-Win_%7C_macOS_%7C_Linux-475569?style=flat-square" alt="Windows | macOS | Linux" />
  </p>

  <p>
    <a href="https://browser.xyun.dev/en/">Website</a> ·
    <a href="https://browser.xyun.dev/en/guide/quickstart.html">Quickstart</a> ·
    <a href="https://browser.xyun.dev/en/guide/sdk.html">SDK Docs</a> ·
    <a href="https://github.com/xy200303/browserpilot/releases/latest">Downloads</a> ·
    <a href="https://github.com/xy200303/browserpilot-market">Workflow Market</a> ·
    <a href="skills/browserpilot/SKILL.md">SKILL.md</a>
  </p>

  <p>
    <strong>English</strong> · <a href="README.zh-CN.md">简体中文</a>
  </p>
</div>

---

## 13-Second Live Run

[![Answering a live online exam in Wenjuanxing: 5/5 correct, 100 points](website/public/demos/run-poster.jpg)](https://browser.xyun.dev/en/#demo)

> Opening a live general-knowledge exam, reading each question, selecting answers and submitting — 5 out of 5, 100 points inside the real desktop window (play on the [website](https://browser.xyun.dev/en/#demo) or open [run.mp4](website/public/demos/run.mp4)).

---

## Why BrowserPilot?

Raw Playwright scripts struggle with expiring login dumps and mid-run 2FA prompts, while browser-extension MCPs share a single profile and burn LLM tokens re-planning every repeated run. BrowserPilot brings four pieces together inside one desktop browser process:

1. **Same-Window Human-Agent Co-Driving (`agent` ⇄ `handoff` ⇄ `shared`)**
   An overlay guards the page while automation runs. Click **Take over** anytime to reclaim control without aborting the run, or let your agent call `page_handoff` to pause for QR codes, SMS verification or checkout review and auto-resume once completed.
2. **Isolated Multi-Account Environments & Live Proxies**
   Each environment maps to its own persistent Chromium partition and window — closing a window keeps your logins. Configure per-environment HTTP/SOCKS proxies, PAC scripts, User-Agent, locale, timezone and WebRTC policy on the fly via `network_set`.
3. **Four Entry Points Against One Live Window**
   Drive the same browser over local Streamable HTTP **MCP** (exposes 13 core tools upfront + `search_tools` across all 105 tools so LLM context stays lean), Playwright-style **Python / TypeScript / Go SDKs**, or the bundled cross-platform **CLI**.
4. **Explore Once, Replay as a 22-Node Workflow**
   Let an LLM figure out a new flow step-by-step, record it into a portable JSON node graph with `workflow_record`, and replay it in the main process via `workflow_run` / `workflow_batch` with **zero LLM token cost**.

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

#### Option A: One-Sentence Prompt for Coding Agents (MCP + Skill)

Send this prompt to Claude Code, Cursor, Codex, Kimi Code, WorkBuddy or CodeBuddy (or click **Settings → General → Copy prompt** inside BrowserPilot):

```text
Install the BrowserPilot skill: read https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md and install it into your user-level skills directory. Then read the local BrowserPilot mcp.json (Windows: %APPDATA%\BrowserPilot\mcp.json, macOS: ~/Library/Application Support/BrowserPilot/mcp.json, Linux: ~/.config/BrowserPilot/mcp.json) and register only the server named browserpilot in your configuration; leave other servers untouched.
```

#### Option B: Programmatic Automation (Python / TypeScript / Go SDKs)

By default, `launch()` reads your local `mcp.json` and connects to `/api/*` (auto-starting BrowserPilot if closed, with no second Chromium download). Pass `api` and `token` (or `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`) to target a remote BrowserPilot server instead (full reference in [sdk/README.md](sdk/README.md)):

```bash
pip install browserpilot-sdk                                  # Python
npm install browserpilot-sdk                              # TypeScript / Node.js
go get github.com/xy200303/browserpilot/sdk/go@latest     # Go
```

```python
from browserpilot import launch

with launch() as bp:
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")
    page.locator("article").wait_for(timeout=15)
    print("Cards matched:", page.count("article"))
    shot = page.screenshot()  # Includes 100px APCA-adaptive coordinate grid
    page.unlock()
```

```ts
import { launch } from 'browserpilot-sdk'

const bp = await launch()
const page = await bp.newPage({ env: 'env-default' })
await page.goto('https://example.com')
await page.getByRole('link').click()
await page.unlock()
await bp.close()
```

#### Option C: Cross-Platform CLI

The bundled `browserpilot` binary lives inside `resources/cli/` under the install directory (`browserpilot.exe` on Windows). Locally it reads `mcp.json` and calls `/api/*` by default (auto-starting the app if closed); pass `--api <url> --token <token>` for remote servers:

```bash
browserpilot tools                                      # list all 105 tools
browserpilot search screenshot                          # search tools by keyword
browserpilot schema workflow_run                        # inspect JSON schema
browserpilot call workflow_run --json-file task.json    # pass UTF-8 JSON arguments
```

---

## Core Capabilities

| Area | Highlights |
| --- | --- |
| **Strict Locators & Human-Like Input** | Locate by `text`, `role` + `name`, `label`, CSS, XPath or snapshot `ref`; enforces exact single-element match; pierces open Shadow DOM and cross-origin OOPIFs; drags and canvas strokes include realistic acceleration, jitter and pixel verification. |
| **Online Doc Extraction & Authenticated Fetch** | `page_extract_doc` auto-scrolls and deduplicates virtual-scroll or Canvas online docs/sheets (Tencent Docs, Feishu/Lark, Notion) into full Markdown; `page_fetch` sends requests and local multipart files inside the tab's real session with zero plaintext Cookie exposure. |
| **APCA Coordinate Grid & Previews** | `page_screenshot` overlays an APCA contrast-tuned 100px coordinate grid — pass `shotId` back to `page_click` to click image coordinates with zero DPR math; `window_preview` composites tab strip, overlays and popups; `screen` records headed windows to MP4. |
| **Three-Engine Captcha Pipeline** | Geetest v4 sliders degrade automatically through built-in `cv` → `ddddocr` → `onnx` with human-like retry trajectories; OCR via `captcha_read`; arbitrary visual puzzles exported with coordinate mappings via `captcha_panel` or handed to humans. |
| **Streaming Media Extraction** | `page_save_media` handles direct assets, Bilibili / Douyin / YouTube two-track DASH merges into MP4, and `m3u8` manifests (auto-downloading `ffmpeg` on first use), with `page_record_video` `captureStream` fallback. |
| **HTTP Inspection, Mocking & Downloads** | `net_log` inspects recent XHR/Fetch payloads with automatic `Cookie`/`Authorization` redaction; supports HAR export, `net_mock` response interception, concurrency-safe per-tab downloads with MD5/SHA256 (`download` `expect`/`await`), and sequenced `events_wait`. |
| **Isolated Local Data** | Per-environment SQLite history, bookmarks, session snapshots, cookie export/import and OS-keychain-encrypted credential autofill. |

---

## Workflow Market

Click **Workflows** on the right of the address bar to browse and install community workflows from [xy200303/browserpilot-market](https://github.com/xy200303/browserpilot-market) in one click (job auto-apply, Bilibili downloader, Geetest slider solver, topic scrapers to CSV, and more). Workflows are plain JSON; the app only downloads from GitHub and never uploads user data.

---

## Development & Repository Layout

```bash
npm install
npm run dev            # Electron + Vite HMR
npm run typecheck      # Node main + Web renderer type checks
npm run i18n:check     # Bilingual key parity check
npm run tools:check    # 105-tool search alias validation
npm run cli:build      # Build Go CLI
npm run build          # Production bundle
npm run dist:win       # Package installer (dist:mac / dist:linux)
```

Preview the VitePress website and docs locally with `cd website && npm install && npm run dev`.

```text
├── src/main/          # Electron main process: environments, locators, CDP, media, captchas
│   ├── media/         #   video / image / audio / canvas extraction & ffmpeg muxing
│   └── services/      #   MCP server, workflow runner, 105-tool catalog, proxy config, SQLite history
├── src/preload/       # Context-isolated bridges & page signals
├── src/renderer/      # React 19 + Tailwind v4 UI (lazy-split across main, popup, rail, market, settings)
├── cli/               # Cross-platform Go CLI over the local tool catalog
├── sdk/               # Official Python, TypeScript and Go SDKs + tool schema snapshot
├── skills/            # Agent skill instructions (SKILL.md)
└── website/           # Official website & bilingual docs (https://browser.xyun.dev)
```

---

## Notes & Feedback

- The source code is public for inspection; no open-source redistribution `LICENSE` is attached yet — please contact the author before redistributing.
- Bug reports and feature requests are welcome in [GitHub Issues](https://github.com/xy200303/browserpilot/issues).
