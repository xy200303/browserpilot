// 从运行中的 App 抓一份工具目录快照，落到 sdk/spec/tools.json。
// 默认读取本机 mcp.json 连接 /api；若设置了 BROWSERPILOT_API + BROWSERPILOT_TOKEN 则走远端。
// 用法：node sdk/scripts/dump-tools.mjs [输出路径]
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { connect } from '../node/dist/index.js'

const out = process.argv[2] || fileURLToPath(new URL('../spec/tools.json', import.meta.url))
const bp = await connect()
try {
  const raw = await bp.transport.tools()
  const tools = raw.map((tool) => ({
    name: tool.name,
    description: tool.description,
    inputSchema: tool.inputSchema
  }))
  const pkg = JSON.parse(
    (await import('node:fs')).readFileSync(fileURLToPath(new URL('../../package.json', import.meta.url)), 'utf8')
  )
  const version = pkg.version
  mkdirSync(dirname(out), { recursive: true })
  writeFileSync(
    out,
    JSON.stringify({ appVersion: version, count: tools.length, tools }, null, 2) + '\n',
    'utf8'
  )
  console.log(`✓ ${tools.length} 个工具 → ${out}（App v${version}）`)
} finally {
  await bp.close()
}
