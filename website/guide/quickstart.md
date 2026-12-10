---
title: 快速上手
description: 从安装到跑通第一个任务：打开 BrowserPilot、一句话把本机 MCP 注册给 Agent、在已登录的窗口里执行网页操作，或通过 CLI 与三语言 SDK 调用。
---

# 快速上手

先把桌面端装好，用一句话把本机 MCP 接给你的 Agent（或用 [Python / TS / Go SDK](/guide/sdk) 连接），就能在已经登录的窗口里直接操作网页。全程在本机完成。

## 第一步：安装并打开

前往 [下载页](/download)获取对应平台的安装包。Windows 安装包暂未做商业代码签名，SmartScreen 提示时点「**更多信息** → **仍要运行**」；macOS 首次打开若提示已损坏，执行一次 `xattr -cr /Applications/BrowserPilot.app`。

首次启动会自动打开「默认」环境（`env-default`）的一扇窗口。关掉窗口不会清除登录态。

## 第二步：确认 MCP 已开启

打开 **设置 → 通用**，确认：

- **MCP 服务**开关处于开启状态
- 监听地址默认 `127.0.0.1`（可用环境变量 `BROWSERPILOT_HOST` 覆盖），默认端口 `39221`
- 本机端点文件已自动生成：

```text
Windows: %APPDATA%\BrowserPilot\mcp.json
macOS:   ~/Library/Application Support/BrowserPilot/mcp.json
Linux:   ~/.config/BrowserPilot/mcp.json
```

`mcp.json` 中包含 `url`（MCP 地址）、`api`（SDK / CLI 接口地址）和随机生成的 `token`。口令只留本机，不要贴进公开仓库或外部对话。

## 第三步：一句话接上 Agent

支持 MCP 的客户端（Claude Code、Cursor、Codex、Kimi Code、WorkBuddy、CodeBuddy 等）都可以直接接入。最省事的做法是点 **设置 → 通用 → 接入 Agent → 复制提示词**，或直接把下面这段话发给你的 Agent：

```text
请安装 BrowserPilot 配套 skill：读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 并安装到你的用户级 skills 目录，再读取本机 BrowserPilot 的 mcp.json（Windows 是 %APPDATA%\BrowserPilot\mcp.json，macOS 是 ~/Library/Application Support/BrowserPilot/mcp.json，Linux 是 ~/.config/BrowserPilot/mcp.json），只把名为 browserpilot 的 MCP 注册到你自己的配置里，其它服务器不要动；完成后用这个 skill 操作 BrowserPilot。
```

如果需要手动写入客户端配置（Streamable HTTP）：

```json
{
  "mcpServers": {
    "browserpilot": {
      "type": "http",
      "url": "http://127.0.0.1:39221/mcp",
      "headers": {
        "Authorization": "Bearer <从 mcp.json 读取的 token>"
      }
    }
  }
}
```

::: tip 工具按需加载与两级检索，不撑爆上下文
BrowserPilot 内置 **99 个原子工具**，默认开启「按需检索（`search`）」模式：初始只向模型暴露 14 个核心工具（含无障碍树 `page_tree` 与批量执行 `page_batch`），其余 85 个工具由 Agent 调用 `search_tools` 检索——关键词查询先返回紧凑参数摘要，指定 `name` 再返回完整 Schema。你也可以在 **设置 → 通用 → 工具列表** 切回「全部」。
:::

## 第四步：跑通第一个任务

### 方式 A：让 Agent 直接操作

保持 BrowserPilot 窗口开着，在客户端里说：

```text
打开 https://github.com/topics/browser-automation，
等仓库卡片出现，取前 5 个仓库名和 Star 数告诉我。
```

Agent 会自动在当前环境开新标签并依次调用：

```text
tab_open      { "url": "https://github.com/topics/browser-automation" }
page_wait     { "selector": "article", "timeout": 20 }
page_script   { "source": "(() => [...document.querySelectorAll('article')].slice(0, 5).map(el => el.querySelector('h3')?.innerText.trim()))()" }
page_unlock   {}
```

注意 `page_script` 的 `source` 是一段 **JavaScript 表达式**（多条语句请用 IIFE `(() => { ... })()` 包裹）。

### 方式 B：在界面里一键安装或拖入 `.zip` 插件运行

1. 点击地址栏右侧的「**插件**」按钮打开当前页插件快捷面板，或进入插件中心。
2. 从在线目录一键安装，或点「**安装插件包**」将本机编译好的 `.zip` 插件包拖入投递区。
3. 填入 `manifest.json` 声明的参数并选择目标网页，点「**执行**」（或点「交给 Agent」复制调用说明）。
4. 运行结果会在四通道工作台内联展示（结构化表格/数值、产物文件预览、打印日志、JSON），也可在「**运行记录**」随时回看。

## 操作时界面会发生什么

- **防误触遮罩（`agent`）**：Agent 操作期间页面会盖上护栏与底部悬浮舱；你随时点「**接管**」就能立刻拿回控制权，状态切为 `shared`，任务不会报错中断。
- **人工交接（`handoff`）**：遇到扫码、短信或支付确认时，Agent 或插件调用 `page_handoff`，遮罩自动收起并在顶部给出提示，等你完成后自动继续。
- **坐标网格截图**：`page_screenshot` 默认叠加 100px APCA 自适应对比度坐标网，方便视觉模型直接读坐标点击。

## 命令行 CLI（可选）

安装包自带跨平台单文件 CLI（Windows 位于 `%LOCALAPPDATA%\Programs\BrowserPilot\resources\cli\browserpilot.exe`，macOS 位于 `/Applications/BrowserPilot.app/Contents/Resources/cli/browserpilot`，Linux 位于 `/opt/BrowserPilot/resources/cli/browserpilot`）。把它所在目录加入 `PATH` 后即可直接运行：

```bash
browserpilot tools                         # 列出全部 99 个原子工具
browserpilot search 文档                   # 按关键词搜索工具紧凑摘要
browserpilot schema plugin_run             # 查看单个工具的参数 JSON Schema
browserpilot call plugin_list              # 无参调用
```

带中文或复杂结构的参数，写进 UTF-8 编码的 JSON 文件并用 `--json-file` 传入（若桌面端未打开，CLI 会自动先启动应用并等待就绪）：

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

## 下一步

- 用代码驱动浏览器或编写 `.zip` 插件：[Python / TypeScript / Go SDK](/guide/sdk)
- 理清环境、标签、插件与控制权模型：[核心概念](/guide/concepts)
- 直接复制现成自动化脚本：[可复制用例](/guide/recipes)
