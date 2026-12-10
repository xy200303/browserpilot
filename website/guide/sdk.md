---
title: Python / TypeScript / Go SDK
description: 用类 Playwright 风格的官方 Python、TypeScript (Node.js) 与 Go SDK 驱动本机 BrowserPilot 桌面浏览器，复用已登录环境、编写多任务与完整生命周期 .zip 插件并调用全部 99 个原子工具。
---

# Python / TypeScript / Go SDK

官方三语言 SDK 提供与 Playwright 一致的编程体验（`launch` → `newPage` → `locator` / `getByRole`），但底层驱动的是**你机器上那扇已经登录好的 BrowserPilot 桌面窗口**：Cookie、密码填充与多套环境都在，脚本与人操作的是同一份会话。

## 安装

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

## 30 秒跑通第一个脚本

::: code-group

```python [Python]
from browserpilot import launch

with launch() as bp:
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")

    page.locator("article").wait_for(timeout=15)
    print("仓库卡片数:", page.count("article"))

    # 默认带 100px APCA 自适应坐标网格，直接返回 1x CSS JPEG 字节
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
  console.log('仓库卡片数:', await page.count('article'))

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
	fmt.Println("仓库卡片数:", count)
	_ = page.Unlock(ctx)
}
```

:::

## 本地与远程双模式（统一走 `/api/*`）

`/mcp` 端点严格留给 MCP 协议客户端；三套 SDK 与 CLI 统一通过 `/api/*` 程序面通信：

