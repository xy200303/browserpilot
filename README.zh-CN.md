<div align="center">
  <img src="resources/icon.svg" width="76" height="76" alt="BrowserPilot Logo" />
  <h1>BrowserPilot</h1>
  <p><strong>你已经登录的浏览器，Agent 与自动化脚本接着用。</strong></p>
  <p>
    登录态留在独立的本机环境里。人在窗口里完成登录或核验，<br />
    Agent、SDK 与工作流在同一扇窗口里继续执行——不重开无头浏览器，不搬运 Cookie，人随时一键接管。
  </p>

  <p>
    <a href="https://browser.xyun.dev/"><img src="https://img.shields.io/badge/Website-browser.xyun.dev-2563eb?style=flat-square" alt="Website" /></a>
    <a href="https://github.com/xy200303/browserpilot/releases/latest"><img src="https://img.shields.io/github/v/release/xy200303/browserpilot?style=flat-square&color=0f172a" alt="Release" /></a>
    <a href="https://browser.xyun.dev/guide/quickstart.html"><img src="https://img.shields.io/badge/MCP-105_Tools-2563eb?style=flat-square" alt="105 MCP Tools" /></a>
    <a href="https://browser.xyun.dev/guide/sdk.html"><img src="https://img.shields.io/badge/SDK-Python_%7C_TS_%7C_Go-0f172a?style=flat-square" alt="Python | TS | Go SDK" /></a>
    <img src="https://img.shields.io/badge/Platform-Win_%7C_macOS_%7C_Linux-475569?style=flat-square" alt="Windows | macOS | Linux" />
  </p>

  <p>
    <a href="https://browser.xyun.dev/">官网</a> ·
    <a href="https://browser.xyun.dev/guide/quickstart.html">快速上手</a> ·
    <a href="https://browser.xyun.dev/guide/sdk.html">SDK 文档</a> ·
    <a href="https://github.com/xy200303/browserpilot/releases/latest">安装包下载</a> ·
    <a href="https://github.com/xy200303/browserpilot-market">工作流市场</a> ·
    <a href="skills/browserpilot/SKILL.md">SKILL.md</a>
  </p>

  <p>
    <a href="README.md">English</a> · <strong>简体中文</strong>
  </p>
</div>

---

## 13 秒真实运行演示

