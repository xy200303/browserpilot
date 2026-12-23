import { copyFileSync, readFileSync, writeFileSync } from 'node:fs'
import { home } from '../src/home.ts'
import { marketRepo, origin, repo, version } from '../src/site.ts'

const output = new URL('../dist/public/', import.meta.url)
const read = (name) => readFileSync(new URL(name, output), 'utf8')
const write = (name, lines) => writeFileSync(new URL(name, output), lines.join('\n') + '\n')

const pages = JSON.parse(read('search.json')).filter((page) => !page.href.includes('#'))
const overview = [
  '# BrowserPilot',
  '',
  '> ' + home.en.description,
  '',
  `Version ${version}. Local desktop browser for AI agents and scripts across Windows, macOS and Linux. Each environment uses an isolated Chromium persistent partition and window with per-profile HTTP/SOCKS/PAC proxy, timezone and WebRTC settings.`,
  'Exposes Streamable HTTP MCP (/mcp, 14 core tools upfront + 85 on-demand tools via two-tier search_tools) and HTTP API (/api/*) for Python, TypeScript and Go SDKs, the cross-platform CLI, and multi-task TypeScript .zip plugins with lifecycle hooks (onInstall, onUpgrade, onUninstall, beforeTask, afterTask) and persistent storage.',
]

const references = [
  '## Sources',
  '',
  `- [Release v${version}](${repo}/releases/tag/v${version})`,
  `- [Quickstart (MCP & CLI)](${origin}/en/guide/quickstart)`,
  `- [Python / TypeScript / Go SDK](${origin}/en/guide/sdk)`,
  `- [Multi-Task & Lifecycle Plugins](${origin}/en/guide/plugins)`,
  `- [Core Concepts](${origin}/en/guide/concepts)`,
  `- [Copyable Recipes](${origin}/en/guide/recipes)`,
  `- [Download & Install](${origin}/en/download)`,
  `- [Agent Skill (SKILL.md)](${repo}/blob/main/skills/browserpilot/SKILL.md)`,
  `- [Plugin Market](${marketRepo})`,
]

const index = [...overview]
const full = [...overview]

for (const lang of ['zh', 'en']) {
  const en = lang === 'en'
  const href = en ? '/en' : '/'
  const { title, description } = home[lang]
  const file = (page) => (page.href === '/' ? 'index.md' : page.href.slice(1) + '.md')
  const docs = pages.filter((page) => page.href.startsWith('/en/') === en)
  const landing = { title, text: description, href }

  write(file(landing), [
    `# BrowserPilot — ${title}`,
    '',
    description,
    '',
    '```sh',
    'pip install browserpilot-sdk',
    'npm install browserpilot-sdk',
    'go get github.com/xy200303/browserpilot/sdk/go@latest',
    '```',
    '',
    ...docs.map((doc) => `- [${doc.title}](${origin}${doc.href})`),
    `- [GitHub](${repo})`,
  ])

  index.push('', en ? '## English' : '## 简体中文', '')
  for (const page of [landing, ...docs]) {
    // Keep legacy .html links working next to clean directory paths.
    if (page.href !== '/') {
      const path = page.href.slice(1)
      copyFileSync(new URL(path + '/index.html', output), new URL(path + '.html', output))
    }
    index.push(`- [${page.title}](${origin}${page.href}) ([Markdown](${origin}/${file(page)})) — ${page.text}`)
    full.push('', read(file(page)).trim())
  }
}

write('llms.txt', [...index, '', `- [Full text](${origin}/llms-full.txt)`, '', ...references])
write('llms-full.txt', [...full, '', ...references])
