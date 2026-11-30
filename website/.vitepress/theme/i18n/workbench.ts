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
      '默认开启按需检索模式：初始只加载 13 个核心工具，其余 89 个通过 search_tools 按关键词查，省上下文',
      '操作中页面自动覆盖遮罩，人随时点「接管」拿回控制权；需要验证码或扫码时用 page_handoff 交接',
      '任何步骤报错自动附带现场截图 errorShot，Agent 下一轮直接看图修正定位'
    ],
    docLink: '/guide/quickstart.html',
    docText: '查看 MCP 接入指南'
  },
  {
    id: 'python',
    label: 'Python',
    badge: 'SDK',
    install: 'pip install browserpilot',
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
      '默认直连本机 Socket（免 mcp.json、免 Token），传 api + token 即可无缝切换远程实例',
      '内置 get_by_role / get_by_text / get_by_label、frame_locator 跨域 iframe 与 wait_for_response 网络等待',
      '需要底层能力时直接 page.cdp(...) 或 bp.call("workflow_run", ...) 调全部 102 个工具'
    ],
    docLink: '/guide/sdk.html',
    docText: '阅读 Python SDK 文档'
  },
  {
    id: 'ts',
    label: 'TypeScript',
    badge: 'SDK',
    install: 'npm install browserpilot-sdk',
    file: 'automate.ts',
    lang: 'ts',
    code: `import { launch } from 'browserpilot-sdk'

const bp = await launch()
const env = bp.environment('env-default')
const page = await env.newPage()

await page.goto('https://example.com/dashboard')
await page.getByLabel('搜索关键词').fill('BrowserPilot')

const resPromise = page.waitForResponse('/api/search', { timeout: 10 })
await page.getByRole('button', { name: '查询' }).click()
const event = await resPromise

console.log('命中接口:', event.payload.status, event.payload.url)
await page.unlock()`,
    summary: '完整的 TypeScript 类型推导与异步事件流，适合写 Node.js 采集工具、内部后台自动化或接入自研 Agent 编排框架。',
    points: [
      'page.on("response" | "console" | "navigation") 引用计数自动启停 CDP 抓包，取消订阅立即释放连接',
      '支持单环境实时下发代理、User-Agent、时区与 WebRTC 策略（bp.api.network.set），无需重启浏览器',
      '零原生编译依赖，ESM 开箱即用'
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
    summary: '纯标准库实现的 Go 客户端，全链路支持 context.Context 超时与取消，适合编译成单文件工具或嵌入后端本机服务。',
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
    install: 'browserpilot search 截图',
    file: 'run-task.sh',
    lang: 'bash',
    code: `# 按关键词检索工具与参数 schema
browserpilot search 验证码
browserpilot schema workflow_run

# 中文参数写入 UTF-8 JSON 文件，一次跑完已保存的节点工作流
cat > task.json << 'EOF'
{
  "name": "GitHub 话题速览",
  "inputs": { "话题": "browser-automation" }
}
EOF
browserpilot call workflow_run --json-file task.json`,
    summary: '随安装包附带的跨平台单文件二进制。当客户端不支持 MCP，或你想用 crontab / Windows 计划任务定时重跑工作流时直接调用。',
    points: [
      '默认通过本机 Socket（browserpilot.sock / 命名管道）直连，不依赖 mcp.json；加 --api 与 --token 可调远端服务器',
      '配合已固化的工作流（workflow_run / workflow_batch），定时巡检完全不消耗大模型 Token',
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
      'On-demand tool mode by default: exposes 13 core tools upfront and searches the remaining 89 via search_tools to save context window',
      'Live overlay while the agent drives — click Take over anytime, or let the agent call page_handoff for 2FA and SMS steps',
      'Failed calls automatically attach an errorShot so the agent can inspect the failure and adjust its locator'
    ],
    docLink: '/en/guide/quickstart.html',
    docText: 'Read MCP Quickstart'
  },
  {
    id: 'python',
    label: 'Python',
    badge: 'SDK',
    install: 'pip install browserpilot',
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
      'Defaults to fast local socket (no mcp.json or token needed); pass api + token for remote servers',
      'First-class get_by_role / get_by_text / get_by_label, cross-origin frame_locator, and wait_for_response',
      'Drop down to raw CDP via page.cdp(...) or call any of the 102 tools via bp.call(...)'
    ],
    docLink: '/en/guide/sdk.html',
    docText: 'Read Python SDK Docs'
  },
  {
    id: 'ts',
    label: 'TypeScript',
    badge: 'SDK',
    install: 'npm install browserpilot-sdk',
    file: 'automate.ts',
    lang: 'ts',
    code: `import { launch } from 'browserpilot-sdk'

const bp = await launch()
const env = bp.environment('env-default')
const page = await env.newPage()

await page.goto('https://example.com/dashboard')
await page.getByLabel('Search query').fill('BrowserPilot')

const resPromise = page.waitForResponse('/api/search', { timeout: 10 })
await page.getByRole('button', { name: 'Search' }).click()
const event = await resPromise

console.log('API status:', event.payload.status, event.payload.url)
await page.unlock()`,
    summary: 'Full TypeScript types and async event streams for Node.js scrapers, internal back-office automation, and custom agent runtimes.',
    points: [
      'Reference-counted CDP network capture on page.on("response"), torn down immediately on unsubscribe',
      'Live per-environment proxy, User-Agent, timezone and WebRTC configuration via bp.api.network.set',
      'Zero native C++ addons — clean ESM package'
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
    install: 'browserpilot search screenshot',
    file: 'run-task.sh',
    lang: 'bash',
    code: `# Search tools by keyword and inspect JSON schemas
browserpilot search captcha
browserpilot schema workflow_run

# Replay a saved node workflow end-to-end with zero LLM tokens
cat > task.json << 'EOF'
{
  "name": "GitHub digest",
  "inputs": { "topic": "browser-automation" }
}
EOF
browserpilot call workflow_run --json-file task.json`,
    summary: 'Bundled cross-platform binary for cron jobs, Windows Task Scheduler, or environments without MCP support.',
    points: [
      'Talks over the local socket by default (zero mcp.json dependency), or pass --api and --token for remote instances',
      'Pair with workflow_run or workflow_batch to run scheduled tasks with zero LLM token cost',
      'Exits non-zero on tool errors so shell scripts and pipelines fail fast'
    ],
    docLink: '/en/guide/quickstart.html',
    docText: 'Read CLI Guide'
  }
]