[![在问卷星在线考试里自动读题、作答并拿到 100 分](website/public/demos/run-poster.jpg)](https://browser.xyun.dev/#demo)

> 打开一份在线试卷，Agent 在真实桌面窗口里逐题读题、勾选答案、提交交卷，5 题全对拿到 100 分（13 秒实录，可在 [官网首页](https://browser.xyun.dev/#demo) 播放，原片见 [run.mp4](website/public/demos/run.mp4)）。

---

## 为什么做 BrowserPilot？

手写 Playwright 脚本难维护登录态、遇到短信或滑块很难平滑交给人；普通浏览器扩展类 MCP 多账号容易串 Cookie，且每次重复跑都要消耗大量模型 Token。BrowserPilot 把四件事合进同一个桌面浏览器进程：

1. **同窗口人机共驾（`agent` ⇄ `handoff` ⇄ `shared`）**
   Agent 操作时页面自动覆盖防误触遮罩，人点「**接管**」立即拿回控制权且不断连；遇到扫码、短信或支付核验，调 `page_handoff` 自动收起遮罩并提示真人介入，完成后自动续跑。
2. **多套隔离环境 + 单环境独立代理**
   每套环境对应独立的 Chromium 持久分区与独立窗口，关窗不掉登录。支持通过 `network_set` 按环境实时下发 HTTP/SOCKS 代理、PAC、User-Agent、语言、时区与 WebRTC 策略，多账号天然隔离。
3. **四种驱动入口连同一扇窗口**
   同时提供本机 Streamable HTTP **MCP**（默认只暴露 13 个核心工具，其余 92 个通过 `search_tools` 按需检索，不撑爆上下文）、类 Playwright 的 **Python / TypeScript / Go SDK** 以及跨平台 **CLI**。
4. **探索一次，录制成 22 节点工作流**
   第一次让大模型逐步探路，跑通后用 `workflow_record` 录成可视化 JSON 节点图；后续由 `workflow_run` / `workflow_batch` 在主进程直接回放，**日常重复执行零大模型 Token 消耗**。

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

#### 方式 A：一句话交给 AI Agent（MCP + Skill）

把下面这段话发给 Claude Code、Cursor、Codex、Kimi Code、WorkBuddy 或 CodeBuddy（也可在应用内点 **设置 → 通用 → 复制提示词**）：

```text
请安装 BrowserPilot 配套 skill：读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 并安装到你的用户级 skills 目录，再读取本机 BrowserPilot 的 mcp.json（Windows 是 %APPDATA%\BrowserPilot\mcp.json，macOS 是 ~/Library/Application Support/BrowserPilot/mcp.json，Linux 是 ~/.config/BrowserPilot/mcp.json），只把名为 browserpilot 的 MCP 注册到你自己的配置里，其它服务器不要动；完成后用这个 skill 操作 BrowserPilot。
```

#### 方式 B：用 Python / TypeScript / Go 编写脚本（官方 SDK）

SDK 默认读取本机 `mcp.json` 连接本地 `/api/*`（未打开时自动拉起桌面端，无需另装 Chromium）；若需控制远程服务器上的实例，传入 `api` 与 `token`（或设置环境变量 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`）即可切换（完整文档见 [sdk/README.md](sdk/README.md)）：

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
    print("匹配卡片数:", page.count("article"))
    shot = page.screenshot()  # 默认带 100px APCA 自适应坐标网格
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

#### 方式 C：跨平台命令行（CLI）

CLI 二进制位于安装目录的 `resources/cli/browserpilot`（Windows 为 `browserpilot.exe`）。本机默认自动读取 `mcp.json` 调 `/api/*`（窗口未开会自动拉起）；加 `--api <地址> --token <令牌>` 可调用远端实例：

```bash
browserpilot tools                                      # 列出全部 105 个工具
browserpilot search 验证码                               # 按关键词检索工具与参数定义
browserpilot schema workflow_run                        # 查看 JSON Schema
browserpilot call workflow_run --json-file task.json    # 中文参数写进 UTF-8 JSON 文件执行
```

---

## 核心能力一览

| 模块 | 关键设计 |
| --- | --- |
| **精准定位与拟人交互** | 支持 `text`、`role` + `name`、`label`、CSS、XPath 与快照编号 `ref`；要求唯一匹配防误点；支持穿透开放 Shadow DOM 与跨域 iframe（OOPIF）；拖拽与画板绘制带加减速、微抖动与像素落笔校验。 |
| **在线文档提取与同站代发** | `page_extract_doc` 自动滚屏去重提取腾讯文档、飞书文档、Notion 等虚拟列表与 Canvas 在线表格的完整 Markdown；`page_fetch` 在真实登录态下代发请求并把本机文件分片塞入页面 `FormData`，零 Cookie 明文暴露。 |
| **视觉网格与双层预览** | `page_screenshot` 默认叠加按背景自动配色的 APCA 100px 坐标网格，传回 `shotId` 即可直接按图上读数点击，免算 DPR；`window_preview` 合成标签栏、遮罩与弹层整窗画面；支持整窗录屏转 MP4。 |
| **验证码三层引擎** | 极验 v4 滑块内置 `cv`（零依赖视觉算法）→ `ddddocr` → `onnx` 三级自动降级与换图重试；英数验证码支持 OCR；点选/棋牌类由 `captcha_panel` 导出坐标映射图交给视觉模型或交接真人。 |
| **全平台流媒体保存** | `page_save_media` 分层提取站点直链、B 站 / 抖音 / YouTube DASH 双轨自动合并 MP4、m3u8 转封装（首次自动拉取 `ffmpeg`），加密流支持 `page_record_video` 实时兜底录制。 |
| **网络抓包、改包与事件流** | `net_log` 只读观测最近 XHR/Fetch 结构并自动脱敏 `Cookie`/`Authorization`；支持 HAR 导出、`net_mock` 规则改包、按标签预约下载路径并返回 MD5/SHA256（`download` `expect`/`await`），以及 `seq` 长轮询事件流。 |
| **数据与隐私管理** | 历史记录（每环境独立 SQLite）、书签、会话恢复、Cookie 增删导出、系统密钥环加密的密码自动填充，均支持界面与工具双向管理。 |

---

## 工作流市场

点击地址栏右侧「**工作流**」即可浏览与一键安装线上目录 [xy200303/browserpilot-market](https://github.com/xy200303/browserpilot-market) 中的现成工作流（如招聘筛选、B 站视频按 BV 号保存、极验滑块、资讯榜单采集导出 CSV 等）。工作流本身是可读的纯 JSON，应用只单向拉取目录，不上传任何本机数据。

---

## 本地开发与项目结构

```bash
npm install
npm run dev            # 启动 Electron 开发热更新
npm run typecheck      # Node 主进程 + Web 渲染层类型检查
npm run i18n:check     # 中英国际化词条完整性检查
npm run tools:check    # 105 个工具检索别名校验
npm run cli:build      # 编译 Go CLI
npm run build          # 构建生产产物
npm run dist:win       # 打包安装器（macOS 用 dist:mac，Linux 用 dist:linux）
```

官网与文档位于 `website/`（VitePress），执行 `cd website && npm install && npm run dev` 本地预览。

```text
├── src/main/          # Electron 主进程：多环境窗口、页面定位、CDP、流媒体管线、验证码引擎
│   ├── media/         #   video / image / audio / canvas 流媒体提取与合并
│   └── services/      #   MCP 服务、工作流引擎、105 工具目录、单环境网络配置、SQLite 历史库
├── src/preload/       # 隔离桥接与页面上下文信号
├── src/renderer/      # React 19 + Tailwind v4 界面（按图层懒加载：主界面、弹层、侧栏、市场、设置）
├── cli/               # 跨平台 Go 命令行（与 MCP 共用工具契约）
├── sdk/               # 官方 Python / TypeScript / Go SDK 与工具 Schema 快照
├── skills/            # Agent 技能说明（SKILL.md）
└── website/           # 官网与双语文档（https://browser.xyun.dev）
```

---

## 反馈与说明

- 源码公开可读；仓库当前未附开源再分发 `LICENSE`，商业再分发前请先联系作者确认授权。
- 问题反馈与功能建议欢迎提交 [GitHub Issues](https://github.com/xy200303/browserpilot/issues)。
