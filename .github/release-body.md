Windows、macOS 和 Linux 安装包。命令行 `browserpilot` 打进安装包的 `cli` 目录。

## 主要更新

- **本地常驻 Socket 通道（与 `/mcp` 解耦）**：桌面端启动即监听系统原生本地通道（macOS / Linux 为 `<userData>/browserpilot.sock` 权限 `0600`，Windows 为命名管道 `\\.\pipe\browserpilot-<hash12>`），仅暴露 `/api/*`。不依赖设置里的 MCP 开关、不占 TCP 端口、免读 `mcp.json` 与 Token。
- **CLI 与三语言 SDK 支持双模式传输**：
  - **默认本地模式**：`browserpilot` CLI 与 Python / Node.js / Go SDK 默认直连本地 Socket，桌面端未运行时自动拉起并轮询就绪。
  - **远程调用模式**：CLI 传 `--api <url> --token <token>`、SDK 传 `api + token` / `WithRemote(api, token)`（或设置 `BROWSERPILOT_API` + `BROWSERPILOT_TOKEN`）即可通过 HTTP + Bearer Token 调用远端实例。
- **`/mcp` 职责收敛**：HTTP 端口上的 `/mcp` 严格服务标准 Streamable HTTP MCP 客户端；同时保留带 Bearer 鉴权的 `/api/*` 供远程 SDK / CLI 访问，支持通过 `BROWSERPILOT_HOST` 配置监听网卡。
- **性能、体积与安全加固**：
  - 修复工作流执行重入并发与变量注入、文件下载穿越校验、本地请求 `Origin` 校验（Token 对比改为恒定时间）、事件长轮询断开槽位释放及 Debugger 监听清理。
  - 优化历史与工作流写盘防抖、网络抓包环形缓冲、按需延迟加载重面板与工具目录分包，主进程与渲染进程构建产物体积均缩减约一半。
- **官网与文档重做**：开放亮 / 暗双主题切换，补齐中英文 SDK 与排障文档。

## 说明

- 安装包暂未做商业代码签名（Windows SmartScreen 点「更多信息 → 仍要运行」；macOS 执行 `xattr -cr /Applications/BrowserPilot.app`）。
- 本机数据目录格式与 0.22.0 完全兼容，覆盖安装即可，无需手动迁移。
- SDK 三个包（npm `browserpilot-sdk` / PyPI `browserpilot` / Go `sdk/go`）同步发布 0.23.0，与桌面端同号。
