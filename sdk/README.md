# BrowserPilot SDK

用 Python、Node、Go 以编程方式驱动 BrowserPilot 桌面浏览器，接口照着 Playwright 的样子做。

SDK **不自带浏览器引擎**，它驱动的是你机器上那扇 BrowserPilot 窗口：登录态、书签、密码都还在，
Agent 和你的脚本操作的是同一套 cookie。

```python
from browserpilot import launch

with launch() as bp:
    page = bp.new_page()
    page.goto("https://example.com")
    page.get_by_role("button", name="登录").click()
```

```ts
import { launch } from 'browserpilot-sdk'

const bp = await launch()
const page = await bp.newPage()
await page.goto('https://example.com')
await page.getByRole('button', { name: '登录' }).click()
```

```go
bp, err := browserpilot.Launch(ctx)
defer bp.Close()
page, err := bp.NewPage(ctx, "")
err = page.Goto(ctx, "https://example.com")
```

---

## 1. 三层结构

```
spec/            三个 SDK 共享的契约：工具快照、版本映射、平台矩阵
python/          pip install browserpilot-sdk
node/            npm install browserpilot-sdk
go/              go get github.com/xy200303/browserpilot/sdk/go
```

每个 SDK 都由四块组成，行为必须一致：

| 模块 | 职责 |
| --- | --- |
| `install` | 找到可用的 BrowserPilot，找不到才下载 |
| `transport` | 统一 HTTP `/api/*` 传输：默认读取本机 `mcp.json`，或传 `api` + `token` 调远端实例 |
| `client` | `launch()` 探活/拉起/等就绪，`close()` 只收拾自己开的 |
| `api` | Playwright 风格封装：环境 → 页面 → 定位器 |

## 2. 连接方式与找 BrowserPilot 的顺序

**`/mcp` 严格专供 MCP 协议客户端**；三套 SDK 与 CLI 统一走 `/api/*` 程序面：

