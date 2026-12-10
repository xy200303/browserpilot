---
title: Python / TypeScript / Go SDK
description: Drive your signed-in BrowserPilot desktop browser programmatically with Playwright-style Python, TypeScript (Node.js) and Go SDKs.
---

# Python / TypeScript / Go SDK

The official BrowserPilot SDKs mirror Playwright's ergonomics (`launch` → `newPage` → `locator` / `getByRole`), while driving **the desktop BrowserPilot window you are already signed in to**. Cookies, saved credentials and isolated environments stay intact — your code and you share the exact same live session.

## Installation

::: code-group

```bash [Python]
pip install browserpilot-sdk
```

```bash [TypeScript / Node.js]
npm install browserpilot-sdk
```

```bash [Go]
go get github.com/xy200303/browserpilot/sdk/go@latest
```

:::

## 30-Second Quickstart

::: code-group

```python [Python]
from browserpilot import launch

with launch() as bp:
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")

    page.locator("article").wait_for(timeout=15)
    print("Cards matched:", page.count("article"))

    # 1x CSS JPEG bytes with an APCA-adaptive 100px coordinate grid
    shot_bytes = page.screenshot()
    page.unlock()
```

```ts [TypeScript]
import { launch } from 'browserpilot-sdk'

const bp = await launch()
try {
  const page = await bp.newPage({ env: 'env-default' })
  await page.goto('https://github.com/topics/browser-automation')

  await page.locator('article').waitFor({ timeout: 15 })
  console.log('Cards matched:', await page.count('article'))

  const pngBytes = await page.screenshot()
  await page.unlock()
} finally {
  await bp.close()
}
```

```go [Go]
package main

import (
	"context"
	"fmt"
	"time"

	"github.com/xy200303/browserpilot/sdk/go"
)

func main() {
	ctx, cancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer cancel()

	bp, err := browserpilot.Launch(ctx)
	if err != nil {
		panic(err)
	}
	defer bp.Close()

	page, err := bp.NewPage(ctx)
	if err != nil {
		panic(err)
	}
	_ = page.Goto(ctx, "https://github.com/topics/browser-automation")
	count, _ := page.Count(ctx, "article")
	fmt.Println("Cards matched:", count)
	_ = page.Unlock(ctx)
}
```

:::

## Local & Remote Modes over `/api/*`

`/mcp` stays strictly dedicated to MCP protocol clients; all three SDKs and the CLI talk uniformly over `/api/*`:

1. **Local Auto-Discovery (Default)**: With no connection arguments, `launch()` and `connect()` read your local `mcp.json` and call `/api/*` on `127.0.0.1` (bypassing system proxies automatically, and auto-launching BrowserPilot on `launch()` if closed).
2. **Remote HTTP Mode**: Pass `api` and `token` (or set `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`) to drive a remote BrowserPilot server over HTTP/HTTPS `/api/*` + Bearer Token without ever spawning a local process:

::: code-group

```python [Python Remote]
from browserpilot import launch

with launch(api="https://bp.example.com/api", token="YOUR_TOKEN") as bp:
    page = bp.new_page()
    page.goto("https://example.com")
```

```ts [TypeScript Remote]
import { launch } from 'browserpilot-sdk'

const bp = await launch({
  api: 'https://bp.example.com/api',
  token: process.env.BROWSERPILOT_TOKEN
})
```

```go [Go Remote]
bp, err := browserpilot.Launch(
	ctx,
	browserpilot.WithRemote("https://bp.example.com/api", os.Getenv("BROWSERPILOT_TOKEN")),
)
```

:::

## Local Discovery Order

In default local mode, `launch()` prefers your existing desktop installation so your logins stay intact:

