import { ServerCodeBlock } from 'fumadocs-ui/components/codeblock.rsc'
import { Tab, Tabs } from 'fumadocs-ui/components/tabs'

const snippets = [
  {
    label: 'Python',
    lang: 'python',
    install: 'pip install browserpilot-sdk',
    code: `from browserpilot import launch

with launch() as bp:
    # 附着本机已登录窗口，复用持久环境
    page = bp.new_page(env="env-default")
    page.goto("https://github.com/topics/browser-automation")
    page.locator("article").wait_for(timeout=15)
    print(page.tree(mode="interactive", max_lines=16))
    page.unlock()`,
  },
  {
    label: 'TypeScript',
    lang: 'ts',
    install: 'npm install browserpilot-sdk',
    code: `import { definePlugin } from 'browserpilot-sdk/plugin'

export default definePlugin({
  onInstall({ storage, version }) {
    storage.set('installedVersion', version)
  },
  tasks: {
    async collect({ page, inputs, step }) {
      const topic = String(inputs.topic || 'browser-automation')
      await step('Open topic', () => page.goto(\`https://github.com/topics/\${topic}\`))
      return { topic, cards: await page.count('article') }
    },
  },
})`,
  },
  {
    label: 'Go',
    lang: 'go',
    install: 'go get github.com/xy200303/browserpilot/sdk/go@latest',
    code: `package main

import (
    "context"
    "fmt"
    "github.com/xy200303/browserpilot/sdk/go"
)

func main() {
    ctx := context.Background()
    bp, err := browserpilot.Launch(ctx)
    if err != nil { panic(err) }
    defer bp.Close()

    page, _ := bp.NewPage(ctx)
    _ = page.Goto(ctx, "https://example.com")
    title, _ := page.Title(ctx)
    fmt.Println(title)
}`,
  },
  {
    label: 'MCP + CLI',
    lang: 'bash',
    install: 'browserpilot search 文档',
    code: `# Streamable HTTP 端点写在 %APPDATA%/BrowserPilot/mcp.json (127.0.0.1:39221/mcp)
# 也可通过内置跨平台 CLI 零 Token 调度已安装的 .zip 多任务插件：
browserpilot schema plugin_run
browserpilot call plugin_run --plugin page-title --task extract-links`,
  },
]

export function Examples() {
  return (
    <Tabs items={snippets.map((s) => s.label)} groupId="browserpilot-sdk" persist className="bp-examples">
      {snippets.map(({ label, lang, install, code }) => (
        <Tab key={label} value={label}>
          <ServerCodeBlock code={install} lang="bash" />
          <ServerCodeBlock code={code} lang={lang} />
        </Tab>
      ))}
    </Tabs>
  )
}
