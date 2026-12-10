import { mkdirSync, writeFileSync } from 'fs'
import { join, resolve } from 'path'
import type { PluginManifest } from '@shared/types'
import { normalizeMatchPattern } from '@shared/workflow-match'
import { slugFromName } from './plugin-store'

export type RecordedToolCall = {
  tool: string
  args: Record<string, unknown>
}

function cleanArgs(args: Record<string, unknown>, omit: string[] = ['tabId', 'env']): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(args)) {
    if (omit.includes(k) || v === undefined) continue
    out[k] = v
  }
  return out
}

function locatorTargetExpr(args: Record<string, unknown>): string | null {
  if (typeof args.selector === 'string' && args.selector && !args.pierce && !args.within && args.index === undefined && !args.frame) {
    return JSON.stringify(args.selector)
  }
  if (typeof args.label === 'string' && args.label) {
    return `page.getByLabel(${JSON.stringify(args.label)})`
  }
  if (typeof args.placeholder === 'string' && args.placeholder) {
    return `page.getByPlaceholder(${JSON.stringify(args.placeholder)})`
  }
  if (typeof args.testId === 'string' && args.testId) {
    return `page.getByTestId(${JSON.stringify(args.testId)})`
  }
  if (typeof args.role === 'string' && args.role && !args.within && args.index === undefined && !args.frame) {
    const opts: Record<string, unknown> = {}
    if (typeof args.name === 'string' && args.name) opts.name = args.name
    if (args.nameMatch === 'exact') opts.exact = true
    return Object.keys(opts).length
      ? `page.getByRole(${JSON.stringify(args.role)}, ${JSON.stringify(opts)})`
      : `page.getByRole(${JSON.stringify(args.role)})`
  }
  if (typeof args.text === 'string' && args.text && !args.within && args.index === undefined && !args.frame) {
    return args.textMatch === 'exact'
      ? `page.getByText(${JSON.stringify(args.text)}, { exact: true })`
      : `page.getByText(${JSON.stringify(args.text)})`
  }
  if (typeof args.xpath === 'string' && args.xpath && !args.pierce && !args.frame) {
    return `page.xpath(${JSON.stringify(args.xpath)})`
  }

  const spec: Record<string, unknown> = {}
  for (const key of ['role', 'name', 'nameMatch', 'text', 'textMatch', 'label', 'placeholder', 'testId', 'alt', 'selector', 'xpath', 'within', 'index', 'pierce', 'frame']) {
    if (args[key] !== undefined && args[key] !== '') spec[key] = args[key]
  }
  return Object.keys(spec).length ? JSON.stringify(spec) : null
}

/**
 * Convert a single MCP tool call into an idiomatic Workflow 2.0 JS snippet.
 * Shared by `workflow_record` (Playwright-style codegen) and the 106-Tool Schema Visual Action Inserter!
 */
