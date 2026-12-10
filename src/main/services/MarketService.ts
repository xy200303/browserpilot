import { app } from 'electron'
import { existsSync, readFileSync } from 'fs'
import { join } from 'path'
import type { WorkflowLogEntry } from '@shared/types'
import { MARKET_HOME } from '@shared/market'
import { installPluginZipBufferWithLifecycle } from './RecordService'
import { mt } from '../i18n'

const OWNER = 'xy200303'
const REPO = 'browserpilot-market'
const BRANCH = 'main'
const ALLOWED_EXT = /\.zip$/i

export type MarketEntry = {
  slug: string
  name: string
  description: string
  author: string
  category: string
  site: string
  icon: string
  file: string
}

const headers = {
  Accept: 'application/vnd.github+json',
  'User-Agent': 'BrowserPilot'
}

function parseCatalog(raw: unknown): MarketEntry[] {
  const obj = raw && typeof raw === 'object' ? (raw as { plugins?: unknown; workflows?: unknown }) : {}
  const list = Array.isArray(obj.plugins)
    ? obj.plugins
    : Array.isArray(obj.workflows)
      ? obj.workflows
      : []
  return list.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const row = item as Record<string, unknown>
    const slug = typeof row.slug === 'string' ? row.slug : ''
    const name = typeof row.name === 'string' ? row.name : ''
    const file = typeof row.file === 'string' ? row.file : ''
    if (!slug || !name || !file || !ALLOWED_EXT.test(file)) return []
    return [
      {
        slug,
        name,
        description: typeof row.description === 'string' ? row.description : '',
        author: typeof row.author === 'string' ? row.author : '',
        category:
          typeof row.category === 'string' && row.category.trim() ? row.category.trim() : mt('main.market.other'),
        site: typeof row.site === 'string' ? row.site.trim() : '',
        icon: typeof row.icon === 'string' ? row.icon.trim() : '',
        file
      }
    ]
  })
}

function localBundledMarketDir(): string | null {
  const candidates = [
    join(app.getAppPath(), 'market'),
    join(process.resourcesPath || '', 'market')
  ]
  for (const dir of candidates) {
    if (dir && existsSync(join(dir, 'index.json'))) return dir
  }
  return null
}

function readLocalMarketCatalog(): MarketEntry[] {
  const dir = localBundledMarketDir()
  if (!dir) return []
  try {
    return parseCatalog(JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')))
  } catch {
    return []
  }
}

async function readGithubBytes(apiUrl: string): Promise<Buffer> {
  const response = await fetch(apiUrl, { headers, cache: 'no-store', signal: AbortSignal.timeout(15000) })
  if (!response.ok) throw new Error(mt('main.market.githubStatus', { status: response.status }))
  const body = (await response.json()) as { content?: string; download_url?: string }
  if (typeof body.content === 'string' && body.content.trim()) {
    return Buffer.from(body.content.replace(/\s+/g, ''), 'base64')
  }
  if (typeof body.download_url === 'string' && body.download_url) {
    const dl = await fetch(body.download_url, { cache: 'no-store', signal: AbortSignal.timeout(30000) })
    if (!dl.ok) throw new Error(mt('main.market.githubStatus', { status: dl.status }))
    return Buffer.from(await dl.arrayBuffer())
  }
  throw new Error(mt('main.market.githubEmpty'))
}

function contentsUrl(path: string, ref = BRANCH): string {
  const clean = path.split('/').filter(Boolean).map(encodeURIComponent).join('/')
  return `https://api.github.com/repos/${OWNER}/${REPO}/contents/${clean}?ref=${encodeURIComponent(ref)}`
}

export async function downloadPluginZipFromUrl(url: string): Promise<Buffer> {
  let parsed: URL
  try {
    parsed = new URL(url.trim())
  } catch {
    throw new Error(mt('main.market.notUrl'))
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(mt('main.market.httpsOnly'))
  }
  if (parsed.hostname === 'github.com') {
    const parts = parsed.pathname.split('/').filter(Boolean)
    const marker = parts[2]
    if ((marker === 'blob' || marker === 'raw') && parts.length >= 5) {
      const file = parts.slice(4).join('/')
      if (!ALLOWED_EXT.test(file)) throw new Error(mt('main.market.jsonOnly'))
      return readGithubBytes(
        `https://api.github.com/repos/${parts[0]}/${parts[1]}/contents/${file.split('/').map(encodeURIComponent).join('/')}?ref=${encodeURIComponent(parts[3])}`
      )
    }
  }
  if (parsed.hostname === 'api.github.com' && parsed.pathname.includes('/contents/')) {
    return readGithubBytes(parsed.toString())
  }
  if (!ALLOWED_EXT.test(parsed.pathname)) {
    throw new Error(mt('main.market.jsonOnly'))
  }
  const res = await fetch(parsed.toString(), { cache: 'no-store', signal: AbortSignal.timeout(30000) })
  if (!res.ok) throw new Error(mt('main.market.githubStatus', { status: res.status }))
  return Buffer.from(await res.arrayBuffer())
}

export async function listMarket(): Promise<{ items: MarketEntry[]; source: string }> {
  const localItems = readLocalMarketCatalog()
  try {
    const bytes = await readGithubBytes(contentsUrl('index.json'))
    const remoteItems = parseCatalog(JSON.parse(bytes.toString('utf8')))
    const merged = new Map<string, MarketEntry>()
    for (const item of remoteItems) merged.set(item.slug, item)
    for (const item of localItems) {
      if (!merged.has(item.slug)) merged.set(item.slug, item)
    }
    const items = [...merged.values()]
    if (items.length > 0) return { items, source: MARKET_HOME }
  } catch {
    if (localItems.length > 0) return { items: localItems, source: MARKET_HOME }
  }
  if (localItems.length > 0) return { items: localItems, source: MARKET_HOME }
  throw new Error(mt('main.market.empty'))
}

export async function installMarketFile(
  file: string,
  slug?: string
): Promise<{ workflow: string; name: string; lifecycle: 'installed' | 'upgraded'; hookRan: boolean; logs: WorkflowLogEntry[] }> {
  const relative = file.replace(/\\/g, '/').replace(/^\.\//, '')
  if (!relative || relative.includes('..') || relative.startsWith('/') || !ALLOWED_EXT.test(relative)) {
    throw new Error(mt('main.market.badPath'))
  }
  const localDir = localBundledMarketDir()
  const localCandidate = localDir ? join(localDir, ...relative.split('/')) : ''
  let zipBytes: Buffer
  if (localCandidate && existsSync(localCandidate)) {
    zipBytes = readFileSync(localCandidate)
  } else {
    zipBytes = await readGithubBytes(contentsUrl(relative))
  }
  const receipt = await installPluginZipBufferWithLifecycle(zipBytes, { slug, onConflict: 'overwrite' })
  return {
    workflow: receipt.plugin.id,
    name: receipt.plugin.manifest.name,
    lifecycle: receipt.lifecycle,
    hookRan: receipt.hookRan,
    logs: receipt.logs
  }
}

export async function installMarketUrl(
  url: string,
  slug?: string
): Promise<{ workflow: string; name: string; lifecycle: 'installed' | 'upgraded'; hookRan: boolean; logs: WorkflowLogEntry[] }> {
  const bytes = await downloadPluginZipFromUrl(url)
  const receipt = await installPluginZipBufferWithLifecycle(bytes, { slug, onConflict: 'overwrite' })
  return {
    workflow: receipt.plugin.id,
    name: receipt.plugin.manifest.name,
    lifecycle: receipt.lifecycle,
    hookRan: receipt.hookRan,
    logs: receipt.logs
  }
}