1. **`BROWSERPILOT_EXE` environment variable**: explicit executable path (useful in CI or portable setups).
2. **Running local instance**: reads `mcp.json` and probes `/api/tools`. If BrowserPilot is already open, the SDK attaches directly without spawning a second process.
3. **Standard desktop install paths**: `%LOCALAPPDATA%\Programs\BrowserPilot\` on Windows, `/Applications/BrowserPilot.app` on macOS, `/opt/BrowserPilot/` on Linux.
4. **SDK cache & on-demand archive**: on clean machines where none of the above exist, downloads the matching `v<version>` archive into `~/.browserpilot/sdk/<version>/` and verifies its SHA-256 digest (`BROWSERPILOT_OFFLINE=1` disables network downloads).

::: tip Safe Cleanup Semantics
Desktop processes launched by the SDK run detached so a script crash never kills your browser. Calling `bp.close()` only closes environments opened during that SDK session.
:::

## Playwright Concept Mapping

All timeout, poll and delay values use **seconds** in Python and TypeScript, and `time.Duration` in Go:

| Playwright | BrowserPilot SDK |
| --- | --- |
| `browser.newContext()` | `bp.environment(id)` / `bp.envs.create(...)` (isolated partition + window) |
| `context.newPage()` | `bp.newPage({ env })` / `env.newPage()` (globally unique `tab-...` id) |
| `page.goto(url)` | `page.goto(url)` (waits for load completion) |
| `page.getByRole / getByText / getByLabel` | Same methods; enforces **strict single-element match** instead of silently clicking the first |
| `locator.fill(text)` | Focus → Select All → Paste replacement (passing `""` clears existing input) |
| `locator.type(text)` | Appends keystrokes at the current cursor |
| `page.frameLocator(sel)` | `page.frameLocator(sel)` (works across cross-origin OOPIFs) |
| `page.waitForResponse(url)` | `page.waitForResponse(urlOrRegex)` (arms capture before waiting so early requests are never missed) |
| `context.cookies() / addCookies()` | `page.cookies()` / `page.addCookies()` / `page.clearCookies()` (isolated per environment) |

## Advanced Patterns

### 1. Event Streams & Network Waiting

Subscribing to `response` or `request` automatically enables reference-counted CDP capture (`net_capture_start`) and tears it down when the last listener unsubscribes or `page.close()` is called:

```python
off = page.on("response", lambda ev: print(ev.payload["status"], ev.payload["url"]))
page.get_by_role("button", name="Refresh").click()
res = page.wait_for_response("/api/items", timeout=10)
off()
```

### 2. Cross-Origin iframes

Use `frame_locator` to resolve an `<iframe>`'s URL fragment and interact inside cross-origin frames cleanly:

```python
frame = page.frame_locator("iframe#checkout-widget")
frame.get_by_placeholder("Verification code").fill("849201")
frame.locator("button.submit").click()
```

### 3. Live Per-Environment Proxy & Fingerprint Settings

Update proxy rules, User-Agent, locale, timezone and WebRTC policy for a specific environment without restarting:

```ts
await bp.network.set('env-store-us', {
  proxy: { mode: 'fixed', rules: 'http://127.0.0.1:7890' },
  timezone: 'America/New_York',
  acceptLanguages: 'en-US,en',
  webrtcPolicy: 'disable_non_proxied_udp'
})
```

### 4. Dialog Policies, Human Handoff & Raw CDP

```python
# Accept the next confirm dialog instead of the default cancel policy
page.accept_dialog(once=True)
page.get_by_role("button", name="Delete").click()

# Lift the overlay and prompt the user to finish 2FA or SMS verification
page.handoff("Please complete SMS verification to continue")

# Send single or batched Chrome DevTools Protocol commands
metrics = page.cdp("Page.getLayoutMetrics")
```

### 5. Virtual-Scroll Doc Extraction, In-Browser Fetch & Scoped Downloads

Built-in helpers for virtualized online docs/sheets (Tencent Docs, Feishu/Lark, Notion), CSRF-safe multipart uploads, redacted XHR debugging, and concurrency-safe downloads:

```python
# 1) Harvest full Markdown & tables from virtual-scroll or canvas docs
doc = page.extract_doc(save_path="/tmp/spec.md")

# 2) Upload a local archive from inside the browser's authenticated session (zero cookie exposure)
resp = page.fetch(
    "https://developer.example.com/api/submit",
    multipart_files=[{"field": "file", "local_path": "/tmp/submit.zip"}],
    form={"taskId": "1001"},
)

# 3) Inspect recent XHR/Fetch traffic anytime (zero setup) with auth headers automatically redacted
logs = page.net_recent(filter="submit", status="error")

# 4) Bind the next download on this tab to an exact path with MD5/SHA-256 verification
with page.expect_download("/tmp/report.xlsx") as dl:
    page.get_by_role("button", name="Export").click()
print(dl.value["path"], dl.value["md5"])
```

### 6. Authoring Multi-Task, Full-Lifecycle `.zip` Plugins & Calling All 99 Atomic Tools

The Node SDK exports `browserpilot-sdk/plugin` (`definePlugin`) for authoring multi-task (`tasks`), lifecycle-aware (`onInstall` / `onUpgrade` / `onUninstall` / `beforeTask` / `afterTask`) `.zip` plugins with persistent `ctx.storage` (see `examples/plugin-template/` in the repo); all three SDKs can also invoke installed plugin tasks or any of the 99 atomic tools via grouped clients or `bp.call(tool, args)`:

::: code-group

```ts [TypeScript Multi-Task Plugin (src/index.ts)]
import { definePlugin } from 'browserpilot-sdk/plugin'

export default definePlugin({
  async onInstall({ storage, manifest }) {
    storage.set('installedVersion', manifest.version)
  },
  async onUninstall({ console, manifest }) {
    console.log(`Uninstalling ${manifest.name}`)
  },
  tasks: {
    async summary({ page, inputs, step, output }) {
      await step('Open target URL', () => page.goto(String(inputs.url || 'https://example.com')))
      const title = await page.title()
      const csvPath = await output.csv('summary.csv', ['url', 'title'], [[await page.url(), title]])
      return { title, csvPath }
    }
  }
})
```

```python [Python Calling Multi-Task Plugins & Atomic Tools]
result = bp.plugins.run("page-title", inputs={"keyword": "docs"}, task="extract-links")
media = bp.call("page_save_media", {"tabId": page.id})
```

:::

## Next Steps

- Understand environments, tabs, `.zip` plugins and control states in [Core Concepts](/en/guide/concepts)
- Try ready-to-run automation examples in [Copyable Recipes](/en/guide/recipes)