export function toolCallToJsStep(call: RecordedToolCall): { line?: string; skip?: string } {
  const { tool, args } = call

  if (tool === 'page_navigate') {
    const url = typeof args.url === 'string' ? args.url.trim() : ''
    if (!url) return { skip: 'missing url' }
    return { line: `await step(${JSON.stringify(`Open ${url.slice(0, 40)}`)}, () => page.goto(${JSON.stringify(url)}))` }
  }

  if (tool === 'page_click') {
    if (typeof args.ref === 'string' && args.ref) {
      return { skip: 'ephemeral snapshot ref' }
    }
    const loc = locatorTargetExpr(args)
    if (loc) {
      const clickOpts: Record<string, unknown> = {}
      if (args.button && args.button !== 'left') clickOpts.button = args.button
      if (args.count && Number(args.count) > 1) clickOpts.count = Number(args.count)
      const optsStr = Object.keys(clickOpts).length ? `, ${JSON.stringify(clickOpts)}` : ''
      const label = String(args.text ?? args.name ?? args.selector ?? args.xpath ?? 'element').slice(0, 32)
      if (loc.startsWith('page.')) {
        return { line: `await step(${JSON.stringify(`Click ${label}`)}, () => ${loc}.click(${optsStr.slice(2)}))` }
      }
      return { line: `await step(${JSON.stringify(`Click ${label}`)}, () => page.click(${loc}${optsStr}))` }
    }
    if (args.x !== undefined && args.y !== undefined) {
      const clean = cleanArgs(args, ['tabId', 'env', 'shotId'])
      return {
        line: `await step(${JSON.stringify(`Click (${args.x}, ${args.y})`)}, () => page.call('page_click', ${JSON.stringify(clean)}))`
      }
    }
    return { skip: 'missing click target' }
  }

  if (tool === 'page_type') {
    if (typeof args.ref === 'string' && args.ref) {
      return { skip: 'ephemeral snapshot ref' }
    }
    const text = String(args.text ?? '')
    const loc = locatorTargetExpr(args)
    if (loc) {
      const method = args.entry === 'paste' || args.via === 'inject' ? 'fill' : 'type'
      const label = String(args.label ?? args.placeholder ?? args.selector ?? args.xpath ?? 'input').slice(0, 32)
      if (loc.startsWith('page.')) {
        return { line: `await step(${JSON.stringify(`Fill ${label}`)}, () => ${loc}.${method}(${JSON.stringify(text)}))` }
      }
      return { line: `await step(${JSON.stringify(`Fill ${label}`)}, () => page.${method}(${loc}, ${JSON.stringify(text)}))` }
    }
    const clean = cleanArgs(args, ['tabId', 'env', 'shotId'])
    return { line: `await step('Type input', () => page.call('page_type', ${JSON.stringify(clean)}))` }
  }

  if (tool === 'page_key') {
    const shortcut = String(args.shortcut ?? 'Enter')
    return { line: `await step(${JSON.stringify(`Press ${shortcut}`)}, () => page.press(${JSON.stringify(shortcut)}))` }
  }

  if (tool === 'page_scroll') {
    const clean = cleanArgs(args)
    return { line: `await step(${JSON.stringify(`Scroll ${String(args.direction ?? 'down')}`)}, () => page.call('page_scroll', ${JSON.stringify(clean)}))` }
  }

  if (tool === 'page_select') {
    const loc = locatorTargetExpr(args)
    if (loc && !loc.startsWith('page.')) {
      return {
        line: `await step(${JSON.stringify(`Select ${String(args.option ?? '')}`)}, () => page.select(${loc}, ${JSON.stringify(String(args.option ?? ''))}))`
      }
    }
  }

  if (tool === 'page_upload') {
    const paths = Array.isArray(args.paths) ? args.paths : []
    const sel = typeof args.selector === 'string' && args.selector ? `, ${JSON.stringify(args.selector)}` : ''
    return { line: `await step('Upload file', () => page.upload(${JSON.stringify(paths)}${sel}))` }
  }

  if (tool === 'page_drag') {
    return { line: `await step('Drag element', () => page.drag(${JSON.stringify(cleanArgs(args, ['tabId', 'env', 'shotId']))}))` }
  }

  if (tool === 'page_draw') {
    return { line: `await step('Draw on canvas', () => page.draw(${JSON.stringify(cleanArgs(args))}))` }
  }

  if (tool === 'page_wait') {
    const clean = cleanArgs(args)
    return { line: `await step('Wait for page condition', () => page.call('page_wait', ${JSON.stringify(clean)}))` }
  }

  if (tool === 'page_fetch') {
    const { url, ...rest } = cleanArgs(args)
    const opts = Object.keys(rest).length ? `, ${JSON.stringify(rest)}` : ''
    return { line: `await step(${JSON.stringify(`Fetch ${String(url ?? '').slice(0, 36)}`)}, () => page.fetch(${JSON.stringify(String(url ?? ''))}${opts}))` }
  }

  if (tool === 'page_extract_doc') {
    const clean = cleanArgs(args)
    const opts = Object.keys(clean).length ? JSON.stringify(clean) : ''
    return { line: `await step('Extract online document', () => page.extractDoc(${opts}))` }
  }

  if (tool === 'page_save_media') {
    return { line: `await step('Save media file', () => page.saveMedia(${JSON.stringify(cleanArgs(args))}))` }
  }

  if (tool === 'page_handoff') {
    return { line: `await step('Human handoff', () => page.handoff(${JSON.stringify(String(args.message ?? ''))}))` }
  }

  // Fallback for all remaining tools in BrowserPilot's built-in tool catalog
  const clean = cleanArgs(args)
  return {
    line: `await step(${JSON.stringify(tool)}, () => bp.call(${JSON.stringify(tool)}, ${JSON.stringify(clean)}))`
  }
}

