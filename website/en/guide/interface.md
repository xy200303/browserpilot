---
title: Interface Overview
description: BrowserPilot Cockpit desktop structure — horizontal and vertical tabs, address bar omnibox, current-page plugin quick panel, plugin center with .zip dropzone, 4-channel ResultWorkbench, downloads, and settings.
---

# Interface Overview

BrowserPilot uses a single-window multi-layer Cockpit layout: the tab strip, address bar, sidebar rail, and built-in pages (Plugin Center, Downloads, History, Bookmarks, Runs, Settings) all live inside one desktop window with Light / Dark / System appearance and English / Simplified Chinese switching.

## Tab Bar & Groups

- **Top & Left Dual Layouts**: Switch between horizontal top tabs and a vertical left tab rail under **Settings → General**. Top tabs place the new-tab `+` button immediately after the tab list with generous window-drag clearance, and support color-coded tab groups, pinned tabs, and middle-click close.
- **Control Indicators & Hibernation**: Tabs currently driven by an Agent or paused for human handoff display live status dots. Background tabs beyond the active limit (`maxLiveTabs`, default `4`) automatically hibernate to save memory and restore seamlessly when selected.
- **Globally Unique `tabId`**: Right-click any tab to copy an Agent-ready prompt containing the environment ID and `tabId`, duplicate tabs, close tabs below/other tabs, or reopen closed tabs.

## Address Bar & Current-Page Plugin Quick Panel

- **Multi-Source Omnibox**: Enter a URL or search query (with built-in Bing, Google, Baidu, Sogou, and DuckDuckGo switching) to fuzzy-match history, bookmarks, and open tabs in the active environment, with full IME composition protection.
- **Current-Page Plugin Popover**: On any regular web page, click the **Plugins** button on the right side of the address bar (its badge shows how many installed plugin tasks match the current URL via `matches` patterns) to open the top-right quick panel. Zero-parameter tasks run in one click; parameterized tasks expand an inline form in place; running jobs can be cancelled at any time.

## Plugin Center & 4-Channel ResultWorkbench

Inside the Plugin Center (`browserpilot://market`):

- **Online Market & `.zip` Drag-and-Drop**: Switch smoothly between **Market** and **Installed** via a sliding segmented control. Click **Install Plugin** to drag and drop a compiled `.zip` bundle directly onto the dashed dropzone for instant installation or hot-reload, or install from a remote `.zip` URL.
- **Multi-Task Switcher & Target-Tab Matching**: Multi-task plugins show a task switcher pill bar at the top of their detail view, dynamically rendering each task's `params` form and filtering open tabs matching that task's `matches` rules.
- **4-Channel `ResultWorkbench`**: Every run automatically routes outputs into four clear views — scalar metric cards & 2D data tables, file artifact cards (inline previews for CSV tables, images, JSON, and Markdown), step & `console` print logs (with zero-shift one-click copy), and raw JSON output.

## Run History & Download Manager

- **Runs**: Filter recent executions by **All / Succeeded / Failed**, preserving elapsed time, target hostname, print traces, exported artifacts, and failure-scene screenshots.
- **Downloads**: Unified manager for browser downloads and Agent-saved media. Long filenames and paths use middle truncation so trailing extensions (`.zip`, `.xlsx`, `.mp4`) remain visible at any width, with pause/resume, cancel, retry, and reveal-in-folder actions.

## Settings Center

- **General & Agent Access**: Switch theme (System / Light / Dark), language, tab layout, and search engine; view or change the local MCP port (default `39221`), copy the one-click Agent connection prompt, and toggle MCP tool exposure mode (**On-Demand `search`** vs **All `full`**).
- **Isolated Environments**: Create, open, rename, or delete isolated environments (`persist:env_<id>`), each with independent cookies, storage, and optional HTTP / SOCKS5 proxy.
- **Network Capture, Passwords & Privacy**: Filter captured requests on the active tab by status code; manage autofill credentials encrypted via OS keyring; revoke site permissions, inspect disk usage by category, and clean up expired screenshots and caches in one click.

## Coordinate-Grid Screenshots & Full-Window Previews

- **`page_tree` (Accessibility Element Tree)**: Reads a deduplicated interactive element tree (not an image) with incremental `diff: true` support and `[e12]` refs for `page_click` / `page_type`.
- **`page_screenshot` (Web Viewport)**: Renders a 100px APCA adaptive-contrast coordinate grid directly in main-process BGRA memory as a fast `1x` JPEG (supports `returnImage: false` for zero-token disk saves). Pass the returned `shotId` back into `page_click` to click pixel readings directly without DPR math.
- **`window_screenshot` (Full-Window Composite)**: Composites the tab strip, address bar, web page, control guardrails, and overlays into a single frame for inspecting app-level UI states.
- **Window & Video Element Recording**: `window_record` records the headed window into a `faststart` MP4; `page_record_video` records individual HTML5 `<video>` elements via `captureStream`.
