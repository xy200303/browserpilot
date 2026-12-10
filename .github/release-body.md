Windows、macOS 和 Linux 安装包。跨平台命令行 `browserpilot` 随包内置于 `resources/cli` 目录。

## 主要更新

- **多任务 + 完整生命周期 TypeScript `.zip` 插件（Plugin）体系**：
  - 移除旧版 JSON 节点画布与站点耦合的内置 `captcha_*` 工具，将内核收敛为 **99 个职责零歧义的浏览器原子工具**（14 个核心工具 + 85 个按需检索工具），业务流与第三方依赖库统一交由标准 TypeScript `.zip` 插件承载；
  - 插件支持在 `manifest.json` 声明 `tasks[]` 多任务能力组（每个子任务可独立配置 URL `matches`、`targetMode` 与 `params` 参数表单），并在 `definePlugin`（`browserpilot-sdk/plugin`）中提供 `onInstall`、`onUpgrade`、`onUninstall`、`beforeTask`、`afterTask` 完整生命周期钩子；
  - 新增独立于插件代码包的持久化数据目录 `userData/plugin-data/<slug>`（`ctx.dataDir` 与 `ctx.storage` KV 接口），支持安装/升级钩子抛错事务回滚、升级 `.zip` 保留用户数据、卸载自动触发 `onUninstall` 并清理数据（支持 `keepData: true`）；
  - `plugin_run` 与 `plugin_batch` 支持按 `task`（或 `slug/taskId` 简写）执行并修复多行并发执行器；插件中心、地址栏快捷面板与运行记录全面支持子任务切换与按当前网址精准匹配。
- **自动化控制提速引擎与 Token 压缩架构**：
  - **工具零歧义重命名与合并**：`page_snapshot` 更名为 `page_tree`（无障碍元素树读取），`window_preview` 更名为 `window_screenshot`，`screen` 更名为 `window_record`，`net_log` 更名为 `net_recent`，抓包会话统一为 `net_capture_start/stop/list`，`download` 更名为 `download_manage`，`page_wait_load` 并入 `page_wait`（`state: 'load'`），`page_swipe` 并入 `page_drag`（`direction` / `track`），并新增单次往返多步批处理核心工具 `page_batch`；
  - **底层链路提速**：Electron `WebContents.debugger` 引入 20 秒空闲保活温热租约（省去高频 `attach/detach` 开销）；APCA 坐标网格升级为主进程纯内存 BGRA 位图直接绘制并默认输出 `1x` CSS 分辨率 JPEG（零渲染进程 IPC）；`page_type` 默认采用单次 `Input.insertText` 批量写入；定位器接入 Blink C++ `Accessibility.queryAXTree` 快速通道与页内 `MutationObserver` 零轮询等待；`page_navigate` 默认 `waitUntil: 'domcontentloaded'`；后台标签支持免激活并发执行 `inject` / `pointer` / `page_script` / `page_tree`；
  - **上下文 Token 压缩**：`page_tree` 自动消除父子重复 `StaticText`，支持 `mode: 'interactive'`、`viewportOnly`、`within` 与增量 `diff: true`；`page_navigate` / `page_click` / `page_type` 支持 `returnTree` 捎带返回元素树；`page_screenshot` / `window_screenshot` 支持 `returnImage: false` 仅落盘零图片 Token；`search_tools` 关键词查询改为紧凑摘要 + 按名取完整预编译 Schema 两级机制。
- **Cockpit 桌面界面重塑、实战工具与三语言 SDK 同号发布**：
  - 全新 Cockpit 驾驶舱语义表面体系与亮/暗双主题适配，配备状态反馈按钮、平滑滑动分段器、保留扩展名的中间截断、方向感知浮层动效与全输入框中文输入法 `isComposing` 守卫；
  - 内置 `page_extract_doc` 虚拟滚动/Canvas 在线文档全文提取、`page_fetch` 真实登录态同源代发与分片大文件上传、`net_recent` 零配置脱敏请求观测、`download_manage` 按标签并发预约落盘；
  - Python、TypeScript（Node.js）、Go 三端 `browserpilot-sdk`、Go CLI（新增 `--plugin` / `--task`）与 `SKILL.md` 同步升级至 `v0.24.0`。

## 说明

- 安装包暂未做商业代码签名（Windows SmartScreen 点「更多信息 → 仍要运行」；macOS 执行 `xattr -cr /Applications/BrowserPilot.app`）。
- 本机环境与登录态数据目录完全兼容，直接覆盖安装即可。
- SDK 三个包（npm `browserpilot-sdk` / PyPI `browserpilot-sdk` / Go `sdk/go`）与桌面端同号同步发布。
