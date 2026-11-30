Windows、macOS 和 Linux 安装包。命令行 `browserpilot` 打进安装包的 `cli` 目录。

## 主要更新

- **`/mcp` 与 `/api` 职责清晰边界**：
  - `/mcp` 严格专供标准 Streamable HTTP MCP 客户端；
  - `/api/*`（`/api/tools`、`/api/call`、`/api/events`）统一供 CLI 与 Python / Node.js / Go 三套 SDK 调用，支持通过 `BROWSERPILOT_HOST` 配置监听网卡。
- **CLI 与三语言 SDK 支持本机发现 + 远程调用双模式**：
  - **默认本机模式**：自动读取本机 `mcp.json` 连接 `127.0.0.1` 的 `/api/*`（绕过系统代理，桌面端未运行时自动拉起）。
  - **远程调用模式**：CLI 传 `--api <url> --token <token>`、SDK 传 `api + token` / `WithRemote(api, token)`（或设置 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`）即可通过标准 HTTP(S) + Bearer Token 调用远端实例。
- **性能、体积与安全加固**：
  - 修复工作流执行重入并发与变量注入、文件下载穿越校验、本地请求 `Origin` 校验（Token 对比改为恒定时间）、事件长轮询断开槽位释放及 Debugger 监听清理。
  - 优化历史与工作流写盘防抖、网络抓包环形缓冲、按需延迟加载重面板与工具目录分包，主进程与渲染进程构建产物体积均缩减约一半。
- **官网与文档重做**：开放亮 / 暗双主题切换，补齐中英文 SDK 与排障文档。

## 说明

- 安装包暂未做商业代码签名（Windows SmartScreen 点「更多信息 → 仍要运行」；macOS 执行 `xattr -cr /Applications/BrowserPilot.app`）。
- 本机数据目录格式与之前版本完全兼容，覆盖安装即可，无需手动迁移。
- SDK 三个包（npm `browserpilot-sdk` / PyPI `browserpilot` / Go `sdk/go`）同步发布，与桌面端同号。
