import { inferScriptWorkflowSpec } from '@shared/workflow-match'
import { serializeMetaBlock } from './workflow-parser'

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

  if (tool === 'captcha_solve') {
    return { line: `await step('Solve slider captcha', () => page.solveCaptcha(${JSON.stringify(cleanArgs(args))}))` }
  }

  if (tool === 'page_handoff') {
    return { line: `await step('Human handoff', () => page.handoff(${JSON.stringify(String(args.message ?? ''))}))` }
  }

  // Fallback for all remaining tools in BrowserPilot's 106-tool catalog!
  const clean = cleanArgs(args)
  return {
    line: `await step(${JSON.stringify(tool)}, () => bp.call(${JSON.stringify(tool)}, ${JSON.stringify(clean)}))`
  }
}

export function recordedCallsToWorkflowJs(input: {
  name: string
  description?: string
  calls: RecordedToolCall[]
}): {
  code: string
  steps: number
  skipped: Array<{ tool: string; reason: string }>
} {
  const stepLines: string[] = []
  const skipped: Array<{ tool: string; reason: string }> = []

  for (const call of input.calls) {
    const converted = toolCallToJsStep(call)
    if (converted.line) stepLines.push(`  ${converted.line}`)
    else if (converted.skip) skipped.push({ tool: call.tool, reason: converted.skip })
  }

  const body =
    stepLines.length > 0
      ? `${stepLines.join('\n')}\n  return { url: await page.url(), title: await page.title() }`
      : '  return { url: await page.url(), title: await page.title() }'

  const spec = inferScriptWorkflowSpec({ code: body })
  const metaBlock = serializeMetaBlock({
    name: input.name,
    description: input.description ?? '',
    matches: spec.matches.length > 0 ? spec.matches : undefined,
    targetMode: spec.targetMode,
    params: []
  })

  return {
    code: `${metaBlock}\n\nexport default async function run({ page, bp, inputs, step, output, console }) {\n${body}\n}\n`,
    steps: stepLines.length,
    skipped
  }
}
