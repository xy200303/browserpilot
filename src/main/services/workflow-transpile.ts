import type { WorkflowApp, WorkflowEdge, WorkflowNode, WorkflowParam } from '@shared/types'
import { inferWorkflowSpec } from '@shared/workflow-match'
import { normalizeWorkflowParams, serializeMetaBlock } from './workflow-parser'

export function isLegacyWorkflowJson(text: string): boolean {
  const trimmed = text.replace(/^\uFEFF/, '').trim()
  if (!trimmed.startsWith('{')) return false
  try {
    const parsed = JSON.parse(trimmed) as Record<string, unknown>
    const wf = parsed?.workflow as Record<string, unknown> | undefined
    const graph = wf?.graph as Record<string, unknown> | undefined
    return Array.isArray(graph?.nodes) && Array.isArray(graph?.edges)
  } catch {
    return false
  }
}

const TEMPLATE_RE = /\{\{#([\w\u4e00-\u9fff.-]+)#\}\}/g

function indentLines(text: string, spaces: number): string {
  const pad = ' '.repeat(spaces)
  return text
    .split(/\r?\n/)
    .map((line) => (line.trim() ? `${pad}${line}` : ''))
    .join('\n')
}

function selectorExpr(selector: unknown): string {
  if (!Array.isArray(selector) || selector.length < 2) return 'undefined'
  const parts = selector.map((s) => String(s))
  return `__read(state, ${JSON.stringify(parts)})`
}

function templateExpr(raw: unknown): string {
  const str = typeof raw === 'string' ? raw : String(raw ?? '')
  if (!TEMPLATE_RE.test(str)) {
    TEMPLATE_RE.lastIndex = 0
    return JSON.stringify(str)
  }
  TEMPLATE_RE.lastIndex = 0
  const onlyMatch = str.match(/^\{\{#([\w\u4e00-\u9fff.-]+)#\}\}$/)
  if (onlyMatch) {
    return `String(__read(state, ${JSON.stringify(onlyMatch[1].split('.'))}) ?? '')`
  }
  let escaped = ''
  let last = 0
  for (const m of str.matchAll(TEMPLATE_RE)) {
    const idx = m.index ?? 0
    escaped += str
      .slice(last, idx)
      .replace(/\\/g, '\\\\')
      .replace(/`/g, '\\`')
      .replace(/\$\{/g, '\\${')
    const segs = m[1].split('.')
    escaped += `\${__read(state, ${JSON.stringify(segs)}) ?? ''}`
    last = idx + m[0].length
  }
  escaped += str
    .slice(last)
    .replace(/\\/g, '\\\\')
    .replace(/`/g, '\\`')
    .replace(/\$\{/g, '\\${')
  return `\`${escaped}\``
}

function locatorObjectExpr(raw: unknown): string | null {
  if (!raw || typeof raw !== 'object') return null
  const item = raw as Record<string, unknown>
  const entries: string[] = []
  for (const key of ['selector', 'xpath', 'text', 'role', 'name'] as const) {
    if (typeof item[key] === 'string' && item[key]) {
      entries.push(`${key}: ${templateExpr(item[key])}`)
    }
  }
  if (item.textMatch === 'exact' || item.textMatch === 'contains') {
    entries.push(`textMatch: ${JSON.stringify(item.textMatch)}`)
  }
  if (item.nameMatch === 'exact' || item.nameMatch === 'contains') {
    entries.push(`nameMatch: ${JSON.stringify(item.nameMatch)}`)
  }
  if (!entries.length) return null
  return `{ ${entries.join(', ')} }`
}

function conditionExpr(condRaw: unknown): string {
  if (!condRaw || typeof condRaw !== 'object') return 'false'
  const item = condRaw as Record<string, unknown>
  const op = String(item.comparison_operator || 'not empty')
  if (op === 'locator') {
    const loc = locatorObjectExpr(item.locator) || '{}'
    return `(await page.isVisible(${loc}).catch(() => false))`
  }
  const left = `String(${selectorExpr(item.variable_selector)} ?? '')`
  const right = typeof item.value === 'string' ? templateExpr(item.value) : '""'
  if (op === 'contains') return `${left}.includes(${right})`
  if (op === 'is') return `${left} === ${right}`
  if (op === 'empty') return `${left}.trim() === ''`
  return `${left}.trim() !== ''`
}

function declaredVarsExpr(variables: unknown): string {
  if (!Array.isArray(variables) || variables.length === 0) return '{ ...inputs }'
  const props: string[] = ['...inputs']
  for (const item of variables) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const key = typeof rec.variable === 'string' ? rec.variable.trim() : ''
    if (!key) continue
    props.push(`${JSON.stringify(key)}: ${selectorExpr(rec.value_selector)}`)
  }
  return `{ ${props.join(', ')} }`
}

function emitNodeChain(
  nodeId: string,
  nodes: Map<string, WorkflowNode>,
  edges: WorkflowEdge[],
  seen: Set<string>,
  indent: number,
  standaloneCaptcha: boolean
): string[] {
  if (seen.has(nodeId)) return []
  const node = nodes.get(nodeId)
  if (!node) return []
  seen.add(nodeId)

  const pad = ' '.repeat(indent)
  const data = node.data as Record<string, unknown> & { type: string; title?: string }
  const kind = String(data.type || '')
  const title = String(data.title || kind || node.id)
  const lines: string[] = []

  const nextTargets = (handle = 'source'): string[] =>
    edges.filter((e) => e.source === nodeId && (e.sourceHandle || 'source') === handle).map((e) => e.target)

  if (kind === 'start') {
    for (const nxt of nextTargets('source')) {
      lines.push(...emitNodeChain(nxt, nodes, edges, seen, indent, standaloneCaptcha))
    }
    return lines
  }

  if (kind === 'end') {
    const outList = Array.isArray(data.outputs) ? data.outputs : []
    if (outList.length > 0) {
      for (const item of outList) {
        if (!item || typeof item !== 'object') continue
        const rec = item as Record<string, unknown>
        const key = typeof rec.variable === 'string' ? rec.variable : ''
        if (!key) continue
        lines.push(`${pad}result[${JSON.stringify(key)}] = ${selectorExpr(rec.value_selector)}`)
      }
    }
    return lines
  }

  if (kind === 'if-else') {
    const cases = Array.isArray(data.cases)
      ? (data.cases.filter((c) => c && typeof c === 'object') as Array<Record<string, unknown>>)
      : []
    cases.forEach((item, idx) => {
      const caseId = String(item.case_id || 'true')
      const conds = Array.isArray(item.conditions) ? item.conditions : []
      const joined = conds.length ? conds.map(conditionExpr).join(' && ') : 'true'
      const kw = idx === 0 ? 'if' : 'else if'
      lines.push(`${pad}${kw} (${joined}) {`)
      const branchSeen = new Set(seen)
      for (const nxt of nextTargets(caseId)) {
        lines.push(...emitNodeChain(nxt, nodes, edges, branchSeen, indent + 2, standaloneCaptcha))
      }
      lines.push(`${pad}}`)
    })
    const elseTargets = nextTargets('false')
    if (elseTargets.length > 0) {
      lines.push(`${pad}else {`)
      const branchSeen = new Set(seen)
      for (const nxt of elseTargets) {
        lines.push(...emitNodeChain(nxt, nodes, edges, branchSeen, indent + 2, standaloneCaptcha))
      }
      lines.push(`${pad}}`)
    }
    return lines
  }

  if (kind === 'goto') {
    lines.push(`${pad}await step(${JSON.stringify(title)}, async () => {`)
    lines.push(`${pad}  await page.goto(${templateExpr(data.url ?? '')})`)
    lines.push(`${pad}  await __syncSys()`)
    lines.push(`${pad}})`)
  } else if (kind === 'click') {
    const hasXY = data.x != null && String(data.x) !== '' && data.y != null && String(data.y) !== ''
    const loc = locatorObjectExpr(data.locator)
    lines.push(`${pad}await step(${JSON.stringify(title)}, async () => {`)
    if (hasXY) {
      lines.push(`${pad}  await page.call('page_click', { x: Number(${templateExpr(data.x)}), y: Number(${templateExpr(data.y)}) })`)
    } else if (loc) {
      lines.push(`${pad}  await page.click(${loc})`)
    }
    lines.push(`${pad}})`)
  } else if (kind === 'fill') {
    const loc = locatorObjectExpr(data.locator) || '{}'
    const method = data.entry === 'paste' ? 'fill' : 'type'
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.${method}(${loc}, ${templateExpr(data.text ?? '')}))`)
  } else if (kind === 'select') {
    const loc = locatorObjectExpr(data.locator) || '{}'
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.select(${loc}, ${templateExpr(data.option ?? '')}))`)
  } else if (kind === 'press') {
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.press(${templateExpr(data.shortcut ?? 'Enter')}))`)
  } else if (kind === 'scroll') {
    const dir = data.direction === 'up' ? 'up' : 'down'
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.scroll({ direction: ${JSON.stringify(dir)} }))`)
  } else if (kind === 'swipe') {
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.call('page_swipe', { direction: ${templateExpr(data.direction ?? 'down')} }))`)
  } else if (kind === 'stroke') {
    const loc = (data.locator && typeof data.locator === 'object' ? (data.locator as Record<string, unknown>) : {})
    const sel = typeof loc.selector === 'string' ? loc.selector : ''
    const vb = Array.isArray(data.viewBox) && data.viewBox.length === 2 ? JSON.stringify([Number(data.viewBox[0]), Number(data.viewBox[1])]) : 'undefined'
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.draw({ selector: ${JSON.stringify(sel)}, path: ${templateExpr(data.path ?? '')}, viewBox: ${vb}, verify: ${data.verify === false ? 'false' : 'true'} }))`)
  } else if (kind === 'upload') {
    const loc = locatorObjectExpr(data.locator)
    const paths = Array.isArray(data.paths) ? `[${data.paths.map((p) => templateExpr(p)).join(', ')}]` : '[]'
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.upload(${paths}${loc ? `, ${loc}` : ''}))`)
  } else if (kind === 'handoff') {
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.handoff(${templateExpr(data.message ?? '')}))`)
  } else if (kind === 'wait') {
    const loc = locatorObjectExpr(data.locator) || '{}'
    const waitState = data.state === 'gone' ? 'gone' : 'appear'
    const timeout = Math.max(1, Number(data.timeout ?? 10))
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.waitFor(${loc}, { state: ${JSON.stringify(waitState)}, timeout: ${timeout} }))`)
  } else if (kind === 'download') {
    const loc = (data.locator && typeof data.locator === 'object' ? (data.locator as Record<string, unknown>) : {})
    const argsParts: string[] = []
    if (typeof loc.selector === 'string' && loc.selector) argsParts.push(`selector: ${templateExpr(loc.selector)}`)
    if (typeof loc.xpath === 'string' && loc.xpath) argsParts.push(`xpath: ${templateExpr(loc.xpath)}`)
    if (typeof data.savePath === 'string' && data.savePath.trim()) argsParts.push(`savePath: ${templateExpr(data.savePath)}`)
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, () => page.saveMedia({ ${argsParts.join(', ')} }))`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'captcha') {
    const engine = typeof data.engine === 'string' && data.engine ? data.engine : 'auto'
    const retries = Number.isFinite(Number(data.retries)) ? Number(data.retries) : 2
    lines.push(
      `${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, () => page.solveCaptcha({ engine: ${JSON.stringify(engine)}, retries: ${retries}, strict: ${standaloneCaptcha ? 'true' : 'false'} }))`
    )
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'http-request') {
    const method = String(data.method || 'GET').toUpperCase()
    const rawHeaders = typeof data.headers === 'string' ? data.headers : ''
    const headerPairs: string[] = []
    for (const line of rawHeaders.split('\n')) {
      const sp = line.indexOf(':')
      if (sp > 0) {
        headerPairs.push(`${JSON.stringify(line.slice(0, sp).trim())}: ${templateExpr(line.slice(sp + 1).trim())}`)
      }
    }
    const bodyVal =
      typeof data.body === 'string'
        ? data.body
        : data.body && typeof data.body === 'object' && typeof (data.body as { data?: unknown }).data === 'string'
          ? String((data.body as { data: string }).data)
          : undefined
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    lines.push(
      `${pad}  const res = await page.fetch(${templateExpr(data.url ?? '')}, { method: ${JSON.stringify(method)}, headers: { ${headerPairs.join(', ')} }${bodyVal !== undefined && method !== 'GET' && method !== 'HEAD' ? `, body: ${templateExpr(bodyVal)}` : ''} })`
    )
    lines.push(`${pad}  const bodyText = typeof res.bodyText === 'string' ? res.bodyText : (typeof res.body === 'string' ? res.body : JSON.stringify(res.json ?? ''))`)
    lines.push(`${pad}  let parsedJson = res.json ?? null`)
    lines.push(`${pad}  if (!parsedJson && bodyText) { try { parsedJson = JSON.parse(bodyText) } catch {} }`)
    lines.push(`${pad}  return { status_code: res.status ?? 0, body: bodyText, json: parsedJson }`)
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'script') {
    const src = typeof data.source === 'string' ? data.source.trim() : 'return {}'
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    lines.push(`${pad}  const nodeInputs = ${declaredVarsExpr(data.variables)}`)
    lines.push(
      `${pad}  return await page.evaluate(\`(async () => { const inputs = \${JSON.stringify(nodeInputs)}; \${${JSON.stringify(src)}} })()\`)`
    )
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'code') {
    const src = typeof data.code === 'string' ? data.code.trim() : 'return {}'
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    lines.push(`${pad}  const inputs = ${declaredVarsExpr(data.variables)}`)
    lines.push(indentLines(src, indent + 2))
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'cdp') {
    lines.push(`${pad}await step(${JSON.stringify(title)}, () => page.cdp(${templateExpr(data.method ?? '')}, ${JSON.stringify(data.params ?? {})}))`)
  } else if (kind === 'extract') {
    const pattern = typeof data.pattern === 'string' ? data.pattern : ''
    const flags = typeof data.flags === 'string' ? data.flags : ''
    const group = typeof data.group === 'number' ? data.group : 1
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    lines.push(`${pad}  const text = String(${selectorExpr(data.variable_selector)} ?? '')`)
    lines.push(`${pad}  const re = new RegExp(${JSON.stringify(pattern)}, ${JSON.stringify(flags.includes('g') ? flags : `${flags}g`)})`)
    lines.push(`${pad}  const matches = Array.from(text.matchAll(re), (m) => m[${group}] ?? m[0] ?? '')`)
    lines.push(`${pad}  if (!matches.length) throw new Error('No regex match')`)
    lines.push(`${pad}  return { value: matches[0], matches }`)
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'export') {
    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    if (Array.isArray(data.data_selector)) {
      lines.push(`${pad}  const path = await output.csv(${selectorExpr(data.data_selector)})`)
      lines.push(`${pad}  return { path }`)
    } else {
      const headersExpr = Array.isArray(data.headers)
        ? JSON.stringify(data.headers.map(String))
        : selectorExpr(data.headers_selector)
      lines.push(`${pad}  const path = await output.csv(${templateExpr(data.filename ?? 'export.csv')}, ${headersExpr}, ${selectorExpr(data.rows_selector)})`)
      lines.push(`${pad}  return { path }`)
    }
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  } else if (kind === 'loop') {
    const innerNodes = (Array.isArray(data.nodes) ? data.nodes : []) as WorkflowNode[]
    const innerEdges = (Array.isArray(data.edges) ? data.edges : []) as WorkflowEdge[]
    const innerMap = new Map(innerNodes.map((n) => [n.id, n]))
    const targeted = new Set(innerEdges.map((e) => e.target))
    const entries = innerNodes.filter((n) => !targeted.has(n.id)).map((n) => n.id)
    const mode = data.mode === 'until' ? 'until' : 'list'
    const max = typeof data.max === 'number' ? data.max : 40
    const keepGoing = String(data.continueOnError) === 'true'

    lines.push(`${pad}state[${JSON.stringify(node.id)}] = await step(${JSON.stringify(title)}, async () => {`)
    lines.push(`${pad}  const prevLoop = state.loop`)
    lines.push(`${pad}  const collected = []`)
    if (mode === 'list') {
      lines.push(`${pad}  const listItems = Array.isArray(${selectorExpr(data.items_selector)}) ? ${selectorExpr(data.items_selector)} : []`)
      lines.push(`${pad}  for (let i = 0; i < listItems.length; i += 1) {`)
      lines.push(`${pad}    state.loop = { index: i + 1, item: listItems[i] }`)
    } else {
      lines.push(`${pad}  for (let i = 0; i < ${max}; i += 1) {`)
      lines.push(`${pad}    state.loop = { index: i + 1 }`)
    }
    lines.push(`${pad}    let lastNode = {}`)
    if (keepGoing) {
      lines.push(`${pad}    try {`)
      for (const entry of entries) {
        lines.push(...emitNodeChain(entry, innerMap, innerEdges, new Set(), indent + 6, false))
      }
      lines.push(`${pad}      collected.push({ ...(lastNode || {}) })`)
      lines.push(`${pad}    } catch (err) {`)
      lines.push(`${pad}      collected.push({ error: err instanceof Error ? err.message : String(err), failedAt: i + 1 })`)
      lines.push(`${pad}    }`)
    } else {
      for (const entry of entries) {
        lines.push(...emitNodeChain(entry, innerMap, innerEdges, new Set(), indent + 4, false))
      }
      lines.push(`${pad}    collected.push({ ...(lastNode || {}) })`)
    }
    if (mode === 'until' && data.until) {
      lines.push(`${pad}    if (${conditionExpr(data.until)}) break`)
    }
    lines.push(`${pad}  }`)
    lines.push(`${pad}  state.loop = prevLoop`)
    lines.push(`${pad}  return { output: collected, index: collected.length }`)
    lines.push(`${pad}})`)
    lines.push(`${pad}lastNode = state[${JSON.stringify(node.id)}]`)
  }

  for (const nxt of nextTargets('source')) {
    lines.push(...emitNodeChain(nxt, nodes, edges, seen, indent, standaloneCaptcha))
  }
  return lines
}

