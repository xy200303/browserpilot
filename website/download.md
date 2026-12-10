---
title: 下载与数据目录
description: 下载 BrowserPilot v0.24.0（Windows x64、macOS Apple Silicon、Linux x64），含未签名安装说明、CLI 与 SDK 集成路径及本机数据备份方式。
---

# 下载与数据目录

最新桌面安装包发布在 [GitHub Releases](https://github.com/xy200303/browserpilot/releases/latest)，当前版本为 **v0.24.0**。

| 平台 | 发布文件 |
| --- | --- |
| Windows x64 | `BrowserPilot.Setup.0.24.0.exe`、`BrowserPilot-0.24.0-win.zip` |
| macOS（Apple Silicon / arm64） | `BrowserPilot-0.24.0-arm64.dmg`、`BrowserPilot-0.24.0-arm64-mac.zip` |
| Linux x64 | `BrowserPilot-0.24.0.AppImage`、`browserpilot_0.24.0_amd64.deb` |

当前由 GitHub Actions 自动构建以上三个主流架构版本（暂不提供 32 位或 Intel Mac 包）。

## 各平台安装说明

### Windows

运行 `Setup.exe` 按向导安装（可自定义安装路径），或直接解压 `win.zip` 免安装运行。

::: warning SmartScreen 未签名提示
安装包暂未购买商业代码签名证书。若弹出「Windows 已保护你的电脑」，点击「**更多信息**」→「**仍要运行**」即可。
:::

内置命令行工具位于：

```text
%LOCALAPPDATA%\Programs\BrowserPilot\resources\cli\browserpilot.exe
```

将该目录加入系统 `PATH` 后即可在任意终端直接运行 `browserpilot`。

### macOS（Apple Silicon）

打开 `.dmg` 拖入「应用程序」目录（或解压 `.zip`）。首次启动若提示「应用已损坏」或「无法验证开发者」，在终端执行一次：

```bash
xattr -cr /Applications/BrowserPilot.app
```

CLI 位于 `/Applications/BrowserPilot.app/Contents/Resources/cli/browserpilot`。

### Linux（x64）

- **AppImage**：`chmod +x BrowserPilot-0.24.0.AppImage` 后直接运行
- **Debian / Ubuntu**：`sudo dpkg -i browserpilot_0.24.0_amd64.deb`

注意：BrowserPilot 是桌面人机协作浏览器，运行需要图形会话（无头模式只是隐藏窗口；若在无桌面环境运行需配合 `Xvfb`）。

## 通过代码 SDK 安装（可选）

如果你使用 Python、TypeScript 或 Go 编写自动化脚本，安装对应 SDK 后首次调用 `launch()` 会**自动连接本机已安装的 BrowserPilot**（若机器上尚未安装，会自动拉取对应版本的免安装压缩包到 `~/.browserpilot/sdk/`）：

```bash
pip install browserpilot-sdk                                  # Python
npm install browserpilot-sdk                              # Node.js / TypeScript
go get github.com/xy200303/browserpilot/sdk/go@latest     # Go
```

详见 [Python / TypeScript / Go SDK 指南](/guide/sdk)。

## 系统要求

| 项目 | 建议配置 |
| --- | --- |
| 操作系统 | Windows 10+ (x64) · macOS 13+ (arm64) · 主流 Linux 桌面发行版 (x64) |
| 内存 | 4 GB 以上；多环境并行或流媒体合并建议 8 GB+ |
| 磁盘空间 | 应用本体约 320–460 MB；下载、录屏与截图按实际使用增长（内置一键清理） |

## 升级与数据备份

升级直接下载新版本覆盖安装即可，用户数据与登录态不受影响。所有本机数据存放在：

- **Windows**：`%APPDATA%\BrowserPilot`
- **macOS**：`~/Library/Application Support/BrowserPilot`
- **Linux**：`~/.config/BrowserPilot`

直接复制整个目录即可完成备份与恢复；卸载程序默认不会删除该数据目录。

::: warning 明文凭据提醒
使用 `env_export` 导出的 JSON 文件内含完整明文 Cookie，仅用于你自己的机器之间迁移，切勿上传仓库或发送给他人。
:::
