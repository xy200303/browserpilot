import { workflowSite } from './icon'
import { stripCommentsPreserveLines } from './workflow-outline'
import type { WorkflowEdge, WorkflowNode, WorkflowTargetMode } from './types'

const PAGE_INTERACTION_TYPES = new Set([
  'click',
  'fill',
  'select',
  'press',
  'scroll',
  'swipe',
  'stroke',
  'upload',
  'handoff',
  'captcha',
  'wait',
  'download',
  'script',
  'cdp',
  'http-request'
])

/**
 * 校验并标准化一条 Chrome Extension 风格的网址匹配规则。
 * 支持：
 * 1. `<all_urls>` -> 匹配全部 http / https 网页
 * 2. 标准 `<scheme>://<host><path>`（如 `*://*.zhipin.com/*`, `https://github.com/topics/*`）
 * 3. 简写域名（如 `zhipin.com` 或 `*.bilibili.com`）-> 自动规范化为 `*://*.zhipin.com/*`
 */
export function normalizeMatchPattern(raw: string): string {
  const text = raw.trim()
  if (!text) return ''
  if (text === '<all_urls>' || text === '*') return '<all_urls>'
  if (text.includes('://')) {
    const idx = text.indexOf('://')
    const scheme = text.slice(0, idx).toLowerCase()
    const rest = text.slice(idx + 3)
    const slash = rest.indexOf('/')
    const host = (slash >= 0 ? rest.slice(0, slash) : rest).toLowerCase()
    const path = slash >= 0 ? rest.slice(slash) : '/*'
    return `${scheme}://${host}${path || '/*'}`
  }
  const slash = text.indexOf('/')
  const hostRaw = (slash >= 0 ? text.slice(0, slash) : text).toLowerCase()
  const path = slash >= 0 ? `${text.slice(slash)}${text.endsWith('*') ? '' : '*'}` : '/*'
  const host = hostRaw.startsWith('*.') || hostRaw === '*' ? hostRaw : `*.${hostRaw.replace(/^www\./, '')}`
  return `*://${host}${path}`
}

export function isHttpWebUrl(url: string): boolean {
  if (!url) return false
  try {
    const parsed = new URL(url)
    return parsed.protocol === 'http:' || parsed.protocol === 'https:'
  } catch {
    return false
  }
}

function escapeRegex(text: string): string {
  return text.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
}

export function urlMatchesPattern(url: string, rawPattern: string): boolean {
  if (!isHttpWebUrl(url)) return false
  const pattern = normalizeMatchPattern(rawPattern)
  if (!pattern) return false
  if (pattern === '<all_urls>') return true

  let parsed: URL
  try {
    parsed = new URL(url)
  } catch {
    return false
  }

  const idx = pattern.indexOf('://')
  if (idx < 0) return false
  const scheme = pattern.slice(0, idx)
  const rest = pattern.slice(idx + 3)
  const slash = rest.indexOf('/')
  const hostPattern = slash >= 0 ? rest.slice(0, slash) : rest
  const pathPattern = slash >= 0 ? rest.slice(slash) : '/*'

  const proto = parsed.protocol.slice(0, -1).toLowerCase()
  if (scheme !== '*' && scheme !== proto) return false
  if (scheme === '*' && proto !== 'http' && proto !== 'https') return false

  const host = parsed.hostname.toLowerCase()
  if (hostPattern !== '*') {
    if (hostPattern.startsWith('*.')) {
      const root = hostPattern.slice(2)
      if (host !== root && !host.endsWith(`.${root}`)) return false
    } else if (host !== hostPattern) {
      return false
    }
  }

  const fullPath = `${parsed.pathname}${parsed.search}`
  const pathRegex = new RegExp(`^${pathPattern.split('*').map(escapeRegex).join('.*')}$`)
  return pathRegex.test(fullPath) || pathRegex.test(parsed.pathname)
}

export function urlMatchesAny(url: string, patterns: readonly string[]): boolean {
  if (!patterns.length) return false
  return patterns.some((pattern) => urlMatchesPattern(url, pattern))
}

function graphHasPageNodes(nodes: WorkflowNode[]): boolean {
  for (const node of nodes) {
    const kind = node.data?.type
    if (kind === 'goto' || PAGE_INTERACTION_TYPES.has(kind)) return true
    if (kind === 'loop' && Array.isArray(node.data?.nodes)) {
      if (graphHasPageNodes(node.data.nodes as WorkflowNode[])) return true
    }
  }
  return false
}

function startsWithGoto(nodes: WorkflowNode[], edges: WorkflowEdge[]): boolean {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  const start = nodes.find((node) => node.data?.type === 'start')
  if (!start) return false

  const queue: string[] = [start.id]
  const seen = new Set<string>()
  while (queue.length > 0) {
    const cur = queue.shift()!
    if (seen.has(cur)) continue
    seen.add(cur)
    const nextIds = edges.filter((e) => e.source === cur).map((e) => e.target)
    for (const nextId of nextIds) {
      const target = byId.get(nextId)
      if (!target) continue
      const kind = target.data?.type
      if (kind === 'goto') return true
      // 允许 start -> code / extract / if-else 预处理参数后紧接 goto（例如先拼 BV 号 URL 再 goto）
      if (kind === 'code' || kind === 'extract' || kind === 'if-else') {
        queue.push(target.id)
      }
    }
  }
  return false
}

