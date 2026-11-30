---
title: 常见失败与数据位置
description: 选择器匹配多个、等待超时、跨域 iframe、MCP 401、工具找不全、单环境代理、流媒体下载排错，以及全平台本机数据路径总表。
---

# 常见失败与数据位置

大多数失败直接看工具返回的错误信息与自动附带的现场截图（`errorShot`）就能定位；工作流失败则打开「**运行记录**」查看停止节点、错误详情与 HAR 抓包。

## 1. 元素定位与脚本执行

### 「匹配到 N 个元素」

点击、输入、下拉选择必须**恰好命中 1 个元素**；命中多个时直接报错，不盲点第一条。

- 先用 `page_query` 查看每个候选节点的 `index`、可见文字与坐标矩形。
- 用 `within` 限定父容器（支持 `:has-text("...")`）、传 `index` 取第几项（从 0 开始），或改用 `role` + `name` / `label` 精确锁定。

### 「超时未出现」或元素在 iframe / Shadow DOM 内

- 给定位器加 `pierce: true` 可穿透开放 Shadow DOM 与同源 iframe，顶层未命中时还会自动检索跨域 iframe（OOPIF）。
- 若要显式在指定跨域 iframe 内点击、输入或跑脚本，传 `frame` 参数（填子框架 URL 的一段，如 `"checkout"`），或在 SDK 中使用 `page.frameLocator(...)`。
- 若元素被固定顶栏或广告遮罩挡住，先调 `page_overlay { "action": "dismiss" }` 或 `page_scroll` 把元素滚到视口中央。

### `page_script` 执行报错

`page_script` 的 `source` 接收的是 **JavaScript 表达式**，不是裸函数体：

- 错误写法：`return { title: document.title }`
- 正确写法：`(() => ({ title: document.title }))()`

（注：可视化工作流里的「页面脚本」节点已自动包裹异步函数，可以直接写 `return`。）

## 2. MCP、SDK 与 CLI 连接问题

### 客户端只看到 13 个工具？

这是正常的默认行为：BrowserPilot 默认开启**按需检索（`search`）**模式以节省模型上下文。让 Agent 调用 `search_tools`（例如 `{"query": "cookie"}` 或 `{"query": "captcha"}`）即可查到对应工具与完整参数定义；也可在 **设置 → 通用 → 工具列表** 切为「全部」一次暴露全部 102 个工具。

### `401 Unauthorized` 或连接拒绝

1. 确认 BrowserPilot 桌面端正开着，且 **设置 → 通用 → MCP** 已开启。
2. 从本机 `mcp.json` 读取最新 `url` 与 `token`（修改端口会重写该文件）：
   - Windows：`%APPDATA%\BrowserPilot\mcp.json`
   - macOS：`~/Library/Application Support/BrowserPilot/mcp.json`
   - Linux：`~/.config/BrowserPilot/mcp.json`
3. 若机器开启了全局系统代理导致回环地址被拦截，请为 `127.0.0.1` 配置直连（官方 CLI 与三语言 SDK 已默认绕过系统代理直连回环端口）。

### CLI 中文参数解析失败

Windows 命令行转义容易破坏引号与非 ASCII 字符。请始终把参数保存为 UTF-8（无 BOM）JSON 文件，使用 `browserpilot call <工具名> --json-file args.json`。

## 3. 流媒体保存与验证码

- **视频保存（`page_save_media`）**：B 站、抖音、YouTube 等 DASH 双轨流与 m3u8 清单首次合并时会自动下载 `ffmpeg` 到用户数据目录下的 `tools/`；若遇到加密 Worker 流无法抓轨，可改用 `page_record_video` 实时录制视频元素。
- **验证码**：极验 v4 滑块直接调 `captcha_solve`（按 `cv → ddddocr → onnx` 自动降级并拟人拖拽重试）；英文数字图用 `captcha_read`（需本机 Python 安装 `ddddocr`）；点选或棋牌类用 `captcha_panel` 截图交由视觉模型换算点击，或调 `page_handoff` 交给人完成。

## 4. 本机数据目录总表

所有数据均保存在本机用户配置目录（Windows 为 `%APPDATA%\BrowserPilot`，macOS 为 `~/Library/Application Support/BrowserPilot`，Linux 为 `~/.config/BrowserPilot`）：

| 内容 | 相对路径 |
| --- | --- |
| MCP / API 端点与令牌 | `mcp.json` |
| 环境列表、标签分组、全局设置 | `envs.json`、`groups.json`、`settings.json` |
| 已安装工作流与运行记录 | `workflows/`、`runs.json`、`runs/`（失败截图与 HAR） |
| 单环境独立数据（历史库、网络代理等） | `profiles/<env-id>/browserpilot/`（含 `history.db`、`network.json`） |
| 单环境 Chromium 登录态分区 | `Partitions/<env-id>/`（或环境对应 profile 分区） |
| 现场截图与导出 CSV | `screenshots/`、`exports/` |
| 自动下载的 ffmpeg | `tools/` |
| 网页下载、保存媒体与窗口录屏 | 系统默认下载目录（可在设置或通过 `download` 工具修改） |

整目录拷贝即可完成完整备份（卸载程序默认保留该目录不删除）。注意 `env_export` 导出的 Cookie JSON 为明文凭据，仅限本机迁移使用。
