// 对着真实的 BrowserPilot 跑一遍：默认读取本机 mcp.json 连接 /api（也可设 BROWSERPILOT_API + BROWSERPILOT_TOKEN 连远端）。
// 先构建 SDK：cd sdk/node && node build.mjs
import { launch } from '../node/dist/index.js'

const log = (message) => console.log(message)
const started = Date.now()

const bp = await launch()
let page
try {
  const envs = await bp.environments()
  log(`✓ 连上 ${bp.transport.label}，环境 ${envs.length} 套：${envs.map((env) => env.id).join(', ')}`)

  page = await bp.newPage()
  log(`✓ 新标签 ${page.id}`)

  const before = await bp.call('env_list')
  await page.goto('https://example.com')
  log(`✓ 导航到 example.com，标题「${await page.title()}」`)

  const shot = await page.screenshot()
  log(`✓ 截图 ${shot.length} 字节`)

  await page.waitForText('Example', { timeout: 10 })
  log('✓ waitForText 找到 Example')

  const found = await page.count('p')
  log(`✓ count('p') = ${found}`)
  if (found === 0) console.error('⚠ 一个段落都没数到，页面可能没加载完')

  const events = await bp.transport.events({ since: before.seq, wait: 3 })
  const types = [...new Set(events.events.map((event) => event.type))]
  log(`✓ 事件 ${events.events.length} 条，类型：${types.join(', ') || '（无）'}`)
  const sawNavigation = events.events.some((event) => event.type === 'tab.navigation')
  if (!sawNavigation) console.error('⚠ 没收到 tab.navigation')

  log(`\n冒烟通过，用时 ${Date.now() - started}ms`)
} catch (error) {
  console.error('✗ 冒烟失败：', error)
  process.exitCode = 1
} finally {
  await page?.close().catch(() => undefined)
  await bp.close()
}