function patternFromSiteOrigin(origin: string): string {
  if (!origin) return ''
  try {
    const host = new URL(origin).hostname.toLowerCase().replace(/^www\./, '')
    if (!host) return ''
    return `*://*.${host}/*`
  } catch {
    return ''
  }
}

export type InferredWorkflowSpec = {
  targetMode: Exclude<WorkflowTargetMode, 'auto'>
  matches: string[]
  site: string
  isSiteSpecific: boolean
}

export function inferWorkflowSpec(input: {
  graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }
  declaredMatches?: string[]
  declaredTargetMode?: WorkflowTargetMode
}): InferredWorkflowSpec {
  const { graph, declaredMatches, declaredTargetMode } = input
  const site = workflowSite(graph.nodes)
  const cleanDeclared = (declaredMatches ?? []).map(normalizeMatchPattern).filter(Boolean)

  let targetMode: Exclude<WorkflowTargetMode, 'auto'>
  if (declaredTargetMode && declaredTargetMode !== 'auto') {
    targetMode = declaredTargetMode
  } else if (startsWithGoto(graph.nodes, graph.edges)) {
    targetMode = 'new-tab'
  } else if (graphHasPageNodes(graph.nodes)) {
    targetMode = 'active-page'
  } else {
    targetMode = 'pure'
  }

  let matches: string[]
  if (cleanDeclared.length > 0) {
    matches = cleanDeclared
  } else if (targetMode === 'pure') {
    matches = []
  } else if (targetMode === 'new-tab') {
    const derived = patternFromSiteOrigin(site)
    matches = derived ? [derived] : []
  } else {
    const derived = patternFromSiteOrigin(site)
    matches = derived ? [derived] : ['<all_urls>']
  }

  const isSiteSpecific = matches.length > 0 && !matches.includes('<all_urls>')
  return { targetMode, matches, site, isSiteSpecific }
}

export function inferScriptWorkflowSpec(input: {
  code: string
  declaredMatches?: string[]
  declaredTargetMode?: WorkflowTargetMode
}): InferredWorkflowSpec {
  const { code, declaredMatches, declaredTargetMode } = input
  const stripped = stripCommentsPreserveLines(code || '')
  const cleanDeclared = (declaredMatches ?? []).map(normalizeMatchPattern).filter(Boolean)

  // Extract first http(s) origin from script body or declaredMatches
  let site = ''
  const gotoUrlMatch =
    stripped.match(/\bpage\.goto\s*\(\s*['"`](https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?)/) ??
    stripped.match(/\bpage_navigate['"`]\s*,\s*\{[^}]*url\s*:\s*['"`](https?:\/\/[a-zA-Z0-9.-]+(?::\d+)?)/) ??
    stripped.match(/https?:\/\/[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/)
  if (gotoUrlMatch) {
    const candidate = gotoUrlMatch[1] || gotoUrlMatch[0]
    try {
      site = new URL(candidate).origin
    } catch {
      site = ''
    }
  }
  if (!site && cleanDeclared.length > 0 && !cleanDeclared.includes('<all_urls>')) {
    const hostPart = cleanDeclared[0]
      .replace(/^[a-z*]+:\/\//i, '')
      .split('/')[0]
      .replace(/^\*\./, '')
    if (hostPart && hostPart !== '*' && hostPart.includes('.')) {
      site = `https://${hostPart}`
    }
  }

  const hasGoto =
    /\bpage\.goto\s*\(/.test(stripped) || /\bcall\s*\(\s*['"`]page_navigate['"`]/.test(stripped)
  const usesPage =
    hasGoto ||
    /\bpage\.[a-zA-Z]/.test(stripped) ||
    /\bcall\s*\(\s*['"`](?:page_|captcha_|net_)/.test(stripped)

  let targetMode: Exclude<WorkflowTargetMode, 'auto'>
  if (declaredTargetMode && declaredTargetMode !== 'auto') {
    targetMode = declaredTargetMode
  } else if (hasGoto) {
    targetMode = 'new-tab'
  } else if (usesPage) {
    targetMode = 'active-page'
  } else {
    targetMode = 'pure'
  }

  let matches: string[]
  if (cleanDeclared.length > 0) {
    matches = cleanDeclared
  } else if (targetMode === 'pure') {
    matches = []
  } else if (targetMode === 'new-tab') {
    const derived = patternFromSiteOrigin(site)
    matches = derived ? [derived] : []
  } else {
    const derived = patternFromSiteOrigin(site)
    matches = derived ? [derived] : ['<all_urls>']
  }

  const isSiteSpecific = matches.length > 0 && !matches.includes('<all_urls>')
  return { targetMode, matches, site, isSiteSpecific }
}

export function formatMatchSummary(matches: readonly string[]): string {
  if (!matches.length) return ''
  if (matches.includes('<all_urls>')) return '<all_urls>'
  const first = matches[0]
    .replace(/^\*:\/\//, '')
    .replace(/^https?:\/\//, '')
    .replace(/^\*\./, '')
    .replace(/\/\*$/, '')
  return matches.length > 1 ? `${first} +${matches.length - 1}` : first
}