1. **本机自动发现（默认）**：不传连接参数时，`launch()` / `connect()` 自动读取本机 `mcp.json` 连接 `127.0.0.1` 的 `/api/*`（自动绕过系统代理，窗口没开时 `launch()` 会拉起桌面端）。
2. **远程调用模式**：显式传入 `api` 与 `token`（或设置环境变量 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`），直接走 HTTP/HTTPS `/api/*` + Bearer Token 调用远端服务器上的 BrowserPilot，且绝不会在本机拉起浏览器进程：

::: code-group

```python [Python 远程模式]
from browserpilot import launch

with launch(api="https://bp.example.com/api", token="YOUR_TOKEN") as bp:
    page = bp.new_page()
    page.goto("https://example.com")
```

```ts [TypeScript 远程模式]
import { launch } from 'browserpilot-sdk'

const bp = await launch({
  api: 'https://bp.example.com/api',
  token: process.env.BROWSERPILOT_TOKEN
})
```

```go [Go 远程模式]
bp, err := browserpilot.Launch(
	ctx,
	browserpilot.WithRemote("https://bp.example.com/api", os.Getenv("BROWSERPILOT_TOKEN")),
)
```

:::

## 本机自动探活与拉起顺序

在默认的本地模式下，`launch()` 按以下优先级寻找本机浏览器，**优先复用你日常使用的桌面版**：

1. **`BROWSERPILOT_EXE` 环境变量**：显式指定可执行文件路径（适合 CI 或便携目录）。
2. **已运行的本机实例**：读取 `mcp.json` 探活 `/api/tools`，若已在线则毫秒级附着，**不会拉起第二个进程**。
3. **本机标准安装位置**：Windows `%LOCALAPPDATA%\Programs\BrowserPilot\`、macOS `/Applications/BrowserPilot.app`、Linux `/opt/BrowserPilot/`。
4. **SDK 本地缓存与按需下载**：当前三步均未命中时，自动拉取与 SDK 同版本的官方免安装压缩包至 `~/.browserpilot/sdk/<version>/` 并校验 SHA-256（设 `BROWSERPILOT_OFFLINE=1` 可禁止联网下载）。

::: tip 安全退出语义
SDK 拉起桌面进程时采用独立拆离（detached）模式，脚本结束或异常退出不会关掉你的日常浏览器；`bp.close()` 只会关闭当前会话里由 SDK 新打开的环境，附着已有窗口时不会误关你的标签页。
:::

## 与 Playwright 概念对照

所有时间参数在 Python / Node 中统一以**秒**为单位，Go 使用标准库 `time.Duration`：

| Playwright 写法 | BrowserPilot SDK 对应能力 |
| --- | --- |
| `browser.newContext()` | `bp.environment(id)` / `bp.envs.create(...)`（独立持久分区 + 独立窗口） |
| `context.newPage()` | `bp.newPage({ env })` / `env.newPage()`（返回全局唯一的 `tab-...`） |
| `page.goto(url)` | `page.goto(url)`（自动等待主文档加载完成） |
| `page.getByRole / getByText / getByLabel` | 同名方法，严格要求**唯一匹配**，命中多个直接报错不盲点第一项 |
| `locator.fill(text)` | 先聚焦、全选、再粘贴覆盖（传空字符串 `""` 会自动清空已有内容） |
| `locator.type(text)` | 在当前光标处逐字追加输入 |
| `page.frameLocator(sel)` | `page.frameLocator(sel)`（跨域 OOPIF 同样可点击、输入、统计和等待） |
| `page.waitForResponse(url)` | `page.waitForResponse(urlOrRegex)`（自动挂好抓包再等待，不漏首个请求） |
| `context.cookies() / addCookies()` | `page.cookies()` / `page.addCookies()` / `page.clearCookies()`（按环境隔离） |

## 常用高阶用法

### 1. 监听网络响应与控制台事件

订阅 `response` 或 `request` 时 SDK 会自动引用计数开启 `net_capture_start`，最后一个监听取消或调用 `page.close()` 时自动关闭抓包：

```python
# 先挂好等待器再触发点击，不会漏掉瞬时发出的接口请求
off = page.on("response", lambda ev: print(ev.payload["status"], ev.payload["url"]))
page.get_by_role("button", name="刷新数据").click()
res = page.wait_for_response("/api/list", timeout=10)
off()
```

### 2. 跨域 iframe 操作

主文档定位器默认不穿透跨域子框架；用 `frame_locator` 解析 `<iframe>` 的地址片段后即可直接操作：

```python
frame = page.frame_locator("iframe#payment-box")
frame.get_by_placeholder("输入验证码").fill("849201")
frame.locator("button.confirm").click()
```

### 3. 单环境独立代理与指纹配置

无需重启浏览器，实时切换某套环境的代理、User-Agent、语言、时区与 WebRTC 策略：

```ts
await bp.network.set('env-store-us', {
  proxy: { mode: 'fixed', rules: 'http://127.0.0.1:7890' },
  timezone: 'America/New_York',
  acceptLanguages: 'en-US,en',
  webrtcPolicy: 'disable_non_proxied_udp'
})
```

### 4. 弹窗策略、人工交接与原生 CDP

alert / confirm / prompt 默认自动放行不卡标签；需要确认框点「确定」或让真人介入核验时：

```python
# 下一个 confirm 弹窗点「确定」
page.accept_dialog(once=True)
page.get_by_role("button", name="删除记录").click()

# 遇到扫码或短信验证，去掉遮罩并置顶提示用户处理
page.handoff("请完成手机短信验证后继续")

# 直接发送单条或批量 Chrome DevTools Protocol 指令
metrics = page.cdp("Page.getLayoutMetrics")
```

### 5. 在线文档提取、真实上下文代发请求与单次下载捕获

针对虚拟滚动在线文档（腾讯文档、飞书文档、在线表格）、复杂网关大文件上传、接口 `403` 排障与并发下载落盘，SDK 提供了直接封装：

```python
# 1) 一键滚屏去重提取虚拟列表 / 在线表格全文 Markdown
doc = page.extract_doc(save_path=r"D:\workspace\spec.md")

# 2) 在真实浏览器登录态下上传本机 zip（全程不暴露明文 Cookie）
resp = page.fetch(
    "https://developer.example.com/api/submit",
    multipart_files=[{"field": "file", "local_path": r"D:\workspace\submit.zip"}],
    form={"taskId": "1001"},
)

# 3) 免开启抓包直接查看脱敏后的最近 XHR / Fetch 请求（自动抹除 Cookie / Authorization）
logs = page.net_recent(filter="submit", status="error")

# 4) 并发安全地把下一次点击触发的下载直接存到目标文件并校验哈希
with page.expect_download(r"D:\workspace\report.xlsx") as dl:
    page.get_by_role("button", name="导出").click()
print(dl.value["path"], dl.value["md5"])
```

### 6. 编写多任务 + 完整生命周期 TypeScript `.zip` 插件与调用全部 99 个底层工具

Node SDK 额外导出 `browserpilot-sdk/plugin`（`definePlugin`），用于编写带多任务（`tasks`）、完整生命周期钩子（`onInstall` / `onUpgrade` / `onUninstall` / `beforeTask` / `afterTask`）与独立 `ctx.storage` 的标准 `.zip` 插件（完整工程模板见仓库 `examples/plugin-template/`）；同时三套 SDK 均可通过分组入口或原始 `bp.call(tool, args)` 直调全部 99 个原子工具：

::: code-group

```ts [TypeScript 多任务插件 (src/index.ts)]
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
      await step('打开目标页面', () => page.goto(String(inputs.url || 'https://example.com')))
      const title = await page.title()
      const csvPath = await output.csv('summary.csv', ['url', 'title'], [[await page.url(), title]])
      return { title, csvPath }
    }
  }
})
```

```python [Python 调用多任务插件与原子工具]
# 按子任务运行已安装的 .zip 插件包
result = bp.plugins.run("page-title", inputs={"keyword": "docs"}, task="extract-links")

# 或直接调用任意底层原子工具
media = bp.call("page_save_media", {"tabId": page.id})
```

:::

## 下一步

- 了解环境、标签、`.zip` 插件与三种控制状态的关系：[核心概念](/guide/concepts)
- 查看可直接复制的工具与定时任务示例：[可复制用例](/guide/recipes)