export function recordedCallsToPluginProject(input: {
  name: string
  description?: string
  taskId?: string
  taskName?: string
  calls: RecordedToolCall[]
}): {
  manifest: PluginManifest
  sourceTs: string
  steps: number
  skipped: Array<{ tool: string; reason: string }>
} {
  const stepLines: string[] = []
  const skipped: Array<{ tool: string; reason: string }> = []

  let firstNavHost = ''
  let startsWithGoto = false

  input.calls.forEach((call, index) => {
    if (call.tool === 'page_navigate' && typeof call.args.url === 'string') {
      if (index === 0) startsWithGoto = true
      if (!firstNavHost) {
        try {
          firstNavHost = new URL(call.args.url).hostname.replace(/^www\./, '')
        } catch {
          /* ignore */
        }
      }
    }
    const converted = toolCallToJsStep(call)
    if (converted.line) stepLines.push(`      ${converted.line}`)
    else if (converted.skip) skipped.push({ tool: call.tool, reason: converted.skip })
  })

  const body =
    stepLines.length > 0
      ? `${stepLines.join('\n')}\n      return { url: await page.url(), title: await page.title() }`
      : '      return { url: await page.url(), title: await page.title() }'

  const targetMode = startsWithGoto ? 'new-tab' : 'active-page'
  const matches = firstNavHost ? [normalizeMatchPattern(firstNavHost)] : targetMode === 'active-page' ? ['<all_urls>'] : undefined
  const taskId = input.taskId?.trim() || 'run'
  const taskName = input.taskName?.trim() || input.name

  const manifest: PluginManifest = {
    slug: slugFromName(input.name),
    name: input.name,
    version: '1.0.0',
    description: input.description ?? '',
    main: 'dist/index.js',
    ...(matches ? { matches } : {}),
    tasks: [
      {
        id: taskId,
        name: taskName,
        description: input.description ?? '',
        targetMode,
        params: []
      }
    ]
  }

  const sourceTs = [
    "import { definePlugin } from 'browserpilot-sdk/plugin'",
    '',
    'export default definePlugin({',
    '  async onInstall({ storage, version }) {',
    "    storage.set('installedVersion', version)",
    '  },',
    '  tasks: {',
    `    ${JSON.stringify(taskId)}: async ({ page, step }) => {`,
    body,
    '    }',
    '  }',
    '})',
    ''
  ].join('\n')

  return {
    manifest,
    sourceTs,
    steps: stepLines.length,
    skipped
  }
}