1. **本机自动发现（默认）**：不传 `api`/`token` 时，读取本机 `mcp.json` 连接 `127.0.0.1` 的 `/api/*`（自动绕过系统代理）。
2. **远程调用模式（`api` + `token`）**：传入 `api` 与 `token`（或设环境变量 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`），直接通过 HTTP(S) `/api/*` + Bearer Token 连远端实例，绝不在本机拉起进程。

在默认的本地模式下，**先找已经装好的，再考虑下载**（登录态都在用户日常桌面版里）：

| 顺序 | 条件 | 说明 |
| --- | --- | --- |
| 1 | `BROWSERPILOT_EXE` 环境变量 | 指向可执行文件，优先级最高，CI 里常用 |
| 2 | 已经在跑的本机实例 | 读取 `mcp.json` 探活 `/api/tools` 能通，直接连上，**不启动任何进程** |
| 3 | 桌面版安装位置 | Windows `%LOCALAPPDATA%\Programs\BrowserPilot\`、macOS `/Applications/BrowserPilot.app`、Linux `/opt/BrowserPilot/` |
| 4 | SDK 自己的缓存 | `~/.browserpilot/sdk/<version>/` |
| 5 | 下载 | 见下一节 |

第 3 步用「同目录下有没有 `resources/app.asar`」确认那真是应用本体，而不是 `cli/browserpilot` 那个命令行。

找路径用 `BROWSERPILOT_HOME` 可以改 `~/.browserpilot` 的位置。

App 的本地 HTTP 服务默认只监听 `127.0.0.1`；要在局域网或容器里连，给 App 设 `BROWSERPILOT_HOST`。

## 3. 下载

只在**前四步都失败**时才发生，默认在第一次 `launch()` 里做：

- 从 GitHub Release 取 `v<version>` 的资产，**边下边算 SHA-256**，和 API 返回的 `digest` 比对，不一致就删掉重来
- 解压到 `~/.browserpilot/sdk/<version>/`，临时文件用 `.part` 后缀，中途失败不会留下半个可执行文件
- 下载进度通过 `onDownload` 回调 / 日志给出，`BROWSERPILOT_OFFLINE=1` 时直接报错不联网

平台矩阵来自实际发布产物，**没有的组合 SDK 会直接报错**，不会下到一半崩：

| 平台 | 架构 | 资产 | 状态 |
| --- | --- | --- | --- |
| Windows | x64 | `BrowserPilot-<v>-win.zip` | 支持 |
| macOS | arm64 | `BrowserPilot-<v>-arm64-mac.zip` | 支持 |
| Linux | x64 | `BrowserPilot-<v>.AppImage` | 支持 |
| Windows | arm64 | — | 不支持 |
| macOS | x64 | — | 不支持 |
| Linux | arm64 | — | 不支持 |

> 桌面安装包 `BrowserPilot.Setup.<v>.exe` / `.dmg` / `.deb` **不会**被 SDK 使用：
> 静默安装需要管理员权限，而且卸载不干净。SDK 只解压一份自己的副本，删目录就是卸载。

## 4. 传输

三个 SDK 都走程序面 `/api/*`，是朴素 JSON，不涉及 JSON-RPC：

```
POST {api}/call     {"tool": "page_click", "args": {...}}   → 工具载荷本身
GET  {api}/tools                                           → 全量工具目录
POST {api}/events   {"since": 1024, "wait": 25000}         → 事件
Authorization: Bearer <mcp.json 里的 token>
```

图片在载荷的同级 `image` 字段里（base64）。`mcp.json` 没有 `api` 字段说明装的是旧版 App，
SDK 会直接报错而不是回退到 `/mcp`。

契约细节见 [`docs/环境与事件方案.md`](../docs/环境与事件方案.md) 第 3.5–3.8 节和第 6 节。

```
POST http://127.0.0.1:39221/mcp
Authorization: Bearer <mcp.json 里的 token>
Content-Type: application/json
Accept: application/json, text/event-stream

{"jsonrpc":"2.0","id":1,"method":"tools/call","params":{"name":"page_click","arguments":{...}}}
```

不需要先发 `initialize`。服务端对每个请求新建一个无状态 transport，`tools/list` 和 `tools/call` 直接可用。

三个必须处理的细节：

1. **端点文件位置**：`%APPDATA%\BrowserPilot\mcp.json`（Windows）、
   `~/Library/Application Support/BrowserPilot/mcp.json`（macOS）、
   `$XDG_CONFIG_HOME/BrowserPilot/mcp.json`（Linux）。里面有 `url` 和 `token`。
2. **响应可能是 SSE**：`content-type: text/event-stream` 时，要取第一个 `data:` 行的 JSON。
3. **工具失败不是 HTTP 失败**：任何工具错误——包括工具名不存在、参数拼错——都返回
   `200 OK`，错误在载荷里：`content[0].text` 是一段 JSON，`{"ok": false, "error": "..."}`。
   看状态码判断成败一定会错。

成功时的载荷长这样：

```jsonc
// content[0].text 解析后
{ "ok": true, "control": "agent", "tabId": "tab-1a2b", "url": "https://example.com" }
// content[1]，只有截图类工具才有
{ "type": "image", "mimeType": "image/jpeg", "data": "<base64>" }
```

`control` 是 `agent` / `shared` / `handoff`：用户点了「接管」就是 `shared`，脚本还能继续，但页面已经不归它独占。

## 5. 版本

**SDK 版本号和 App 版本号同号**：`browserpilot-sdk==0.24.*` 对应 `v0.24.0`。

- 已经装好的桌面版优先级更高：用户装的是 0.20，SDK 是 0.19，**用 0.20**，打一条版本不一致的警告
- `BROWSERPILOT_STRICT_VERSION=1` 时改为报错，适合要求可复现的 CI
- 连上正在运行的实例时拿不到结构化版本号，SDK 不猜

## 6. 进程模型

BrowserPilot 是**单实例**应用（`app.requestSingleInstanceLock()`，`userData` 固定为
`%APPDATA%\BrowserPilot`）。注意这里限制的是**进程数**，不是窗口数：

- 窗口可以有很多，**一个环境一扇窗口**，一扇窗口里可以有很多标签。`env_create` / `env_open`
  就是开窗口，想并行几套登录态就开几个环境
- 限制在于：一个 App 进程只有一个 MCP 端点、一份 token、一套全局设置。不能同时跑两份 App，
  也拿不到进程级隔离（Playwright 每 `launch()` 一次是一个独立进程，这里不是）
- 已经有一个实例在跑，SDK 就连上去，绝不拉起第二个（第二个会因为锁自己退出）
- SDK 启动的进程 **detached**，脚本崩了浏览器不会被带走——这是用户日常在用的浏览器
- `close()` 只关自己打开的环境；连的是别人的实例时什么都不做

写批量脚本时要知道的全局限制（`settings_set` 可以改）：

| 设置 | 默认 | 影响 |
| --- | --- | --- |
| `maxLiveTabs` | 4 | 每个窗口的活跃页面数，超出的按最久未用休眠 |
| `tabHibernateMinutes` | 15 | 非活动标签多久后休眠 |
| `headlessLimit` | 3 | 同时无头的窗口数 |

休眠会丢掉视图，唤醒时页面重载，脚本手里的 DOM 状态就没了。
一次开很多标签的脚本会撞上这条，先把它调大。另见「一个环境一扇窗口」带来的好处：
cookie 隔离不用开新进程，`env_create` 就够。

## 7. API

**时间参数一律用秒**：`timeout`、`poll`、`delay`、`wait` 的单位都是秒，工具层也是。
Go 用 `time.Duration`，单位写在类型里（`500 * time.Millisecond`）。

概念对照：

| Playwright | BrowserPilot |
| --- | --- |
| `browser.newPage()` | `tab_open`，返回全局唯一的 `tab-` |
| `browser.newContext()` | 环境（`env-`），一套 cookie / 登录态 |
| `page.goto(url)` | `page_navigate`（内部已经等到 load 完成） |
| `locator.click()` | `page_click`，按 text → role+name → xpath/selector 的顺序 |
| `locator.fill()` | 点击 → 全选 → `page_type {entry:"paste"}`（**三步**，见下） |
| `locator.pressSequentially()` | `page_type`，在光标处追加 |
| `expect(locator)` | `page_wait`（页内 `MutationObserver` 零轮询等待元素出现/消失） |
| `page.waitForLoadState()` | `page_wait`（`state: "load"`） |
| `page.screenshot()` | `page_screenshot`，返回图片字节（默认 100px APCA 坐标网格 JPEG） |
| `page.content()` | `page_source` |
| `page.evaluate()` | `page_script` |
| `page.frames()` / `frameLocator()` | `page_script` 枚举 iframe + `frame` 参数（App 只按 URL 片段进 iframe） |
| `page.waitForFunction()` | `page_script` 轮询，SDK 侧实现，主文档和 iframe 都能等 |
| `context.cookies()` / `addCookies()` | `cookie_list` / `cookie_set` / `cookie_remove`，按环境隔离 |

`fill()` 为什么是三步：`page_type` 底层用 `Input.insertText`，**只在光标处插入、不清空**已有内容。
要 Playwright 的「覆盖」语义，必须先点进控件、全选、再插入。

### iframe 为什么要显式进

App 的 `page_query` / `page_wait` 只看主文档，所以 `count()` 遇到 iframe 里的元素会直接返回 0。
进 iframe 的办法是 `page_click` / `page_type` / `page_hover` / `page_script` 的 `frame` 参数，
值是 frame URL 的一段。SDK 把它包成 `Frame`：

```python
page = bp.tab(tab_id)                      # 先明确绑到哪个标签，别用 bp.locator()
frames = page.frames()                      # 跨域也能列：读的是父文档里的 <iframe>
frame = page.frame_locator('iframe#editor') # 解析 src，得到 frame 片段
frame.locator('#save').click()              # 点击 / 输入 / 悬停走 App 的 frame 通道
frame.count('#row')                         # 计数 / 文本 / 可见性 / 等待走 page_script
frame.wait_for('#saved')                    # page_wait 不进 frame，SDK 轮询
page.wait_for_function("document.title.includes('已保存')")  # 纯条件等待
```

`wait_for_function` 接受表达式（`document.readyState === 'complete'`）或函数
（`() => ...`），函数会被调用；超时抛 `NotFoundError`。它同样支持 `frame`。
`upload` / `inspect` / `watch` 没有 frame 参数，传进 frame 里的定位器会直接报错，不会静默落到主文档。
同一个 URL 的多个 iframe 会命中第一个（App 的匹配规则），需要精确就用更长的片段。

### 报错会说清楚原因

定位失败时 SDK 会补一句：到底是在某个 iframe 里、被遮罩挡住，还是主文档里就没有。
排查顺序和它提示的顺序一致：先看 `frames()`，再看 `page_overlay`。

### 弹窗、遮罩和人工交接

弹窗默认不会卡住标签：alert 自动关，confirm 返回取消，prompt 返回 null。
只有当某个确认框必须点「确定」时，才提前放策略：

```python
page.accept_dialog(once=True)   # 只作用于下一个弹窗
page.get_by_role('button', name='删除').click()
```

点了没反应，先怀疑遮罩：`page.overlays()` 看广告 iframe / 全屏遮罩，`page.dismiss_overlays()` 清掉。
等元素文字或位置变化用 `page.watch(target, timeout=...)`；页面内查找用 `page.find(text)`（Ctrl+F 语义）。
文件上传用 `page.upload(paths, target)`，不弹系统选择框。需要人接手时 `page.handoff('提示')`，
要防止用户误操作时 `page.lock()` / `page.unlock()`。

### cookie 导出与注入

按环境隔离，掉登录时不用重扫：导出后存起来，下次注回去。

```python
saved = bp.cookies(env='env-default')      # 也可以 page.cookies()，自动带本环境的 env
json.dump(saved, open('cookies.json', 'w'))
# 下次
bp.add_cookies(json.load(open('cookies.json')), env='env-default')
bp.clear_cookies(name='sid', env='env-default')
```

### 现在封装了哪些操作

浏览器层（Playwright 风格）：

| 分类 | 方法 |
| --- | --- |
| 导航 | `goto` `reload` `back` `forward` `waitForLoad` `url` `title` |
| 定位 | `locator` `xpath` `getByText` `getByRole` `getByLabel` `getByPlaceholder` `getByTestId` `frames` `frameLocator` `frame` |
| 交互 | `click` `fill` `type` `press` `hover` `select` `scroll` `scrollTo` `upload` |
| 等待 | `waitFor` `waitForText` `expectText` `waitForFunction` `watch` |
| 诊断 | `find` `findStop` `inspect` `overlays` `dismissOverlays` `consoleLogs` `netRecent` |
| 弹窗与交接 | `dialogs` `acceptDialog` `dismissDialog` `lock` `unlock` `handoff` |
| 读取、批处理与代发 | `count` `isVisible` `textContent` `content` `tree` `batch` `extractDoc` `fetch` `expectDownload` `screenshot` |
| 事件 | `on` `waitForResponse`（response / request / navigation / console / loading） |
| 标签 | `bringToFront` `close` |

环境与客户端层：

| 方法 | 说明 |
| --- | --- |
| `bp.environments()` | 列出所有环境 |
| `bp.environment(id)` | 取一套环境：`open` / `close` / `newPage` / `pages` |
| `bp.newPage({env})` / `bp.pages()` | 开标签、列标签 |
| `bp.tab(id)` | 按标签 id 明确绑定一个 Page（别用 `bp.locator()` 猜第一页） |
| `bp.sessions` | `list` / `save` / `restore` / `clear`：关窗口时保存的标签组 |
| `bp.plugins` | `list` / `install` / `run`（支持 `task`）/ `runBatch` / `cancel` / `export` / `delete`（支持 `keepData`）/ `record` |
| `bp.net` | `captureStart` / `captureStop` / `captureList` / `get` / `recent` / `export` / `mock`：抓包会话、免开启近期脱敏请求观测与规则改包 |
| `bp.downloads` | `list` / `directory` / `expect` / `awaitResult` / `cancel`（底层 `download_manage`）：下载队列与按标签预约保存路径 |
| `bp.clipboardRead()` / `clipboardWrite()` | 系统剪贴板（中文走剪贴板比逐键输入稳） |
| `bp.permissions(env)` / `bp.passwords(env)` | 站点权限、已保存登录（只有站点和账号） |
| `bp.cookies()` / `addCookies()` / `clearCookies()` | 导出、注入、清 cookie（按环境；`page` 上同名方法自动带 env） |
| `bp.events()` / `bp.on(type, fn)` | 事件流（长轮询，`seq` 续传） |
| `bp.call(tool, args)` | 直接调任意工具，不做封装 |

底层 99 个原子工具（14 个核心 + 85 个按需检索）都能从 `bp.call` / `page.call` 直接调：多任务与完整生命周期 `.zip` 插件（安装、按任务运行、实时取消、批量并发、录制工程、导出卸载）、市场、历史、书签、下载、网络抓包、在线文档提取、同站请求代发、每环境代理、环境与分组管理。

### 事件与等响应

`page.on(event, handler)` 返回取消函数，三个语言用同一组事件名：
`response` / `request`（订阅时自动 `net_capture_start`）、`navigation` / `console` / `loading`。
抓包按订阅计数，最后一个取消才 `net_capture_stop`；取消会立刻结束在途的长轮询。
Node 的 `on()` 是 async 的，`await` 返回时抓包已经挂好；Python / Go 的 `on()` 同步阻塞到挂好为止。

```python
off = page.on('response', lambda event: print(event.payload['status'], event.payload['url']))
page.goto('https://example.com')
off()

res = page.wait_for_response('api/user', timeout=10)   # 返回前抓包已经挂好
```

`waitForResponse()` 会先挂好抓包再开始等，所以「先等、再导航」不会漏掉首批请求；
字符串按 URL 子串匹配，也可以传正则（Go 用 `string` 或 `*regexp.Regexp`）。
超时抛 `NotFoundError`（Go 用 `IsNotFoundError` 判断）。更细的匹配条件（方法、状态码）
用 `page.on('response', ...)` 自己筛。

### 底层 CDP

`page_cdp_batch` 就是原样的 Chrome DevTools Protocol，SDK 封成 `page.cdp()` / `page.cdpBatch()`：

```js
await page.cdp('Emulation.setTimezoneOverride', { timezoneId: 'America/New_York' })
await page.cdp('Emulation.setUserAgentOverride', { userAgent: 'MyUA/1.0' })
const metrics = await page.cdp('Page.getLayoutMetrics')

// 多条命令共用一次 debugger 会话，delay 是每条之后等多久，秒（上限 5）
await page.cdpBatch([
  { method: 'Emulation.setDeviceMetricsOverride', params: { width: 375, height: 667, deviceScaleFactor: 2, mobile: true } },
  { method: 'Runtime.evaluate', params: { expression: 'innerWidth' }, delay: 0.5 }
])
```

Python 是 `page.cdp(method, params)` / `page.cdp_batch([...])`，Go 是 `page.CDP(ctx, method, params)` / `page.CDPBatch(ctx, []CDPCommand{...})`。

实测（0.20.0）：`setTimezoneOverride` 之后 `Intl.DateTimeFormat().resolvedOptions().timeZone` 立刻从
`Asia/Shanghai` 变成 `America/New_York`；`setUserAgentOverride` 之后 `navigator.userAgent` 立即变化；
批量里混 `Runtime.evaluate` 也能拿到返回值。

有了这条通道，`Fetch` 拦截改写、`Emulation` 系列、`DOM` / `Page` 域都不用等 SDK 封装。
App 的 debugger 是引用计数 + 20 秒空闲保活的温热租约，和 `net_capture_start` 抓包共存，不会互相踢掉。

### 一条命令跑一遍

```bash
cd sdk/node && node build.mjs
node sdk/scripts/demo.mjs
```

它会新建一套临时环境（需要先有一个在跑的 App），依次验证：列环境、建环境、开标签、导航、
填表点按钮、等文字、数元素、可见性、执行脚本、无障碍快照、截图、页面 console、超时报错、
事件通道、网络抓包、历史隔离、每环境网络配置，最后把环境删掉。

最近一次在装好的 0.21.0 上跑：**16/16 步通过，约 4 秒**，截图 11925 字节（默认带 100px 坐标网格）。

## 8. 已知限制

| 限制 | 原因 | 现状 |
| --- | --- | --- |
| `goto()` 不知道「网络空闲」 | 只有 `did-stop-loading` | 用 `waitForLoadState()` 或 `locator.waitFor()`；也可以等 `tab.navigation` 事件，或 `waitForResponse()` 等具体请求 |
| `waitForResponse()` 只按 URL 匹配 | 事件载荷里只有 url / status / mimeType / reqId | 要按方法或状态码筛，就用 `page.on('response', ...)` 自己判断 |
| Linux 无头仍需 `Xvfb` | Electron 起 BrowserWindow 需要 display | CI 里 `xvfb-run`；SDK 在 `DISPLAY` 缺失时给出明确提示 |
| 二进制没有代码签名 | 项目本身如此 | macOS 首次运行可能需要 `xattr -cr` |
| 一次只能有一个 App 实例 | 单实例锁 | 并发测试靠「环境」隔离，不靠进程隔离 |

## 9. 验证

单元测试对假服务端跑，三套都不需要真机（CI 的 `sdk` job 就是这三条命令）：

```bash
cd sdk/node   && node build.mjs && node test/sdk.test.mjs      # 53
cd sdk/python && python -m unittest discover -s tests          # 89
cd sdk/go     && go test ./...                                 # 全套通过
```

真机冒烟对着正在运行的 BrowserPilot 跑，三个语言各一条：

```bash
node sdk/scripts/smoke.mjs
python sdk/python/scripts/smoke.py
cd sdk/go && go run ./cmd/smoke
```

默认读系统的 `mcp.json`；换端点用 `BROWSERPILOT_MCP_FILE` 指。每个脚本都做同一串动作：
连端点 → 开标签 → 导航到 example.com → 截图 → `waitForText('Example')` → `count('p')` → 收 3 秒事件。

最近一次三语言真机结果（App v0.21.0）：Node 814ms、Python 811ms、Go 705ms，
截图都是 109233 字节（默认带 100px 坐标网格），事件 6–7 条（`tab.navigation` / `tab.title` / `tab.loading` / `tab.favicon` / `page.console`）。

工具目录快照用脚本生成，别手改：

```bash
node sdk/scripts/dump-tools.mjs     # → sdk/spec/tools.json（99 个原子工具）
```

发版前对齐三个语言的版本号（和根 `package.json` 同号）：

```bash
node sdk/scripts/sync-version.mjs   # → node/package.json、version.ts、pyproject.toml、install.py、go/version.go、spec/versions.json
```

### 高级效果演示

```bash
python sdk/python/scripts/showcase.py            # 读系统默认 mcp.json
python sdk/python/scripts/showcase.py --mcp x    # 指定端点
```

四段，跑完自动清理：

1. **CDP 组合伪装**：时区 + UA + 设备型号一次下发，页面里读 Intl / navigator.userAgent /
   screen.width / devicePixelRatio 验证（注意 mobile:true 时布局视口固定 980px，设备宽度看 screen.width）
2. **net_mock 改包**：把 example.com/api/demo 的响应换成假 JSON，页面拿到的就是假的
3. **多环境并行**：两套环境各自伪装不同时区（Europe/London / Asia/Tokyo），同时跑、互不影响
4. **插件（`.zip`）**：运行已安装的 `.zip` 插件 → `plugin_batch` 两行并发

上次实测：四段全过，插件跑一遍 ok=True，批量 2 行 2 成功。

## 10. 目录

```
sdk/
  spec/tools.json        工具快照（名字、描述、参数 schema），由 dump-tools.mjs 从运行中的 App 生成
  spec/versions.json     SDK 版本 → App 版本
  python/                pip 包
  node/                  npm 包
  go/                    Go module
  scripts/               smoke.mjs / dump-tools.mjs / sync-version.mjs
```
