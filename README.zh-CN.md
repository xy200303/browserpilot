<div align="center">
  <img src="resources/icon.svg" width="76" height="76" alt="BrowserPilot Logo" />
  <h1>BrowserPilot</h1>
  <p><strong>你已经登录的浏览器，Agent 与自动化脚本接着用。</strong></p>
  <p>
    登录态留在独立的本机环境里。人在窗口里完成登录或核验，<br />
    Agent、SDK 与支持多任务和完整生命周期的 <code>.zip</code> 插件在同一扇窗口里继续执行，不重开无头浏览器，不搬运 Cookie，人随时一键接管。
  </p>

  <p>
    <a href="https://browser.xyun.dev/"><img src="https://img.shields.io/badge/Website-browser.xyun.dev-2563eb?style=flat-square" alt="Website" /></a>
    <a href="https://github.com/xy200303/browserpilot/releases/latest"><img src="https://img.shields.io/github/v/release/xy200303/browserpilot?style=flat-square&color=0f172a" alt="Release" /></a>
    <a href="https://browser.xyun.dev/guide/quickstart"><img src="https://img.shields.io/badge/MCP-99_Atomic_Tools-2563eb?style=flat-square" alt="99 MCP Tools" /></a>
    <a href="https://browser.xyun.dev/guide/sdk"><img src="https://img.shields.io/badge/SDK-Python_%7C_TS_%7C_Go-0f172a?style=flat-square" alt="Python | TS | Go SDK" /></a>
    <img src="https://img.shields.io/badge/Platform-Win_%7C_macOS_%7C_Linux-475569?style=flat-square" alt="Windows | macOS | Linux" />
  </p>

  <p>
    <a href="https://browser.xyun.dev/">官网</a> ·
    <a href="https://browser.xyun.dev/guide/quickstart">快速上手</a> ·
    <a href="https://browser.xyun.dev/guide/sdk">SDK 文档</a> ·
    <a href="https://browser.xyun.dev/guide/plugins">插件体系</a> ·
    <a href="https://github.com/xy200303/browserpilot/releases/latest">安装包下载</a> ·
    <a href="https://github.com/xy200303/browserpilot-market">插件市场</a> ·
    <a href="skills/browserpilot/SKILL.md">SKILL.md</a>
  </p>

  <p>
    <a href="README.md">English</a> · <strong>简体中文</strong>
  </p>
</div>

---

## 10 秒真实运行演示