export const PLUGIN_PACK_SCRIPT_MJS = `import { build } from 'esbuild'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { deflateRawSync } from 'node:zlib'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function walkDir(rootDir, curDir, out) {
  if (!existsSync(curDir)) return
  for (const name of readdirSync(curDir)) {
    if (name === '.DS_Store') continue
    const full = join(curDir, name)
    const st = statSync(full)
    if (st.isDirectory()) walkDir(rootDir, full, out)
    else if (st.isFile()) out.push({ path: relative(rootDir, full).split(sep).join('/'), data: readFileSync(full) })
  }
}

function packZip(entries) {
  const local = []
  const central = []
  let offset = 0
  for (const item of entries) {
    const nameBuf = Buffer.from(item.path, 'utf8')
    const raw = item.data
    const deflated = raw.length > 32 ? deflateRawSync(raw, { level: 6 }) : raw
    const useDeflate = deflated.length < raw.length
    const method = useDeflate ? 8 : 0
    const body = useDeflate ? deflated : raw
    const sum = crc32(raw)
    const loc = Buffer.alloc(30 + nameBuf.length)
    loc.writeUInt32LE(0x04034b50, 0); loc.writeUInt16LE(20, 4); loc.writeUInt16LE(0x0800, 6); loc.writeUInt16LE(method, 8)
    loc.writeUInt16LE(0, 10); loc.writeUInt16LE(0x5821, 12); loc.writeUInt32LE(sum, 14)
    loc.writeUInt32LE(body.length, 18); loc.writeUInt32LE(raw.length, 22); loc.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(loc, 30)
    const cen = Buffer.alloc(46 + nameBuf.length)
    cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8)
    cen.writeUInt16LE(method, 10); cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x5821, 14); cen.writeUInt32LE(sum, 16)
    cen.writeUInt32LE(body.length, 20); cen.writeUInt32LE(raw.length, 24); cen.writeUInt16LE(nameBuf.length, 28)
    cen.writeUInt32LE(offset, 42); nameBuf.copy(cen, 46)
    local.push(loc, body); central.push(cen); offset += loc.length + body.length
  }
  const cd = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0); eocd.writeUInt16LE(central.length, 8); eocd.writeUInt16LE(central.length, 10)
  eocd.writeUInt32LE(cd.length, 12); eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, cd, eocd])
}

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'))
const slug = manifest.slug || 'plugin'
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist/index.js'
})
const entries = [
  { path: 'manifest.json', data: readFileSync('manifest.json') },
  { path: 'dist/index.js', data: readFileSync('dist/index.js') }
]
const assetFiles = []
walkDir('.', 'assets', assetFiles)
entries.push(...assetFiles)
const outZip = join('dist', \`\${slug}.zip\`)
writeFileSync(outZip, packZip(entries))
console.log('Packed plugin:', outZip)
`

export function writePluginScaffoldDir(outDir: string, manifest: PluginManifest, sourceTs: string): string {
  const root = resolve(outDir)
  mkdirSync(join(root, 'src'), { recursive: true })
  mkdirSync(join(root, 'scripts'), { recursive: true })
  const slug = manifest.slug || slugFromName(manifest.name)
  const pkgJson = {
    name: `bp-plugin-${slug}`,
    version: manifest.version || '1.0.0',
    private: true,
    type: 'module',
    scripts: {
      build: 'node scripts/build.mjs'
    },
    devDependencies: {
      'browserpilot-sdk': '^0.24.0',
      esbuild: '^0.25.0',
      typescript: '^5.8.0'
    }
  }
  const tsconfigJson = {
    compilerOptions: {
      target: 'ES2022',
      module: 'ESNext',
      moduleResolution: 'Bundler',
      strict: true,
      esModuleInterop: true,
      skipLibCheck: true
    },
    include: ['src']
  }
  writeFileSync(join(root, 'package.json'), `${JSON.stringify(pkgJson, null, 2)}\n`, 'utf8')
  writeFileSync(join(root, 'tsconfig.json'), `${JSON.stringify(tsconfigJson, null, 2)}\n`, 'utf8')
  writeFileSync(join(root, 'manifest.json'), `${JSON.stringify({ ...manifest, slug }, null, 2)}\n`, 'utf8')
  writeFileSync(join(root, 'src', 'index.ts'), sourceTs, 'utf8')
  writeFileSync(join(root, 'scripts', 'build.mjs'), PLUGIN_PACK_SCRIPT_MJS, 'utf8')
  return root
}