export function transpileLegacyWorkflowToJs(raw: WorkflowApp): {
  code: string
  id: string
  name: string
  slug?: string
} {
  const graph = raw.workflow.graph
  const startNode = graph.nodes.find((n) => n.data?.type === 'start')
  const params: WorkflowParam[] = normalizeWorkflowParams(startNode?.data?.variables)
  const spec = inferWorkflowSpec({
    graph,
    declaredMatches: raw.app.matches,
    declaredTargetMode: raw.app.targetMode
  })

  const metaBlock = serializeMetaBlock({
    id: raw.id,
    name: raw.app.name.trim(),
    description: raw.app.description?.trim() ?? '',
    icon: raw.app.icon?.trim() || undefined,
    matches: raw.app.matches ?? (spec.matches.length > 0 ? spec.matches : undefined),
    targetMode: raw.app.targetMode ?? spec.targetMode,
    params
  })

  const actionNodes = graph.nodes.filter((n) => n.data?.type !== 'start' && n.data?.type !== 'end')
  const standaloneCaptcha = actionNodes.length === 1 && actionNodes[0]?.data?.type === 'captcha'

  // Idiomatic white-box script for standalone slider captcha workflow
  if (standaloneCaptcha) {
    const capData = actionNodes[0].data as Record<string, unknown>
    const engine = typeof capData.engine === 'string' && capData.engine ? capData.engine : 'auto'
    const retries = Number.isFinite(Number(capData.retries)) ? Number(capData.retries) : 2
    const title = String(capData.title || 'Solve slider captcha')
    const code = [
      metaBlock,
      '',
      'export default async function run({ page, step }) {',
      `  const res = await step(${JSON.stringify(title)}, async () => {`,
      `    return await page.solveCaptcha({ engine: ${JSON.stringify(engine)}, retries: ${retries}, strict: true })`,
      '  })',
      '  return { solved: res.solved, attempts: res.attempts }',
      '}',
      ''
    ].join('\n')
    return { code, id: raw.id, name: raw.app.name.trim(), slug: raw.slug }
  }

  const nodeMap = new Map(graph.nodes.map((n) => [n.id, n]))
  const bodyLines: string[] = [
    '  const __read = (bag, path) => path.reduce((cur, k) => (cur && typeof cur === "object" ? cur[k] : undefined), bag)',
    '  const state = { input: inputs, sys: { url: "", title: "", tabId: page.id, env: page.env } }',
    '  const __syncSys = async () => {',
    '    if (!page.id) return',
    '    state.sys.url = await page.url().catch(() => "")',
    '    state.sys.title = await page.title().catch(() => "")',
    '  }',
    '  await __syncSys()',
    '  let lastNode = {}',
    '  const result = {}'
  ]

  if (startNode) {
    bodyLines.push(...emitNodeChain(startNode.id, nodeMap, graph.edges, new Set(), 2, false))
  }
  bodyLines.push('  return Object.keys(result).length > 0 ? result : lastNode')

  const code = `${metaBlock}\n\nexport default async function run({ page, bp, inputs, step, output, console }) {\n${bodyLines.join('\n')}\n}\n`
  return { code, id: raw.id, name: raw.app.name.trim(), slug: raw.slug }
}
