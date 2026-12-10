---
title: 核心概念
description: 环境、标签、控制权状态、TypeScript .zip 插件与事件流之间的关系：为什么 BrowserPilot 把登录放进环境、把可复用流程编译成插件。
---

# 核心概念

BrowserPilot 的设计围绕五个职责清晰的对象展开：

| 对象 | 是什么 | 保存在哪 | 生命周期 |
| --- | --- | --- | --- |
| **环境（`env-...`）** | 一套独立登录态 + 独立网络配置 + 一扇窗口 | `envs.json` 与 `profiles/<env-id>/` | 关窗不删；调 `env_delete` 才彻底清除 |
| **标签（`tab-...`）** | 环境窗口里的一张网页或内置面板 | 窗口内存（关窗时快照进 `sessions.json`） | 全局唯一编号，关闭后绝不复用 |
| **原子步骤（Tool Call）** | 一次 MCP / SDK / CLI 工具调用 | 不逐条落盘；失败自动附 `errorShot` | 单次同步往返 |
| **插件（Plugin `.zip`）** | 支持多任务（`tasks[]`）与完整生命周期的 TS `.zip` 包 | 代码在 `plugins/<slug>/`，数据在 `plugin-data/<slug>/` | 支持事务级安装/升级回滚、卸载清理、子任务级 `matches` 绑定与实时中断 |
| **运行记录（Run）** | 一次 `plugin_run` 子任务的完整执行档案 | `runs.db`（上限 200 条）与 `runs/` | 记录插件与子任务名、耗时、结构化输出、文件产物、打印日志与失败截图 |

## 1. 环境：登录态与网络隔离容器

每套环境对应一个独立的 Chromium 持久分区，拥有互不可见的 Cookie、localStorage、历史库（`history.db`）、书签、保存的登录凭据与独立网络配置（`network.json`）。

- **一套环境一扇窗口**：同一窗口内的多个标签共享这套登录态；同一网站要跑多个账号，只需新建多套环境（`env_create`）。
- **单环境独立代理与指纹**：通过 `network_set` 可为任意环境单独指定直连 / 固定代理（HTTP、SOCKS）/ PAC 脚本，以及独立的 `userAgent`、`acceptLanguages`、`timezone`、`locale` 和 `webrtcPolicy`，立即生效无需重启。
- **关窗保留登录**：`env_close` 或手动关窗只收起窗口；只有 `env_delete` 才会销毁整个环境目录（默认环境 `env-default` 不可删除）。

## 2. 控制状态：人机同窗的交通规则

人和自动化可能同时面对同一张网页，每个标签在任意时刻都处于以下三种状态之一：

| 控制状态 | 窗口表现 | 行为规则 |
| --- | --- | --- |
| `agent` | 电光蓝边框 + 底部悬浮舱（「**接管**」/「**停止**」） | Agent 或插件正在操作，防止人工误点打乱焦点；点「接管」切回 `shared`，点「停止」直接终止运行 |
| `handoff` | 遮罩收起，顶部常驻交接提示条 | 由 `page_handoff` 触发，等待真人完成扫码、短信或支付核验，完成后自动恢复后续步骤 |
| `shared` | 无遮罩 | 人和自动化可同时操作，任务不中断；任务收尾时应调用 `page_unlock` 回到该状态 |

## 3. 原子工具与实时事件流

BrowserPilot 将内核保持在 **99 个职责零歧义的原子工具**（14 个核心工具 + 85 个按需检索工具），不做站点硬编码封装：

- **严格唯一匹配**：点击、输入、下拉选择默认要求定位器**恰好命中 1 个元素**；命中 0 个或多个都会明确报错并返回数量提示，绝不盲点第一条。
- **序号续传事件流（`events_wait`）**：每次工具返回都携带递增事件序号 `seq`。把 `seq` 传给 `events_wait`（或使用 SDK 的 `page.on` / `waitForResponse`），就能零遗漏捕获点击触发的网络请求、页面跳转、控制台报错与下载进度。

## 4. 插件（Plugin）：探索一次，编译为 `.zip` 零 Token 复用

我们把谷歌 Chrome 的 `.crx` 称为「扩展（Extension）」，把 BrowserPilot 自身的自动化包称为「**插件（Plugin）**」。第一次面对陌生站点时由大模型调用原子工具逐步探路，跑通后即可沉淀为标准 TypeScript 插件工程：

1. **现场录制直出多任务工程（`plugin_record`）**：开始前调 `action: "start"`，操作完调 `action: "stop"` 并指定 `outDir`，直接生成包含 `package.json`、`tsconfig.json`、`manifest.json`（含 `tasks[]`）与 `src/index.ts`（`definePlugin`）的可编译 TS 项目。
2. **多任务套件与完整生命周期**：基于仓库 `examples/plugin-template` 或 `browserpilot-sdk/plugin` 的 `definePlugin` 编写逻辑，同一个 `.zip` 插件可声明多项子任务（`tasks`）与 `onInstall`、`onUpgrade`、`onUninstall`、`beforeTask`、`afterTask` 钩子；独立数据目录 `plugin-data/<slug>`（`ctx.storage`）保证热升级插件包时不丢配置与统计数据。
3. **子任务级 `matches` 绑定与四通道输出**：每个子任务可独立声明 `matches` 网址规则、`targetMode`（`active-page` / `new-tab` / `pure`）与 `params` 表单；执行后自动在四通道工作台汇聚结构化返回值、导出文件内联预览、`console` 打印轨迹与原始 JSON。

## 下一步

- 浏览桌面端各个内置面板的布局：[界面一览](/guide/interface)
- 查看三语言代码驱动与插件编写方式：[Python / TypeScript / Go SDK](/guide/sdk)
