import type { WorkflowStepItem } from './types'

/**
 * Strip JS comments while keeping exact newline positions so line numbers stay 1:1.
 */
export function stripCommentsPreserveLines(code: string): string {
  let out = ''
  let i = 0
  const len = code.length
  while (i < len) {
    const ch = code[i]
    const next = code[i + 1]
    if (ch === '/' && next === '/') {
      i += 2
      while (i < len && code[i] !== '\n') i += 1
      continue
    }
    if (ch === '/' && next === '*') {
      i += 2
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) {
        if (code[i] === '\n') out += '\n'
        i += 1
      }
      i += 2
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch
      out += ch
      i += 1
      while (i < len) {
        const cur = code[i]
        out += cur
        i += 1
        if (cur === '\\' && i < len) {
          out += code[i]
          i += 1
          continue
        }
        if (cur === quote) break
      }
      continue
    }
    out += ch
    i += 1
  }
  return out
}

const PAGE_ACTION_KIND: Record<string, string> = {
  goto: 'goto',
  click: 'click',
  dblclick: 'click',
  fill: 'fill',
  type: 'fill',
  press: 'press',
  hover: 'hover',
  select: 'select',
  selectOption: 'select',
  scroll: 'scroll',
  scrollTo: 'scroll',
  waitFor: 'wait',
  waitForLoad: 'wait',
  waitForText: 'wait',
  expectText: 'wait',
  waitForFunction: 'wait',
  waitForResponse: 'wait',
  evaluate: 'script',
  fetch: 'fetch',
  extractDoc: 'extractDoc',
  netLog: 'net',
  expectDownload: 'download',
  saveMedia: 'download',
  upload: 'upload',
  handoff: 'handoff',
  screenshot: 'screenshot',
  cdp: 'cdp',
  cdpBatch: 'cdp',
  drag: 'drag',
  draw: 'draw',
  solveCaptcha: 'captcha'
}

function cleanArgPreview(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ''
  const strMatch = trimmed.match(/^(['"`])([\s\S]*?)\1/)
  if (strMatch) {
    const val = strMatch[2].replace(/\s+/g, ' ').trim()
    return val.length > 38 ? `${val.slice(0, 38)}…` : val
  }
  const firstArg = trimmed.split(',')[0]?.trim() ?? ''
  return firstArg.length > 36 ? `${firstArg.slice(0, 36)}…` : firstArg
}

/**
 * Statically extract an ordered visual step outline with 1-based line numbers from a Workflow 2.0 JS module.
 * Recognizes both explicit `step('...', ...)` blocks and direct `page.*` / `bp.call(...)` / `bp.run(...)` / `output.*` calls.
 */
export function extractScriptOutline(code: string): WorkflowStepItem[] {
  const stripped = stripCommentsPreserveLines(code)
  const lines = stripped.split(/\r?\n/)
  const rawItems: Array<{ title: string; kind: string; line: number }> = []

  for (let idx = 0; idx < lines.length; idx += 1) {
    const lineText = lines[idx]
    const lineNo = idx + 1

    // 1. Explicit step('title', ...) or ctx.step('title', ...)
    const stepMatch = lineText.match(/\b(?:ctx\.)?step\s*\(\s*(['"`])([^'"`]+)\1/)
    if (stepMatch) {
      rawItems.push({
        title: stepMatch[2].trim(),
        kind: 'step',
        line: lineNo
      })
      continue
    }

    // 2. Sub-workflow call: bp.run('slug', ...)
    const runMatch = lineText.match(/\b(?:ctx\.)?bp\.run\s*\(\s*(['"`])([^'"`]+)\1/)
    if (runMatch) {
      rawItems.push({
        title: `bp.run(${runMatch[2]})`,
        kind: 'subflow',
        line: lineNo
      })
      continue
    }

    // 3. Raw MCP tool call: bp.call('tool_name', ...) or page.call('tool_name', ...)
    const toolMatch = lineText.match(/\b(?:bp|page)\.call\s*\(\s*(['"`])([a-z0-9_]+)\1/i)
    if (toolMatch) {
      rawItems.push({
        title: toolMatch[2],
        kind: 'tool',
        line: lineNo
      })
      continue
    }

    // 4. Direct page.<method>(...) or locator chain .click() / .fill()
    const pageCall = lineText.match(/\bpage\.([a-zA-Z0-9_]+)\s*\(([^)]*)/)
    if (pageCall) {
      const method = pageCall[1]
      const rest = pageCall[2] ?? ''
      if (
        method === 'locator' ||
        method === 'getByRole' ||
        method === 'getByText' ||
        method === 'getByLabel' ||
        method === 'getByPlaceholder' ||
        method === 'getByTestId' ||
        method === 'xpath' ||
        method === 'frameLocator' ||
        method === 'frame'
      ) {
        const chainAction = lineText.match(/\)\s*\.\s*(click|dblclick|fill|type|hover|selectOption|scrollIntoView|waitFor)\s*\(([^)]*)/)
        if (chainAction) {
          const act = chainAction[1]
          const targetPreview = cleanArgPreview(rest)
          rawItems.push({
            title: targetPreview ? `${act} (${targetPreview})` : act,
            kind: PAGE_ACTION_KIND[act] || 'action',
            line: lineNo
          })
        }
        continue
      }
      if (method in PAGE_ACTION_KIND) {
        const argPreview = cleanArgPreview(rest)
        rawItems.push({
          title: argPreview ? `page.${method}(${argPreview})` : `page.${method}()`,
          kind: PAGE_ACTION_KIND[method],
          line: lineNo
        })
        continue
      }
    }

    // 5. Output artifact helpers: output.csv / output.json / output.text / output.file
    const outMatch = lineText.match(/\b(?:ctx\.)?output\.(csv|json|text|file)\s*\(([^)]*)/)
    if (outMatch) {
      const method = outMatch[1]
      const argPreview = cleanArgPreview(outMatch[2] ?? '')
      rawItems.push({
        title: argPreview ? `output.${method}(${argPreview})` : `output.${method}()`,
        kind: 'export',
        line: lineNo
      })
    }
  }

  return rawItems.map((item, i) => ({
    index: i + 1,
    title: item.title,
    kind: item.kind,
    line: item.line
  }))
}
