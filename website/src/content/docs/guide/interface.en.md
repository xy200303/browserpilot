---
icon: AppWindow
title: Interface Overview
description: BrowserPilot Cockpit desktop structure — horizontal and vertical tabs, address bar omnibox, site-matched plugin quick panel, plugin center, 4-channel ResultWorkbench and settings.
---

BrowserPilot uses a single-window Cockpit layout: the tab strip, address bar, sidebar rail and built-in views (Plugin Center, Downloads, History, Bookmarks, Runs, Settings) all live inside one desktop window with Light / Dark / System appearance and English / Simplified Chinese switching.

## Tab Bar & Groups

- **Top & Left Dual Layouts**: Switch between horizontal top tabs and a vertical left tab rail in **Settings → General**. Top tabs place the `+` button right after the tab list with generous window-drag clearance, and support color-coded tab groups, pinned tabs and middle-click close.
- **Status Dots & Auto-Hibernation**: Tabs driven by an agent or paused for human handoff display live status dots. Background tabs beyond `maxLiveTabs` (default `4`) automatically hibernate to save memory and restore when selected.
- **One-Click Tab Prompt**: Right-click any tab to copy an agent prompt pre-filled with the environment ID and `tabId`.

## Address Bar & Site-Matched Quick Panel

- **Multi-Source Omnibox**: Enter a URL or search query (with built-in Bing, Google, Baidu, Sogou and DuckDuckGo switching) to fuzzy-match history, bookmarks and open tabs in the active environment, with full IME composition protection.
- **Current-Page Plugin Popover**: Click the **Plugins** button on the right side of the address bar (its badge shows how many installed plugin tasks match the active URL via `matches` rules). Zero-parameter tasks run in one click; parameterized tasks expand a compact form inline; active runs can be cancelled anytime.

## Plugin Center & 4-Channel ResultWorkbench

Inside the Plugin Center (`browserpilot://market`):

- **Catalog & `.zip` Dropzone**: Toggle between **Market** and **Installed**. Click **Install Plugin** to drag and drop a compiled `.zip` bundle directly onto the dropzone for installation or hot-upgrade, or install from a remote `.zip` URL.
- **Multi-Task Switcher**: Multi-task plugins present a task selector bar at the top of their detail view, rendering each task's `params` form and filtering open tabs matching that task's `matches` patterns.
- **4-Channel `ResultWorkbench`**: Every run organizes results into four views — scalar metric cards & 2D tables, file artifact cards (inline previews for CSV, images, JSON and Markdown), step & `console` logs, and raw JSON output.

## Element Trees, APCA Grid Screenshots & Window Recording

- **`page_tree` (Accessibility Element Tree)**: Reads a deduplicated interactive element tree (not an image) with incremental `diff: true` output and `[e12]` refs for `page_click` / `page_type`.
- **`page_screenshot` (Viewport Capture)**: Renders a 100px APCA adaptive-contrast coordinate grid directly in main-process BGRA memory as a `1x` JPEG (supports `returnImage: false` for zero-token disk saves). Pass the returned `shotId` to `page_click` to click pixel readings directly without DPR math.
- **`window_screenshot` & `window_record`**: Composites the entire app window into a single frame, or records the headed window into a `faststart` MP4; `page_record_video` captures individual `<video>` elements via `captureStream`.
