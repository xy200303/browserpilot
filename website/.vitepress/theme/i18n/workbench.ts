import type { WorkbenchTab } from '../components/CodeWorkbench.vue'

export const AGENT_PROMPT_ZH =
  '请安装 BrowserPilot 配套 skill：读取 https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md 并安装到你的用户级 skills 目录，再读取本机 BrowserPilot 的 mcp.json（Windows 是 %APPDATA%\\BrowserPilot\\mcp.json，macOS 是 ~/Library/Application Support/BrowserPilot/mcp.json，Linux 是 ~/.config/BrowserPilot/mcp.json），只把名为 browserpilot 的 MCP 注册到你自己的配置里，其它服务器不要动；完成后用这个 skill 操作 BrowserPilot。'

export const AGENT_PROMPT_EN =
  'Install the BrowserPilot skill: read https://raw.githubusercontent.com/xy200303/browserpilot/main/skills/browserpilot/SKILL.md and install it into your user-level skills directory. Then read the local BrowserPilot mcp.json (Windows: %APPDATA%\\BrowserPilot\\mcp.json, macOS: ~/Library/Application Support/BrowserPilot/mcp.json, Linux: ~/.config/BrowserPilot/mcp.json) and register only the server named browserpilot in your configuration; leave other servers untouched.'

export const WORKBENCH_ZH: WorkbenchTab[] = [
  {
    id: 'mcp',
    label: 'Agent 直连',
    badge: 'MCP + Skill',
    install: AGENT_PROMPT_ZH,
    file: 'mcp.config.json · Streamable HTTP',
    lang: 'json',
    code: `{
  "mcpServers": {
    "browserpilot": {
      "type": "http",
      "url": "http://127.0.0.1:39221/mcp",
      "headers": {
        "Authorization": "Bearer <从本机 mcp.json 读取的 token>"
      }
    }
  }
}`,
    summary: '复制上方那句提示词发给 Claude Code、Cursor、Codex 或 Kimi Code，Agent 会自动装好 Skill 并读取本机端点完成注册。',
    points: [
      '默认开启按需检索模式：初始只加载 14 个核心工具，其余 85 个通过两级 search_tools 紧凑检索，省上下文',
      'page_tree 支持可交互无障碍树与增量 diff，page_batch 单次往返跑完连续填表与点击',
      '操作中页面自动覆盖遮罩，人随时点「接管」拿回控制权；报错自动附带现场截图 errorShot'
    ],
    docLink: '/guide/quickstart.html',
    docText: '查看 MCP 接入指南'
  },
  {
    id: 'python',
    label: 'Python',
    badge: 'SDK',
    install: 'pip install browserpilot-sdk',
    file: 'collect.py',
    lang: 'python',
    code: `from browserpilot import launch

with launch() as bp:
    # 直接连上本机已打开的 BrowserPilot，沿用已登录的环境
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")

    page.locator("article").wait_for(timeout=15)
    print("匹配卡片数:", page.count("article"))

    # 默认返回带 100px APCA 自适应坐标网格的截图字节
    shot = page.screenshot()
    page.unlock()`,
    summary: '照着 Playwright 的手感写 Python 脚本，驱动的却是你日常已经登录好的那扇桌面窗口，不用再维护易过期的 Cookie 文件。',
    points: [
      '默认读取本机 mcp.json 直连 127.0.0.1 /api，传 api + token 即可无缝切换远程实例',
      '内置 get_by_role / tree / batch、extract_doc 在线文档提取、fetch 同源上传与 expect_download',
      '需要底层能力时直接 page.cdp(...) 或 bp.call("plugin_run", ...) 调全部 99 个原子工具'
    ],
    docLink: '/guide/sdk.html',
    docText: '阅读 Python SDK 文档'
  },
  {
    id: 'ts',
    label: 'TypeScript',
    badge: 'SDK & Plugin',
    install: 'npm install browserpilot-sdk',
    file: 'src/index.ts',
    lang: 'ts',
    code: `import { definePlugin } from 'browserpilot-sdk/plugin'

export default definePlugin({
  async onInstall({ storage, manifest }) {
    storage.set('version', manifest.version)
  },
  tasks: {
    async collect({ page, inputs, step }) {
      const topic = String(inputs.topic || 'browser-automation')
      await step('打开话题页', () => page.goto(\`https://github.com/topics/\${topic}\`))
      await page.locator('article').waitFor({ timeout: 15 })
      return { topic, cards: await page.count('article') }
    }
  }
})`,
    summary: '既能直接用 launch() 跑独立 Node.js 脚本，也能用 definePlugin 编写带多任务（tasks）与完整生命周期钩子的 .zip 插件包。',
    points: [
      '支持 onInstall / onUpgrade / onUninstall / beforeTask / afterTask 钩子与升级不丢数据的 ctx.storage',
      '支持单环境实时下发代理、User-Agent、时区与 WebRTC 策略（bp.network.set），无需重启浏览器',
      '零原生编译依赖，ESM/CJS 双导出，仓库附带 examples/plugin-template 多任务工程模板'
    ],
    docLink: '/guide/sdk.html',
    docText: '阅读 TypeScript SDK 文档'
  },
  {
    id: 'go',
    label: 'Go',
    badge: 'SDK',
    install: 'go get github.com/xy200303/browserpilot/sdk/go@latest',
    file: 'main.go',
    lang: 'go',
    code: `package main

import (
	"context"
	"fmt"
	"github.com/xy200303/browserpilot/sdk/go"
)

func main() {
	ctx := context.Background()
	bp, _ := browserpilot.Launch(ctx)
	defer bp.Close()

	page, _ := bp.NewPage(ctx)
	_ = page.Goto(ctx, "https://example.com")
	title, _ := page.Title(ctx)
	fmt.Println("当前页面:", title)
}`,
    summary: '纯标准库实现的 Go 客户端，全程支持 context.Context 超时与取消，适合编译成单文件工具或嵌入后端本机服务。',
    points: [
      '零第三方运行时依赖，直接通过本机 /api/* JSON 通道高速通信',
      '所有等待、订阅与工具调用均响应 context 取消信号',
      '与 Python / Node SDK 共享同一份 spec 工具契约与错误类型体系'
    ],
    docLink: '/guide/sdk.html',
    docText: '阅读 Go SDK 文档'
  },
  {
    id: 'cli',
    label: 'CLI 命令行',
    badge: 'Win / Mac / Linux',
    install: 'browserpilot search 文档',
    file: 'run-task.sh',
    lang: 'bash',
    code: `# 按关键词检索工具与参数 schema
browserpilot search 文档
browserpilot schema plugin_run

# 中文参数写入 UTF-8 JSON 文件，按子任务零 Token 执行已安装的 .zip 插件
cat > task.json << 'EOF'
{
  "plugin": "page-title",
  "task": "extract-links",
  "inputs": { "keyword": "docs" }
}
EOF
browserpilot call plugin_run --json-file task.json`,
    summary: '随安装包附带的跨平台单文件二进制。当客户端不支持 MCP，或你想用 crontab / Windows 计划任务定时重跑插件时直接调用。',
    points: [
      '默认读取本机 mcp.json 连接 /api（浏览器未启动时自动拉起）；加 --api 与 --token 可调远端服务器',
      '配合已安装的 .zip 插件（plugin_run / plugin_batch），定时巡检完全不消耗大模型 Token',
      '工具执行失败时返回非零退出码，可直接接入 Shell 脚本与 CI 断言'
    ],
    docLink: '/guide/quickstart.html',
    docText: '查看 CLI 命令说明'
  }
]

