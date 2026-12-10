import type { MessageShape } from './shape'
import type { zhCN } from './zh-CN'

export const enUS: MessageShape<typeof zhCN> = {
  hero: {
    notice: { tag: 'v0.24.0', text: 'Multi-task & full-lifecycle TS .zip plugins, low-latency token-saving automation engine, Cockpit UI & 99 atomic tools' },
    kicker: 'LOCAL MCP · SDK · MULTI-TASK TS PLUGIN ENGINE',
    title: ['The browser you are signed in to,', 'now driven by your agent.'],
    titleMobile: ['Already signed in,', 'your agent drives.'],
    sub: 'Sessions stay in isolated local environments. You sign in or pass 2FA once; your AI agent, SDK scripts and compiled .zip plugins continue in that exact same window — no second headless browser, no cookie exports, instant human takeover anytime.',
    cta: {
      download: 'Download v0.24.0',
      docs: '60s Quickstart',
      sdk: 'Explore SDKs'
    },
    promptBadge: 'Agent Setup',
    promptCopy: 'Copy Agent Prompt',
    promptCopied: 'Prompt Copied',
    meta: ['127.0.0.1 Local Only', 'Windows · macOS · Linux', '99 Atomic Tools', 'Light & Dark Cockpit UI']
  },
  demo: {
    bar: 'BrowserPilot · Live Exam Run · 1280 × 800',
    pill: 'env-default · control: agent',
    captionStrong: '13-second recorded run: ',
    caption: 'opening a live online quiz, reading each question, selecting answers and submitting — 5/5 correct, 100 points, inside the real desktop window.',
    time: '13s · Real Window · Silent Loop'
  },
  stats: [
    { value: '99', label: 'Atomic Tools', note: '14 core tools upfront + two-tier compact search' },
    { value: '3', label: 'Official SDKs', note: 'Python · TypeScript · Go with Playwright ergonomics' },
    { value: '.zip', label: 'Multi-Task Plugins', note: 'lifecycle hooks + persistent storage, zero LLM tokens' },
    { value: '0', label: 'Cloud Relay', note: 'cookies and captures never leave your machine' }
  ],
  bento: {
    eyebrow: 'Architecture',
    title: 'Built from the ground up for <span>human-agent co-driving</span>',
    lead: 'Combines an everyday desktop browser, a local MCP server, isolated multi-account profiles and a TypeScript .zip plugin runtime in one process.',
    c1: {
      tag: 'Human-in-the-Loop',
      title: 'One window, three explicit control states',
      desc: 'An overlay guards the page while the agent acts. Call page_handoff for SMS, QR login or payment review and resume automatically once completed — or click Take over anytime.',
      s1: 'Overlay active; one click takes control back',
      s2: 'Overlay lifted with banner until human finishes',
      s3: 'Human and script act together seamlessly'
    },
    c2: {
      tag: 'Multi-Profile & Proxy',
      title: 'Isolated environments with per-profile proxy',
      desc: 'Every environment maps to its own persistent Chromium partition and window. Configure HTTP/SOCKS proxies, PAC scripts, User-Agent, timezone and WebRTC per profile on the fly.',
      e1: 'Direct · Primary workspace',
      e2: 'Fixed Proxy · Cross-border ops',
      e3: 'PAC Script · Staging sandbox'
    },
    c3: {
      tag: 'APCA Coordinate Grid',
      title: 'Contrast-adaptive coordinate grid & app preview',
      desc: 'Screenshots carry a 100px grid tuned per-tile via APCA contrast plus crop origin badges, so vision models click exact viewport coordinates without DPR math.'
    },
    c4: {
      tag: 'Multi-Task TS Plugin Engine',
      title: 'Multi-task & full-lifecycle TypeScript .zip plugins',
      desc: 'Declare a suite of site tasks plus onInstall, onUpgrade, onUninstall, beforeTask and afterTask hooks with upgrade-safe ctx.storage, running locally with zero LLM round-trips.',
      chips: ['tasks[] capability suites', 'Install / Uninstall hooks', 'Upgrade-safe ctx.storage', 'plugin_record TS codegen', '4-channel Result Workbench']
    },
    c5: {
      tag: 'Online Docs, Fetch & Media',
      title: 'Online doc extraction · in-session fetch · streaming media',
      desc: 'Harvest full Markdown & tables from virtual-scroll or Canvas docs; stream local multipart uploads inside the browser session with zero plaintext cookies; mux DASH tracks into MP4.',
      chips: ['page_extract_doc harvest', 'page_fetch zero-cookie leak', 'DASH two-track muxing', 'net_recent zero-setup debug']
    },
    c6: {
      tag: 'Speed & Token-Saving Engine',
      title: 'Warm CDP leases · incremental page_tree · single-round-trip page_batch',
      desc: 'MCP exposes 14 core tools upfront and searches the remaining 85 via two-tier compact search_tools. page_tree deduplicates AX nodes with incremental diffs, page_batch runs multi-step flows in 1 call, and MutationObserver waits eliminate polling lag.',
      chips: ['page_tree incremental diff', 'page_batch 1-call sequences', 'Shadow DOM / OOPIF pierce', 'download_manage scoped saves', '20s warm CDP lease']
    }
  },
  workbench: {
    eyebrow: 'Four Ways to Drive',
    title: 'Prompt an AI agent or write code — <span>against the same live window</span>',
    lead: 'MCP, official Python / TypeScript / Go SDKs and the bundled cross-platform CLI all speak to the same local endpoint and 99 atomic tools.',
    copy: 'Copy',
    copied: 'Copied',
    install: 'Quickstart'
  },
  how: {
    eyebrow: 'How It Works',
    title: 'From a one-off prompt <span>to a portable .zip plugin</span>',
    lead: 'Let an LLM explore unfamiliar pages once, then compile the logic into a fast, typed TypeScript plugin.'
  },
  steps: [
    {
      n: '01',
      title: 'Sign in once inside an environment',
      desc: 'Create or open an environment and sign in normally. Cookies stay in the local persistent partition even after closing the window.',
      src: '/shots/settings.png',
      alt: 'BrowserPilot settings and isolated environments panel'
    },
    {
      n: '02',
      title: 'Let your agent or SDK take the wheel',
      desc: 'Paste the one-line prompt into Claude Code or Cursor, or run a Python / TS / Go script. Watch it live and take over whenever needed.',
      src: '/shots/agent-mask.png',
      alt: 'Agent operating HUD overlay with instant take-over and stop buttons'
    },
    {
      n: '03',
      title: 'Package as a .zip plugin for zero-token replay',
      desc: 'Bind site URL matches, trigger plugins right from the address-bar quick panel or scheduler, and inspect tables, files and logs inline.',
      src: '/shots/workflow.png',
      alt: 'Site-matched Page Plugins quick panel and 4-channel Result Workbench'
    }
  ],
  compareSection: {
    eyebrow: 'Comparison',
    title: 'How it compares to Playwright, browser extensions & <span>desktop RPA</span>',
    lead: 'Use headless Playwright for Linux CI pipelines; use BrowserPilot for authenticated, human-supervised work on your desktop.',
    hint: 'Swipe horizontally to view the full table',
    head: ['Dimension', 'Raw Playwright / Puppeteer', 'Extension MCPs', 'Traditional RPA', 'BrowserPilot']
  },
  compare: [
    {
      scene: 'Login persistence',
      hand: 'Manual storageState dumps that expire under anti-bot checks.',
      ext: 'Shares your main profile, making multi-account isolation hard.',
      rpa: 'Tied to desktop sessions; switching accounts is heavy.',
      bp: 'Dedicated persistent partition + proxy per environment; closing keeps logins.'
    },
    {
      scene: 'Human handoff',
      hand: 'Hard to pause mid-script for 2FA or visual verification.',
      ext: 'No explicit lock; human and AI clicks collide.',
      rpa: 'Usually aborts or requires manual restart.',
      bp: 'Built-in overlay lock, instant Take over button, and page_handoff auto-resume.'
    },
    {
      scene: 'Replay cost',
      hand: 'Zero token cost, high upfront authoring and maintenance.',
      ext: 'Re-runs every step through the LLM — slow and token-heavy.',
      rpa: 'Zero tokens for fixed flows, costly per-seat licensing.',
      bp: 'Explore with an agent once, then run compiled .zip TS plugins locally with zero tokens.'
    },
    {
      scene: 'Developer ergonomics',
      hand: 'Great code libraries, no built-in MCP or visual handoff.',
      ext: 'MCP tools only, no multi-language coding SDKs.',
      rpa: 'Proprietary GUI, poor integration with modern codebases.',
      bp: 'Local MCP + Playwright-style Python / TS / Go SDKs + TS plugin template + CLI.'
    }
  ],
  gallery: {
    eyebrow: 'Interface & Specs',
    title: 'Refined Cockpit workspace, <span>transparent local storage</span>',
    lead: 'Plugin center, quick panel, network capture and run history all live inside tabs — zero background daemons or cloud accounts.',
    shots: [
      { src: '/shots/tasks.png', title: 'Plugin Center & .zip Dropzone', desc: 'Install plugins from the market or drag and drop a compiled .zip archive, fill typed parameters, or copy an agent prompt.' },
      { src: '/shots/run-detail.png', title: '4-Channel Result Workbench', desc: 'Every plugin run presents structured tables and scalars, inline CSV/image file previews, print logs and failure screenshots.' },
      { src: '/shots/workflow.png', title: 'Site-Matched Quick Panel', desc: 'Filters installed plugins by Chrome-style URL matches rules for the active tab, with one-click execution and live cancellation.' }
    ],
    specs: [
      { k: 'Release & Platforms', v: 'v0.24.0 · Windows x64, macOS Apple Silicon (arm64), Linux x64' },
      { k: 'Core Stack', v: 'Electron 45 · Chromium · React 19 · Tailwind v4 · TypeScript 5 · Chrome DevTools Protocol' },
      { k: 'Security Boundary', v: 'MCP (/mcp) & HTTP API (/api) bind to 127.0.0.1 by default with random Bearer token and Origin validation' },
      { k: 'Resource Control', v: 'Background tab throttling & auto-hibernation (default 4 live tabs per window), configurable headless cap' },
      { k: 'Local Data Path', v: 'Windows %APPDATA%\\BrowserPilot · macOS ~/Library/Application Support/BrowserPilot · Linux ~/.config/BrowserPilot' },
      { k: 'Source & Signing', v: 'Public source repository (no OSS redistribution license yet); installers are currently unsigned' }
    ]
  },
  faqSection: {
    eyebrow: 'FAQ',
    title: 'Six questions developers ask first'
  },
  faqs: [
    {
      q: 'Can the agent accidentally click a payment or delete button?',
      a: 'Tool calls execute immediately by default. For sensitive steps like checkout, deletion or publishing, call page_handoff in your prompt or plugin code: the overlay lifts, raises a prompt banner, and waits for you to finish before continuing.'
    },
    {
      q: 'Does the Python / TypeScript / Go SDK download another Chromium?',
      a: 'No. launch() attaches to your running or installed BrowserPilot desktop app first so your logins and environments are right there. It only downloads a release archive on clean machines where BrowserPilot is not installed yet.'
    },
    {
      q: 'Will 99 MCP tools bloat my LLM context window?',
      a: 'No. BrowserPilot defaults to on-demand search mode: only 14 core tools are advertised initially, and keyword search_tools returns compact parameter summaries until a specific schema is requested. Combined with page_tree incremental diffs and page_batch, token usage stays minimal.'
    },
    {
      q: 'Can it run on a headless Linux server?',
      a: 'BrowserPilot is a desktop browser built for human-in-the-loop sessions and requires a display server (headless mode hides the window while using the same desktop Chromium). On Linux servers, pair it with Xvfb and remote desktop for initial logins.'
    },
    {
      q: 'How do I run multiple accounts on the same site without cookie collisions?',
      a: 'Create a dedicated environment per account (env_create). Each environment has its own isolated Chromium partition and can bind its own proxy, timezone and User-Agent via network_set.'
    },
    {
      q: 'How do I bypass the unsigned installer prompt on Windows or macOS?',
      a: 'Builds are not code-signed yet. On Windows SmartScreen, click More info → Run anyway. On macOS, drag the app to Applications and run xattr -cr /Applications/BrowserPilot.app once.'
    }
  ],
  final: {
    title: 'Install once, <span>hand tedious web work to your agent</span>',
    sub: 'Open BrowserPilot, paste the setup prompt into your coding agent, or attach in three lines of Python, TypeScript or Go.',
    download: 'Download v0.24.0',
    docs: 'Read Quickstart',
    footnote: '100% Local · Zero Cloud Upload · Windows / macOS / Linux · © 2026 BrowserPilot'
  }
}