[![在问卷星在线考试里自动读题、作答并拿到 100 分](website/public/demos/run-poster.jpg)](https://browser.xyun.dev/#demo)

> 打开一份在线试卷，Agent 在真实桌面窗口里逐题读题、勾选答案、提交交卷，5 题全对拿到 100 分（10 秒实录，可在 [官网首页](https://browser.xyun.dev/#demo) 播放，原片见 [run.mp4](website/public/demos/run.mp4)）。

---

## 为什么做 BrowserPilot？

手写 Playwright 脚本难维护登录态，遇到短信或扫码很难平滑交给人；普通浏览器扩展类 MCP 多账号容易串 Cookie，每次重复跑还要消耗大量模型 Token。BrowserPilot 把四件事合进同一个桌面浏览器进程：

1. **同窗口人机共驾（`agent` ⇄ `handoff` ⇄ `shared`）**
   Agent 操作时页面自动覆盖防误触遮罩，人点「**接管**」立即拿回控制权且不断连；遇到扫码、短信或支付核验，调 `page_handoff` 自动收起遮罩并提示真人介入，完成后继续执行。
2. **多套隔离环境 + 单环境独立代理**
   每套环境对应独立的 Chromium 持久分区与独立窗口，关窗不掉登录。支持通过 `network_set` 按环境实时下发 HTTP/SOCKS 代理、PAC、User-Agent、语言、时区与 WebRTC 策略，多账号互不干扰。
3. **低延迟、省 Token 的四种驱动入口**
   同时提供本机 Streamable HTTP **MCP**（`/mcp`，初始只暴露 14 个核心工具，其余 85 个通过两级 `search_tools` 紧凑检索）、类 Playwright 的 **Python / TypeScript / Go SDK**（`/api/*`）与跨平台 **CLI**。底层配备 CDP 20 秒温热连接池、自动去重与增量 `diff` 的无障碍元素树 `page_tree`、单次往返批量动作 `page_batch` 以及主进程纯内存 APCA 坐标网格 JPEG 截图。
4. **支持多任务与完整生命周期的 TypeScript `.zip` 插件**
   首次让 Agent 逐步探路，跑通后用 `plugin_record` 或 `browserpilot-sdk/plugin` 的 `definePlugin` 封装为站点插件包：同一个 `.zip` 插件可声明多项子任务（`tasks[]`，如登录检查、新建草稿、导出报表）及完整生命周期钩子（`onInstall`、`onUpgrade`、`onUninstall`、`beforeTask`、`afterTask`）与独立持久化存储 `ctx.storage`（`plugin-data/<slug>`），日常由 `plugin_run` / `plugin_batch` 直接执行，**重复运行零大模型 Token 消耗**。

---

## 60 秒快速开始

### 1. 安装桌面端

前往 [GitHub Releases](https://github.com/xy200303/browserpilot/releases/latest) 下载对应系统安装包并打开（MCP 默认监听 `127.0.0.1:39221`）：

| 平台 | 发布产物 | 首次启动提示（暂未商业代码签名） |
| --- | --- | --- |
| **Windows x64** | `BrowserPilot.Setup.<版本>.exe` / `win.zip` | SmartScreen 弹窗点「更多信息 → 仍要运行」 |
| **macOS (Apple Silicon)** | `BrowserPilot-<版本>-arm64.dmg` / `arm64-mac.zip` | 拖入应用程序后执行 `xattr -cr /Applications/BrowserPilot.app` |
| **Linux x64** | `BrowserPilot-<版本>.AppImage` / `amd64.deb` | `chmod +x` 直接运行（需图形桌面或 `Xvfb`） |

### 2. 选择你的接入方式

#### 方式 A：一句话让 AI Agent 全自动安装并接入（桌面端 + Skill + MCP）

直接把下面这段话发给 Claude Code、Cursor、Codex、Kimi Code、WorkBuddy 或 CodeBuddy（本机没装桌面端也会自动下载拉起；已安装则可在应用内点 **设置 → 通用 → 复制提示词**）：

```text
请帮我完整安装并接入最新版 BrowserPilot：1) 若本机尚未安装，从 https://api.github.com/repos/xy200303/browserpilot/releases/latest 下载当前系统安装包（Windows x64 解压 BrowserPilot-*-win.zip 到 %LOCALAPPDATA%\Programs\BrowserPilot 并启动 BrowserPilot.exe；macOS arm64 解压 BrowserPilot-*-arm64-mac.zip 将 BrowserPilot.app 放入 /Applications 执行 xattr -cr 后启动；Linux x64 下载 BrowserPilot-*.AppImage 赋权启动），并将应用内 resources/cli 加入 PATH；2) 读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 安装到你的用户级 skills 目录；3) 等待并读取本机 mcp.json（Windows: %APPDATA%\BrowserPilot\mcp.json，macOS: ~/Library/Application Support/BrowserPilot/mcp.json，Linux: ~/.config/BrowserPilot/mcp.json），只将名为 browserpilot 的 Streamable HTTP MCP（含 Bearer token）注册到你的配置中，不要改动其它 MCP；完成后调用 env_list 验证就绪。
```

#### 方式 B：用 Python / TypeScript / Go 编写脚本（官方 SDK）

SDK 默认读取本机 `mcp.json` 连接本地 `/api/*`（未打开时自动拉起桌面端，无需另装 Chromium）；若需控制远程服务器上的实例，传入 `api` 与 `token`（或设置环境变量 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`）即可切换（完整文档见 [sdk/README.md](sdk/README.md)）：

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
    print("可交互元素树:\n", page.tree(mode="interactive", max_lines=20))
    shot = page.screenshot()  # 默认 1x CSS 分辨率 + 100px APCA 自适应坐标网格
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

#### 方式 C：跨平台命令行（CLI）

CLI 二进制位于安装目录的 `resources/cli/browserpilot`（Windows 为 `browserpilot.exe`）。本机默认自动读取 `mcp.json` 调 `/api/*`（窗口未开会自动拉起）；加 `--api <地址> --token <令牌>` 可调用远端实例：

```bash
browserpilot tools                                                  # 列出全部 99 个原子工具
browserpilot search 文档                                            # 按关键词检索工具紧凑摘要
browserpilot schema plugin_run                                      # 查看完整 JSON Schema
browserpilot call plugin_run --plugin page-title --task metadata    # 按任务执行已安装插件
```

---

## 核心能力一览

| 模块 | 关键设计 |
| --- | --- |
| **高速定位、`page_tree` 与 `page_batch`** | 支持 `text`、`role` + `name`、`label`、CSS、XPath 与元素树编号 `ref`；底层走 Blink C++ `queryAXTree` 快速通道、页内 `MutationObserver` 零轮询等待（`page_wait`）与单次 `Input.insertText` 批量输入；`page_batch` 单次往返执行多步动作并支持 `returnTree` / `finalTree` 捎带无障碍元素树。 |
| **多任务与完整生命周期 `.zip` 插件** | 标准 TS 工程打包为 `.zip`（`manifest.json` 声明 `tasks[]` + 单文件 `dist/index.js` + `assets/`），支持事务级 `onInstall`/`onUpgrade` 失败自动回滚、`onUninstall`、`beforeTask`/`afterTask`、升级不丢数据的独立 `ctx.storage`（`plugin-data/<slug>`）、子任务级 `matches` 网址挂载、实时取消与四通道结果工作台。 |
| **在线文档提取与同站代发** | `page_extract_doc` 自动滚屏去重提取腾讯文档、飞书文档、Notion 等虚拟列表与 Canvas 在线表格的完整 Markdown 与表格数组；`page_fetch` 在真实登录态下代发请求并把本机文件分片塞入页面 `FormData`，零 Cookie 明文暴露。 |
| **主进程 APCA 网格与窗口截图录屏** | `page_screenshot` 在主进程直接操作 BGRA 位图叠加 APCA 100px 坐标网格并输出 `1x` JPEG（零渲染进程 IPC，支持 `returnImage: false` 仅落盘零图片 Token），配合 `shotId` 读数即点；`window_screenshot` 合成整窗界面；`window_record` 录制窗口 MP4。 |
| **全平台流媒体保存** | `page_save_media` 分层提取站点直链、B 站 / 抖音 / YouTube DASH 双轨自动合并 MP4、m3u8 转封装（首次自动拉取 `ffmpeg`），加密流支持 `page_record_video` 实时录制。 |
| **免配置近期请求观测与单次下载预约** | `net_recent` 免开启抓包即可查看最近 XHR/Fetch 结构并自动脱敏 `Cookie`/`Authorization`；`net_capture_*` 采集完整响应体与 HAR；`download_manage`（`expect`/`await`）按标签并发安全预约落盘路径并返回 MD5/SHA-256。 |
| **数据与隐私管理** | 历史记录（每环境独立 SQLite）、书签、会话恢复、Cookie 增删导出、系统密钥环加密的密码自动填充，均支持界面与工具双向管理。 |

---

## 插件中心与多任务 `.zip` 插件包

点击地址栏右侧「**插件**」即可唤出当前网页匹配的子任务快捷面板，或进入插件中心浏览 [xy200303/browserpilot-market](https://github.com/xy200303/browserpilot-market) 并直接将编译好的 `.zip` 插件包拖入窗口安装。BrowserPilot 将自身的自动化包统一称为「**插件（Plugin）**」（把谷歌 Chrome 的 `.crx` 区分称为「扩展」）；开发者与 Agent 可直接基于 [examples/plugin-template](examples/plugin-template) 编写多任务与生命周期插件，也可通过 `plugin_record` 将现场跑通的操作录制成标准 TS 插件源码工程。

---

## 本地开发与项目结构

```bash
npm install
npm run dev            # 启动 Electron 开发热更新
npm run typecheck      # Node 主进程 + Web 渲染层类型检查
npm run i18n:check     # 中英国际化词条完整性检查
npm run tools:check    # 99 个原子工具检索别名校验
npm run cli:build      # 编译 Go CLI
npm run build          # 构建生产产物
npm run dist:win       # 打包安装器（macOS 用 dist:mac，Linux 用 dist:linux）
```

官网与文档位于 `website/`（Fumapress），执行 `cd website && npm ci && npm run dev` 本地预览。

```text
├── src/main/          # Electron 主进程：多环境窗口、高速定位、温热 CDP、主进程 APCA 网格、流媒体管线
│   ├── media/         #   video / image / audio / canvas 流媒体提取与合并
│   └── services/      #   MCP 与 /api 服务、多任务 .zip 插件运行时、99 工具目录、单环境网络配置、SQLite 存储
├── src/preload/       # 隔离桥接与页面上下文信号
├── src/renderer/      # React 19 + Tailwind v4 Cockpit 桌面界面（主界面、浮层、侧栏、插件中心、设置）
├── examples/          # 多任务 + 完整生命周期 TypeScript 插件模板（examples/plugin-template）
├── cli/               # 跨平台 Go 命令行（连接 /api 程序面）
├── sdk/               # 官方 Python / TypeScript / Go SDK、插件类型与工具 Schema 快照
├── skills/            # Agent 技能说明（SKILL.md）
└── website/           # 官网与双语文档（https://browser.xyun.dev）
```

---

## 反馈与说明

- 源码公开可读；仓库当前未附开源再分发 `LICENSE`，商业再分发前请先联系作者确认授权。
- 问题反馈与功能建议欢迎提交 [GitHub Issues](https://github.com/xy200303/browserpilot/issues)。
