---
title: Download & Install
description: Download BrowserPilot v0.23.2 for Windows x64, macOS Apple Silicon and Linux x64, with setup notes, CLI/SDK paths and local backup details.
---

# Download & Install

Grab the latest release from [GitHub Releases](https://github.com/xy200303/browserpilot/releases/latest). Current release: **v0.23.2**.

| Platform | Artifacts |
| --- | --- |
| Windows x64 | `BrowserPilot.Setup.0.23.2.exe`, `BrowserPilot-0.23.2-win.zip` |
| macOS (Apple Silicon / arm64) | `BrowserPilot-0.23.2-arm64.dmg`, `BrowserPilot-0.23.2-arm64-mac.zip` |
| Linux x64 | `BrowserPilot-0.23.2.AppImage`, `browserpilot_0.23.2_amd64.deb` |

CI builds Windows x64, macOS arm64 and Linux x64 packages (no 32-bit or Intel Mac builds).

## Platform Notes

### Windows

Run `Setup.exe` and follow the installer wizard, or extract `win.zip` for a portable folder.

::: warning SmartScreen Unsigned Prompt
Builds are not code-signed yet. If Windows shows "Windows protected your PC", click **More info** → **Run anyway**.
:::

The bundled CLI is located at:

```text
%LOCALAPPDATA%\Programs\BrowserPilot\resources\cli\browserpilot.exe
```

Add that directory to `PATH` to invoke `browserpilot` from any terminal.

### macOS (Apple Silicon)

Open the `.dmg` and drag BrowserPilot to `Applications` (or unzip the archive). If macOS reports the app is damaged or unverified, run once:

```bash
xattr -cr /Applications/BrowserPilot.app
```

The CLI binary lives at `/Applications/BrowserPilot.app/Contents/Resources/cli/browserpilot`.

### Linux (x64)

- **AppImage**: `chmod +x BrowserPilot-0.23.2.AppImage && ./BrowserPilot-0.23.2.AppImage`
- **Debian / Ubuntu**: `sudo dpkg -i browserpilot_0.23.2_amd64.deb`

BrowserPilot requires a graphical session (`DISPLAY` / Wayland, or `Xvfb` on headless hosts).

## Programmatic SDKs (Optional)

When scripting in Python, TypeScript or Go, `launch()` automatically attaches to your installed BrowserPilot desktop app (or downloads a portable release archive into `~/.browserpilot/sdk/` on clean machines):

```bash
pip install browserpilot-sdk                                  # Python
npm install browserpilot-sdk                              # Node.js / TypeScript
go get github.com/xy200303/browserpilot/sdk/go@latest     # Go
```

See the [Python / TypeScript / Go SDK Guide](/en/guide/sdk) for details.

## Upgrades & Backups

Install a newer release right over the existing one — your environments, workflows and logins remain untouched inside your local data directory:

- **Windows**: `%APPDATA%\BrowserPilot`
- **macOS**: `~/Library/Application Support/BrowserPilot`
- **Linux**: `~/.config/BrowserPilot`

Copy that folder to back up everything; uninstalling BrowserPilot leaves this directory intact by default.

::: warning Plain-Text Cookie Exports
JSON files created with `env_export` contain live session cookies in plain text. Keep them strictly on your own machines and never commit them to git or paste them into chat.
:::
