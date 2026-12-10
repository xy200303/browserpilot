import type { InstalledPluginTask, PluginTaskInfo, WorkflowTargetMode } from './types'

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

export type InferredWorkflowSpec = {
  targetMode: Exclude<WorkflowTargetMode, 'auto'>
  matches: string[]
  site: string
  isSiteSpecific: boolean
}

export function inferPluginSpec(input: {
  declaredMatches?: string[]
  declaredTargetMode?: WorkflowTargetMode
  declaredSite?: string
}): InferredWorkflowSpec {
  const { declaredMatches, declaredTargetMode, declaredSite } = input
  const cleanDeclared = (declaredMatches ?? []).map(normalizeMatchPattern).filter(Boolean)

  let site = ''
  if (declaredSite && declaredSite.trim()) {
    const rawSite = declaredSite.trim()
    site = /^https?:\/\//i.test(rawSite) ? rawSite : `https://${rawSite.replace(/^\/+/, '')}`
  } else if (cleanDeclared.length > 0 && !cleanDeclared.includes('<all_urls>')) {
    const hostPart = cleanDeclared[0]
      .replace(/^[a-z*]+:\/\//i, '')
      .split('/')[0]
      .replace(/^\*\./, '')
    if (hostPart && hostPart !== '*' && hostPart.includes('.')) {
      site = `https://${hostPart}`
    }
  }

  const targetMode: Exclude<WorkflowTargetMode, 'auto'> =
    declaredTargetMode && declaredTargetMode !== 'auto' ? declaredTargetMode : 'active-page'

  const matches: string[] =
    cleanDeclared.length > 0
      ? cleanDeclared
      : targetMode === 'active-page'
        ? ['<all_urls>']
        : []

  const isSiteSpecific = matches.length > 0 && !matches.includes('<all_urls>')
  return { targetMode, matches, site, isSiteSpecific }
}

export function inferPluginTasks(input: {
  tasks: InstalledPluginTask[]
  pluginMatches?: string[]
  pluginTargetMode?: WorkflowTargetMode
  pluginSite?: string
}): {
  tasks: PluginTaskInfo[]
  aggregateMatches: string[]
  primaryTargetMode: Exclude<WorkflowTargetMode, 'auto'>
  site: string
} {
  const baseSpec = inferPluginSpec({
    declaredMatches: input.pluginMatches,
    declaredTargetMode: input.pluginTargetMode,
    declaredSite: input.pluginSite
  })
  const resolvedTasks: PluginTaskInfo[] = input.tasks.map((task) => {
    const inheritedMatches = task.matches && task.matches.length > 0 ? task.matches : input.pluginMatches
    const inheritedMode = task.targetMode ?? input.pluginTargetMode
    const spec = inferPluginSpec({
      declaredMatches: inheritedMatches,
      declaredTargetMode: inheritedMode,
      declaredSite: input.pluginSite
    })
    return {
      id: task.id,
      name: task.name,
      description: task.description,
      params: task.params,
      matches: spec.matches,
      declaredMatches: task.matches ?? [],
      targetMode: spec.targetMode,
      declaredTargetMode: task.targetMode ?? 'auto',
      site: spec.site || baseSpec.site
    }
  })

  const seenMatches = new Set<string>()
  for (const m of baseSpec.matches) seenMatches.add(m)
  for (const t of resolvedTasks) {
    for (const m of t.matches) seenMatches.add(m)
  }
  const aggregateMatches = [...seenMatches]
  const primaryTargetMode = resolvedTasks[0]?.targetMode ?? baseSpec.targetMode
  const site = baseSpec.site || resolvedTasks.find((t) => t.site)?.site || ''
  return { tasks: resolvedTasks, aggregateMatches, primaryTargetMode, site }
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
