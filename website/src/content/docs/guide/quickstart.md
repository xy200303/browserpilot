---
icon: Rocket
title: 快速上手
description: 从安装桌面端到跑通第一个任务：一句话把本机 MCP 注册给 Agent、在已登录窗口里执行网页操作，或通过 CLI 与三语言 SDK 驱动。
---

装好桌面端后，用一句话把本机 MCP 接给你的 Agent（或用 [Python / TS / Go SDK](/guide/sdk) 直连），就能在已经登录的窗口里操作网页，全程留在本机。

## 1. 一句话让 Agent 全自动安装并接好（推荐）

甚至不用自己去下安装包——直接把下面这段话发给 Claude Code、Cursor、Codex、Kimi Code、WorkBuddy 或 CodeBuddy，Agent 会自动按当前系统下载安装 BrowserPilot 桌面端、配置 CLI、装好 Skill 并注册本机 MCP：

```text
请帮我完整安装并接入最新版 BrowserPilot：1) 若本机尚未安装，从 https://api.github.com/repos/xy200303/browserpilot/releases/latest 下载当前系统安装包（Windows x64 解压 BrowserPilot-*-win.zip 到 %LOCALAPPDATA%\Programs\BrowserPilot 并启动 BrowserPilot.exe；macOS arm64 解压 BrowserPilot-*-arm64-mac.zip 将 BrowserPilot.app 放入 /Applications 执行 xattr -cr 后启动；Linux x64 下载 BrowserPilot-*.AppImage 赋权启动），并将应用内 resources/cli 加入 PATH；2) 读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 安装到你的用户级 skills 目录；3) 等待并读取本机 mcp.json（Windows: %APPDATA%\BrowserPilot\mcp.json，macOS: ~/Library/Application Support/BrowserPilot/mcp.json，Linux: ~/.config/BrowserPilot/mcp.json），只将名为 browserpilot 的 Streamable HTTP MCP（含 Bearer token）注册到你的配置中，不要改动其它 MCP；完成后调用 env_list 验证就绪。
```

如果你想手动下载安装，也可前往 [下载页](/download)获取对应系统的安装包（Windows SmartScreen 提示时点「**更多信息** → **仍要运行**」；macOS 首次启动若提示已损坏执行 `xattr -cr /Applications/BrowserPilot.app`）。首次启动会自动打开默认环境（`env-default`），关窗不会清除登录态。

## 2. 确认本机 MCP 服务与手动配置

打开 **设置 → 通用**，确认：

- **MCP 服务**处于开启状态
- 监听地址默认 `127.0.0.1`（可用环境变量 `BROWSERPILOT_HOST` 覆盖），默认端口 `39221`
- 本机端点文件已生成：

```text
Windows: %APPDATA%\BrowserPilot\mcp.json
macOS:   ~/Library/Application Support/BrowserPilot/mcp.json
Linux:   ~/.config/BrowserPilot/mcp.json
```

`mcp.json` 记录了 `url`（MCP 地址）、`api`（SDK 与 CLI 接口地址）和随机生成的 `token`。口令只留本机，不要贴进公开仓库。

## 3. 一句话接上 Agent

支持 MCP 的客户端（Claude Code、Cursor、Codex、Kimi Code、WorkBuddy、CodeBuddy 等）都可以直接连接。点 **设置 → 通用 → 接入 Agent → 复制提示词**，或把下面这段话发给你的 Agent：

```text
请安装 BrowserPilot 配套 skill：读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 并安装到你的用户级 skills 目录，再读取本机 BrowserPilot 的 mcp.json（Windows 是 %APPDATA%\BrowserPilot\mcp.json，macOS 是 ~/Library/Application Support/BrowserPilot/mcp.json，Linux 是 ~/.config/BrowserPilot/mcp.json），只把名为 browserpilot 的 MCP 注册到你自己的配置里，其它服务器不要动；完成后用这个 skill 操作 BrowserPilot。
```

若需手动写入客户端配置（Streamable HTTP）：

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

> **两级按需检索，不撑爆上下文**：BrowserPilot 内置 **99 个原子工具**，默认启用「按需检索（`search`）」模式。初始只暴露 14 个核心工具（含无障碍元素树 `page_tree` 与单次批处理 `page_batch`），其余 85 个工具由 Agent 调用 `search_tools` 检索——关键词查询先返回紧凑参数摘要，传具体 `name` 再返回完整 Schema。可在 **设置 → 通用 → 工具列表** 切回「全部」。

## 4. 跑通第一个任务

### 方式 A：让 Agent 直接操作

保持窗口开着，对你的 Agent 说：

```text
打开 https://github.com/topics/browser-automation，
等仓库卡片出现，取前 5 个仓库名和 Star 数告诉我。
```

Agent 会在当前环境开新标签并依次调用：

```text
tab_open      { "url": "https://github.com/topics/browser-automation" }
page_wait     { "selector": "article", "timeout": 20 }
page_script   { "source": "(() => [...document.querySelectorAll('article')].slice(0, 5).map(el => el.querySelector('h3')?.innerText.trim()))()" }
page_unlock   {}
```

`page_script` 的 `source` 接收 **JavaScript 表达式**，多条语句需包在立即执行函数 `(() => { ... })()` 中。

### 方式 B：安装或拖入 `.zip` 插件运行

1. 点击地址栏右侧「**插件**」打开当前页快捷面板，或进入插件中心。
2. 从目录一键安装，或点「**安装插件包**」把编译好的 `.zip` 插件拖进投递区。
3. 选择子任务、填写参数并选定目标标签，点「**执行**」。
4. 运行结果会在四通道工作台内联展示（表格与数值、文件预览、打印日志、JSON），也可在「**运行记录**」随时回看。

## 5. 命令行 CLI（可选）

安装包自带跨平台单文件 CLI（位于安装目录 `resources/cli/browserpilot` 或 `browserpilot.exe`）。加入 `PATH` 后可直接调用：

```bash
browserpilot tools                         # 列出全部 99 个原子工具
browserpilot search 文档                   # 按关键词检索工具紧凑摘要
browserpilot schema plugin_run             # 查看单个工具的参数 JSON Schema
browserpilot call plugin_list              # 无参调用
```

带中文或嵌套结构的参数，保存为 UTF-8 JSON 文件并用 `--json-file` 传入（窗口未开时 CLI 会自动拉起应用）：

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

- 用代码驱动窗口或调用底层工具：[Python / TypeScript / Go SDK](/guide/sdk)
- 编写带多任务与生命周期的 `.zip` 插件：[多任务与生命周期插件](/guide/plugins)
- 理清环境、标签与控制权模型：[核心概念](/guide/concepts)
