---
icon: Download
title: Download & Install
description: Download BrowserPilot v0.24.0 for Windows x64, macOS Apple Silicon and Linux x64, with setup notes, CLI/SDK paths and local backup details.
---

Download the latest desktop build from [GitHub Releases](https://github.com/xy200303/browserpilot/releases/latest). Current release: **v0.24.0**.

| Platform | Artifacts |
| --- | --- |
| Windows x64 | `BrowserPilot.Setup.0.24.0.exe`, `BrowserPilot-0.24.0-win.zip` |
| macOS (Apple Silicon / arm64) | `BrowserPilot-0.24.0-arm64.dmg`, `BrowserPilot-0.24.0-arm64-mac.zip` |
| Linux x64 | `BrowserPilot-0.24.0.AppImage`, `browserpilot_0.24.0_amd64.deb` |

GitHub Actions builds Windows x64, macOS arm64 and Linux x64 packages (no 32-bit or Intel Mac builds).

## Platform Notes

### Windows

Run `Setup.exe` and follow the installer wizard, or extract `win.zip` as a portable directory.

> **SmartScreen Unsigned Prompt**: Builds are not commercially code-signed yet. If Windows displays "Windows protected your PC", click **More info** → **Run anyway**.

The bundled single-binary CLI lives at:

```text
%LOCALAPPDATA%\Programs\BrowserPilot\resources\cli\browserpilot.exe
```

Add that folder to `PATH` to run `browserpilot` from any terminal.

### macOS (Apple Silicon)

Open the `.dmg` and drag BrowserPilot into `Applications` (or extract the `.zip`). If macOS reports the app is damaged or unverified, run once:

```bash
xattr -cr /Applications/BrowserPilot.app
```

The CLI binary is located at `/Applications/BrowserPilot.app/Contents/Resources/cli/browserpilot`.

### Linux (x64)

- **AppImage**: `chmod +x BrowserPilot-0.24.0.AppImage && ./BrowserPilot-0.24.0.AppImage`
- **Debian / Ubuntu**: `sudo dpkg -i browserpilot_0.24.0_amd64.deb`

BrowserPilot requires a desktop display session (`DISPLAY` / Wayland, or `Xvfb` on headless servers).

## Programmatic SDKs (Optional)

When scripting in Python, TypeScript or Go, `launch()` attaches to your installed BrowserPilot desktop app first (and only downloads a matching portable archive into `~/.browserpilot/sdk/` on clean machines where BrowserPilot is not installed yet):

```bash
pip install browserpilot-sdk                              # Python
npm install browserpilot-sdk                              # Node.js / TypeScript
go get github.com/xy200303/browserpilot/sdk/go@latest     # Go
```

See the [Python / TypeScript / Go SDK Guide](/en/guide/sdk) for full usage.

## System Requirements

| Item | Recommended |
| --- | --- |
| OS | Windows 10+ (x64) · macOS 13+ (arm64) · Modern Linux Desktop (x64) |
| Memory | 4 GB+ RAM (8 GB+ recommended for multi-environment runs or media muxing) |
| Disk | ~320–460 MB for the app; downloads, recordings and screenshots grow with use |

## Upgrades & Backups

Install a newer release directly over the existing one — your environments, logins and installed `.zip` plugins remain intact inside your local data folder:

- **Windows**: `%APPDATA%\BrowserPilot`
- **macOS**: `~/Library/Application Support/BrowserPilot`
- **Linux**: `~/.config/BrowserPilot`

Copy that directory to back up everything; uninstalling leaves this directory untouched by default.

> **Plain-Text Cookie Warning**: JSON files produced by `env_export` contain live session cookies in plain text. Keep them strictly on your own machines and never commit them to git.