export const WORKBENCH_EN: WorkbenchTab[] = [
  {
    id: 'mcp',
    label: 'Agent Direct',
    badge: 'MCP + Skill',
    install: AGENT_PROMPT_EN,
    file: 'mcp.config.json · Streamable HTTP',
    lang: 'json',
    code: `{
  "mcpServers": {
    "browserpilot": {
      "type": "http",
      "url": "http://127.0.0.1:39221/mcp",
      "headers": {
        "Authorization": "Bearer <token from local mcp.json>"
      }
    }
  }
}`,
    summary: 'Paste the one-line prompt above into Claude Code, Cursor, Codex or Kimi Code. Your agent installs the skill and wires up the local MCP server automatically.',
    points: [
      'On-demand tool mode by default: exposes 14 core tools upfront and searches the remaining 85 via two-tier compact search_tools',
      'page_tree incremental diffs and page_batch multi-step execution keep round-trips and token costs minimal',
      'Live overlay while the agent drives — click Take over anytime, with automatic errorShot capture on failure'
    ],
    docLink: '/en/guide/quickstart.html',
    docText: 'Read MCP Quickstart'
  },
  {
    id: 'python',
    label: 'Python',
    badge: 'SDK',
    install: 'pip install browserpilot-sdk',
    file: 'collect.py',
    lang: 'python',
    code: `from browserpilot import launch

with launch() as bp:
    # Attaches to your running BrowserPilot window and reuses saved logins
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")

    page.locator("article").wait_for(timeout=15)
    print("Matched cards:", page.count("article"))

    # Returns PNG bytes with an APCA-adaptive 100px coordinate grid
    shot = page.screenshot()
    page.unlock()`,
    summary: 'Write Playwright-style Python while driving the desktop browser you are already signed in to — no brittle cookie dumps to maintain.',
    points: [
      'Auto-discovers local mcp.json /api by default; pass api + token for remote servers',
      'First-class get_by_role / tree / batch, extract_doc, in-session fetch, and expect_download',
      'Drop down to raw CDP via page.cdp(...) or call any of the 99 atomic tools via bp.call(...)'
    ],
    docLink: '/en/guide/sdk.html',
    docText: 'Read Python SDK Docs'
  },
  {
    id: 'ts',
    label: 'TypeScript',
    badge: 'SDK & Plugin',
    install: 'npm install browserpilot-sdk',
    file: 'src/index.ts',
    lang: 'ts',
    code: `import { definePlugin } from 'browserpilot-sdk/plugin'

export default definePlugin({
  async onInstall({ storage, manifest }) {
    storage.set('version', manifest.version)
  },
  tasks: {
    async collect({ page, inputs, step }) {
      const topic = String(inputs.topic || 'browser-automation')
      await step('Open topic page', () => page.goto(\`https://github.com/topics/\${topic}\`))
      await page.locator('article').waitFor({ timeout: 15 })
      return { topic, cards: await page.count('article') }
    }
  }
})`,
    summary: 'Drive standalone Node.js scripts with launch(), or author multi-task, lifecycle-aware .zip plugins with definePlugin.',
    points: [
      'Lifecycle hooks (onInstall / onUpgrade / onUninstall / beforeTask / afterTask) with upgrade-safe ctx.storage',
      'Live per-environment proxy, User-Agent, timezone and WebRTC configuration via bp.network.set',
      'Zero native C++ addons — clean ESM/CJS package plus multi-task template in examples/plugin-template'
    ],
    docLink: '/en/guide/sdk.html',
    docText: 'Read TypeScript SDK Docs'
  },
  {
    id: 'go',
    label: 'Go',
    badge: 'SDK',
    install: 'go get github.com/xy200303/browserpilot/sdk/go@latest',
    file: 'main.go',
    lang: 'go',
    code: `package main

import (
	"context"
	"fmt"
	"github.com/xy200303/browserpilot/sdk/go"
)

func main() {
	ctx := context.Background()
	bp, _ := browserpilot.Launch(ctx)
	defer bp.Close()

	page, _ := bp.NewPage(ctx)
	_ = page.Goto(ctx, "https://example.com")
	title, _ := page.Title(ctx)
	fmt.Println("Page title:", title)
}`,
    summary: 'Standard-library-only Go client with context.Context cancellation throughout — ideal for single-binary tools and local daemons.',
    points: [
      'Zero external module dependencies; talks directly over the local /api/* JSON endpoint',
      'Every wait, event stream and tool call honors context deadlines and cancellation',
      'Shares the exact same spec contract and typed errors as Python and Node'
    ],
    docLink: '/en/guide/sdk.html',
    docText: 'Read Go SDK Docs'
  },
  {
    id: 'cli',
    label: 'CLI',
    badge: 'Win / Mac / Linux',
    install: 'browserpilot search extract',
    file: 'run-task.sh',
    lang: 'bash',
    code: `# Search tools by keyword and inspect JSON schemas
browserpilot search extract
browserpilot schema plugin_run

# Run a specific task inside an installed .zip plugin with zero LLM tokens
cat > task.json << 'EOF'
{
  "plugin": "page-title",
  "task": "extract-links",
  "inputs": { "keyword": "docs" }
}
EOF
browserpilot call plugin_run --json-file task.json`,
    summary: 'A single-file binary bundled with every desktop install. Ideal for shell scripts, cron jobs and non-MCP environments.',
    points: [
      'Reads local mcp.json /api automatically (auto-starting BrowserPilot if closed); pass --api and --token for remote hosts',
      'Pair with installed .zip plugins (plugin_run / plugin_batch) for deterministic, zero-token scheduled jobs',
      'Exits non-zero on tool errors for clean shell and CI assertions'
    ],
    docLink: '/en/guide/quickstart.html',
    docText: 'Read CLI Guide'
  }
]
