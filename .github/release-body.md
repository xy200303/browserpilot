Windows、macOS 和 Linux 安装包。命令行 `browserpilot` 打进安装包的 `cli` 目录。

## 主要更新

- **虚拟滚动与 Canvas 在线文档全文提取（`page_extract_doc`）**：
  - 自动探测腾讯文档、飞书文档、Notion、语雀等页面的内层滚动容器，逐屏向下采集标题、正文、代码块、表格与链接并去重，结束后自动恢复滚动位置；
  - 纯 Canvas 在线表格支持剪贴板 TSV 兜底解析为结构化表格与 Markdown，采集后自动还原用户原剪贴板。
- **浏览器真实会话代发请求与大文件流式上传（`page_fetch`）**：
  - 在目标标签页真实 Chromium 登录态下执行 `window.fetch`（默认携带 `HttpOnly` Cookie、同站 `Origin` 与浏览器指纹，全程零 Cookie/Token 明文进入大模型上下文）；
  - 支持主进程按 2 MB 分片直读本机文件塞入页面原生 `FormData`（`multipartFiles`），支持二进制响应直接 `saveTo` 落盘并返回 `sha256`。
- **只读脱敏网络观测（`net_log`）**：
  - 返回最近 XHR/Fetch 的 `method`、`url`、`status`、请求体字段结构与响应摘要，自动将 `Cookie`、`Authorization`、`next-token` 等敏感头与正文密钥脱敏为 `[REDACTED len=N]`；
  - 会话层内置零延迟被动观测与 `Network.loadingFinished` 正文拉取修复，即使此前未开启 `net_start`，首次调用也能直接看到刚才报错的网关 URL 与状态码。
- **多标签并发安全预约下载（`download` `action: "expect" | "await"`）**：
  - 按 `tabId` 精准拦截下一次下载并直接绑定目标落盘路径（无需修改全局下载目录），完成后返回 `path`、`bytes`、`md5` 与 `sha256`。
- **三语言 SDK 与 Skill 同步升级**：Python、Node.js（TypeScript）、Go 三套 SDK 同步新增 `extractDoc`、`fetch`、`netLog`、`expectDownload` 封装，内置工具总数增至 **105** 个。

## 说明

- 安装包暂未做商业代码签名（Windows SmartScreen 点「更多信息 → 仍要运行」；macOS 执行 `xattr -cr /Applications/BrowserPilot.app`）。
- 本机数据目录格式与之前版本完全兼容，覆盖安装即可，无需手动迁移。
- SDK 三个包（npm `browserpilot-sdk` / PyPI `browserpilot-sdk` / Go `sdk/go`）同步发布，与桌面端同号。
