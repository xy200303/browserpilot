---
icon: Wrench
title: 常见失败与数据位置
description: 定位器匹配多项、跨域 iframe、MCP 401、按需工具检索、流媒体合并排错与全平台本机数据目录总表。
---

绝大多数工具报错直接看返回消息和自动附带的现场截图（`errorShot`）即可定位；插件子任务报错则打开「**运行记录**」查看报错步骤、打印日志与现场截图。

## 1. 元素定位与脚本执行

### 「匹配到 N 个元素」

点击、输入、下拉选择要求**恰好命中 1 个元素**，命中多个直接报错，避免误点。

- 先调 `page_query` 查看各候选元素的 `index`、可见文字与坐标框。
- 用 `within` 限定父容器（支持 `:has-text("...")`）、传 `index` 指定序号（从 0 开始），或改用 `role` + `name` / `label` 锁定。

### 超时未出现或位于 Shadow DOM / iframe 内

- 加 `pierce: true` 可穿透开放 Shadow DOM 与同源 iframe，顶层未命中时自动检索跨域 iframe（OOPIF）。
- 显式操作指定跨域 iframe 时，传 `frame` 参数（填子框架 URL 片段），或在 SDK 中用 `page.frameLocator(...)`。
- 目标被浮层遮挡时，先调 `page_overlay { "action": "dismiss" }` 或 `page_scroll`。

### `page_script` 语法报错

`page_script` 的 `source` 接收的是 **JavaScript 表达式**，不是裸函数体：

- 错误：`return { title: document.title }`
- 正确：`(() => ({ title: document.title }))()`

## 2. MCP、SDK 与 CLI 连接

### 客户端为什么只看到 14 个工具？

默认启用了**按需检索（`search`）**模式以节省上下文。让 Agent 调 `search_tools`（传 `{"query": "cookie"}` 看紧凑摘要，再传 `{"name": "cookie_set"}` 取完整定义）即可检索其余 85 个工具；也可在 **设置 → 通用 → 工具列表** 切为「全部」一次暴露全部 99 个工具。

### `401 Unauthorized` 或连接拒绝

1. 确认桌面端正开着，且 **设置 → 通用 → MCP** 已开启。
2. 从本机 `mcp.json` 读取最新 `url`、`api` 与 `token`（修改端口会重写该文件）。
3. 若系统开了全局代理拦截回环请求，请将 `127.0.0.1` 设为直连（官方 CLI 与三语言 SDK 已默认绕过代理直连回环地址）。

### CLI 中文参数解析失败

Windows 终端引号转义容易破坏非 ASCII 字符。请将参数存为 UTF-8（无 BOM）JSON 文件，用 `browserpilot call <工具名> --json-file args.json` 调用。

## 3. 本机数据目录总表

所有数据保存在系统用户配置目录（Windows 为 `%APPDATA%\BrowserPilot`，macOS 为 `~/Library/Application Support/BrowserPilot`，Linux 为 `~/.config/BrowserPilot`）：

| 内容 | 相对路径 |
| --- | --- |
| MCP / API 端点与令牌 | `mcp.json` |
| 环境列表、标签分组、全局设置 | `envs.json`、`groups.json`、`settings.json` |
| 已安装 `.zip` 插件、持久化数据与运行记录 | `plugins/<slug>/`、`plugin-data/<slug>/`、`runs.db`、`runs/` |
| 单环境独立数据（历史库、代理配置） | `profiles/<env-id>/browserpilot/`（含 `history.db`、`network.json`） |
| 单环境 Chromium Cookie 分区 | `Partitions/<env-id>/` |
| 视口截图与导出 CSV | `screenshots/`、`exports/` |
| 自动拉取的 ffmpeg | `tools/` |
| 网页下载、保存媒体与录屏 | 系统默认下载目录（可在设置或通过 `download_manage` 修改） |

复制整个目录即可完成备份（卸载程序默认保留该目录）。
