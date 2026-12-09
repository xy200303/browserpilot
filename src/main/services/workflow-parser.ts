import { createHash } from 'crypto'
import vm from 'vm'
import type { WorkflowParam, WorkflowParamType, WorkflowScript, WorkflowTargetMode } from '@shared/types'
import { normalizeMatchPattern } from '@shared/workflow-match'
import { extractScriptOutline } from '@shared/workflow-outline'
import { mt } from '../i18n'

export function stableWorkflowId(slug: string): string {
  if (slug.startsWith('wf-') && slug.length >= 11) return slug
  return `wf-${createHash('sha1').update(slug).digest('hex').slice(0, 12)}`
}

/**
 * Lexically rewrite top-level ES module `export` keywords into CommonJS assignments on `__bpExports`
 * while preserving 100% 1:1 line numbers so V8 syntax/runtime stack traces match user lines exactly.
 */
export function transformWorkflowEsmToCjs(code: string): string {
  const len = code.length
  let out = ''
  let i = 0
  let braceDepth = 0

  const isIdentChar = (ch: string | undefined): boolean => Boolean(ch && /[A-Za-z0-9_$]/.test(ch))

  while (i < len) {
    const ch = code[i]
    const next = code[i + 1]

    // Single-line comment
    if (ch === '/' && next === '/') {
      const start = i
      i += 2
      while (i < len && code[i] !== '\n') i += 1
      out += code.slice(start, i)
      continue
    }

    // Multi-line comment
    if (ch === '/' && next === '*') {
      const start = i
      i += 2
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1
      i = Math.min(len, i + 2)
      out += code.slice(start, i)
      continue
    }

    // String or template literal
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

    if (ch === '{') {
      braceDepth += 1
      out += ch
      i += 1
      continue
    }
    if (ch === '}') {
      braceDepth = Math.max(0, braceDepth - 1)
      out += ch
      i += 1
      continue
    }

    // Top-level `export` keyword
    if (
      braceDepth === 0 &&
      ch === 'e' &&
      code.slice(i, i + 6) === 'export' &&
      !isIdentChar(code[i - 1]) &&
      !isIdentChar(code[i + 6])
    ) {
      const afterExport = code.slice(i + 6)
      const defaultMatch = afterExport.match(/^(\s+)default(\s+)/)
      if (defaultMatch) {
        const consumed = 6 + defaultMatch[0].length
        out += '__bpExports.default = '
        i += consumed
        continue
      }
      const declMatch = afterExport.match(/^(\s+)(const|let|var|async\s+function|function)\b/)
      if (declMatch) {
        out += '      '
        i += 6
        continue
      }
    }

    out += ch
    i += 1
  }

  return `${out}\n;if (typeof meta !== 'undefined' && __bpExports.meta === undefined) __bpExports.meta = meta;\nif (typeof run === 'function' && typeof __bpExports.default !== 'function' && typeof __bpExports.run !== 'function') __bpExports.run = run;\n`
}

function normalizeParamType(rawType: unknown, name: string, label: string): WorkflowParamType {
  if (rawType === 'number') return 'number'
  if (rawType === 'time' || rawType === 'datetime') return 'time'
  if (rawType === 'time-range') return 'time-range'
  if (rawType === 'select' || rawType === 'radio') return 'select'
  if (rawType === 'checkbox' || rawType === 'multi-select') return 'checkbox'
  if (
    (rawType === 'text' || rawType === 'text-input' || rawType === 'string' || rawType == null || rawType === '') &&
    /时间|日期|time|date/i.test(`${name}${label}`) // i18n-ignore 参数名启发式推导
  ) {
    return 'time'
  }
  return 'text'
}

export function normalizeWorkflowParams(rawList: unknown): WorkflowParam[] {
  if (!Array.isArray(rawList)) return []
  const out: WorkflowParam[] = []
  for (const item of rawList) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const name = String(rec.name ?? rec.variable ?? '').trim()
    if (!name) continue
    const label = typeof rec.label === 'string' ? rec.label.trim() : undefined
    const desc = typeof rec.description === 'string' ? rec.description.trim() : label
    const options = Array.isArray(rec.options)
      ? rec.options
          .filter((opt): opt is string => typeof opt === 'string' && opt.trim() !== '')
          .map((opt) => opt.trim())
      : []
    const defRaw = rec.default ?? rec.defaultValue
    const defaultValue =
      typeof defRaw === 'string' || typeof defRaw === 'number' || typeof defRaw === 'boolean'
        ? String(defRaw)
        : undefined
    out.push({
      name,
      ...(label ? { label } : {}),
      ...(desc ? { description: desc } : {}),
      type: normalizeParamType(rec.type, name, label || desc || ''),
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      required: rec.required !== false,
      options
    })
  }
  return out
}

export type CompiledWorkflowModule = {
  script: vm.Script
  meta: WorkflowScript['meta'] & { id?: string }
}

export function compileWorkflowSource(code: string, filename = 'workflow.js'): CompiledWorkflowModule {
  const cleaned = code.replace(/^\uFEFF/, '')
  if (!cleaned.trim()) throw new Error(mt('main.wf.emptyFile'))
  const transformed = transformWorkflowEsmToCjs(cleaned)

  let script: vm.Script
  try {
    script = new vm.Script(transformed, { filename })
  } catch (err) {
    const detail = err instanceof Error ? err.message : String(err)
    throw new Error(mt('main.wf.syntaxError', { error: detail }))
  }

  const exportsBag: Record<string, unknown> = {}
  const moduleBag = { exports: exportsBag }
  const noop = (): void => undefined
  const probeSandbox = Object.assign(Object.create(null), {
    __bpExports: exportsBag,
    exports: exportsBag,
    module: moduleBag,
    URL,
    URLSearchParams,
    Date,
    Math,
    JSON,
    RegExp,
    Number,
    String,
    Boolean,
    Array,
    Object,
    Map,
    Set,
    Error,
    Promise,
    encodeURIComponent,
    decodeURIComponent,
    parseInt,
    parseFloat,
    isNaN,
    isFinite,
    console: Object.freeze({ log: noop, info: noop, warn: noop, error: noop })
  })

  const context = vm.createContext(probeSandbox, {
    codeGeneration: { strings: false, wasm: false }
  })
  script.runInContext(context, { timeout: 500 })

  const finalExports =
    moduleBag.exports && typeof moduleBag.exports === 'object'
      ? (moduleBag.exports as Record<string, unknown>)
      : exportsBag

  const runCandidate =
    typeof exportsBag.default === 'function'
      ? exportsBag.default
      : typeof exportsBag.run === 'function'
        ? exportsBag.run
        : typeof finalExports.default === 'function'
          ? finalExports.default
          : typeof finalExports.run === 'function'
            ? finalExports.run
            : typeof moduleBag.exports === 'function'
              ? moduleBag.exports
              : undefined

  if (typeof runCandidate !== 'function') {
    throw new Error(mt('main.wf.runFnRequired'))
  }

  const rawMeta =
    (exportsBag.meta && typeof exportsBag.meta === 'object' ? exportsBag.meta : undefined) ??
    (finalExports.meta && typeof finalExports.meta === 'object' ? finalExports.meta : undefined) ??
    {}
  const metaRec = rawMeta as Record<string, unknown>
  const rawMode = metaRec.targetMode
  const targetMode: WorkflowTargetMode | undefined =
    rawMode === 'auto' || rawMode === 'new-tab' || rawMode === 'active-page' || rawMode === 'pure'
      ? rawMode
      : undefined
  const matches = Array.isArray(metaRec.matches)
    ? metaRec.matches
        .filter((item): item is string => typeof item === 'string')
        .map(normalizeMatchPattern)
        .filter(Boolean)
    : undefined

  return {
    script,
    meta: {
      ...(typeof metaRec.id === 'string' && metaRec.id.trim() ? { id: metaRec.id.trim() } : {}),
      name: typeof metaRec.name === 'string' ? metaRec.name.trim() : '',
      description: typeof metaRec.description === 'string' ? metaRec.description.trim() : '',
      icon: typeof metaRec.icon === 'string' ? metaRec.icon.trim() : '',
      ...(matches && matches.length > 0 ? { matches } : {}),
      ...(targetMode && targetMode !== 'auto' ? { targetMode } : {}),
      params: normalizeWorkflowParams(metaRec.params)
    }
  }
}

export function parseWorkflowScript(
  code: string,
  options: { slug: string; fallbackName?: string; existingId?: string }
): WorkflowScript {
  const compiled = compileWorkflowSource(code, `${options.slug}.js`)
  const name = compiled.meta.name || options.fallbackName?.trim() || options.slug
  if (!name) throw new Error(mt('main.wf.nameRequired'))
  const id = compiled.meta.id || options.existingId || stableWorkflowId(options.slug)
  const steps = extractScriptOutline(code)
  return {
    id,
    slug: options.slug,
    code: code.replace(/^\uFEFF/, ''),
    meta: {
      name,
      description: compiled.meta.description,
      icon: compiled.meta.icon,
      ...(compiled.meta.matches ? { matches: compiled.meta.matches } : {}),
      ...(compiled.meta.targetMode ? { targetMode: compiled.meta.targetMode } : {}),
      params: compiled.meta.params
    },
    steps
  }
}

export function serializeMetaBlock(meta: {
  id?: string
  name: string
  description?: string
  icon?: string
  matches?: string[]
  targetMode?: WorkflowTargetMode
  params?: WorkflowParam[]
}): string {
  const lines: string[] = ['export const meta = {']
  if (meta.id) lines.push(`  id: ${JSON.stringify(meta.id)},`)
  lines.push(`  name: ${JSON.stringify(meta.name)},`)
  lines.push(`  description: ${JSON.stringify(meta.description ?? '')},`)
  if (meta.icon) lines.push(`  icon: ${JSON.stringify(meta.icon)},`)
  if (meta.matches && meta.matches.length > 0) {
    lines.push(`  matches: ${JSON.stringify(meta.matches)},`)
  }
  if (meta.targetMode && meta.targetMode !== 'auto') {
    lines.push(`  targetMode: ${JSON.stringify(meta.targetMode)},`)
  }
  const params = meta.params ?? []
  if (params.length === 0) {
    lines.push('  params: []')
  } else {
    lines.push('  params: [')
    params.forEach((p, idx) => {
      const obj: Record<string, unknown> = {
        name: p.name,
        ...(p.label || p.description ? { label: p.label || p.description } : {}),
        type: p.type,
        ...(p.defaultValue !== undefined ? { default: p.defaultValue } : {}),
        ...(p.options.length > 0 ? { options: p.options } : {}),
        ...(p.required === false ? { required: false } : {})
      }
      const comma = idx < params.length - 1 ? ',' : ''
      lines.push(`    ${JSON.stringify(obj)}${comma}`)
    })
    lines.push('  ]')
  }
  lines.push('}')
  return lines.join('\n')
}

function findMetaBlockSpan(code: string): { start: number; end: number } | null {
  const match = code.match(/(?:^|\n)[ \t]*(?:export\s+)?(?:const|let|var)\s+meta\s*=\s*\{/)
  if (!match || match.index === undefined) return null
  const prefixOffset = code[match.index] === '\n' ? match.index + 1 : match.index
  const openBrace = code.indexOf('{', prefixOffset)
  if (openBrace < 0) return null

  let depth = 0
  let i = openBrace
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
      while (i < len && !(code[i] === '*' && code[i + 1] === '/')) i += 1
      i += 2
      continue
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const q = ch
      i += 1
      while (i < len) {
        const c = code[i]
        i += 1
        if (c === '\\') {
          i += 1
          continue
        }
        if (c === q) break
      }
      continue
    }
    if (ch === '{') depth += 1
    else if (ch === '}') {
      depth -= 1
      if (depth === 0) {
        let end = i + 1
        if (code[end] === ';') end += 1
        return { start: prefixOffset, end }
      }
    }
    i += 1
  }
  return null
}

export function patchWorkflowMetaInCode(
  code: string,
  patch: {
    id?: string
    name?: string
    description?: string
    icon?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params?: WorkflowParam[]
  },
  fallbackSlug = 'workflow'
): string {
  const parsed = parseWorkflowScript(code, { slug: fallbackSlug, existingId: patch.id })
  const nextMatches =
    patch.matches !== undefined
      ? patch.matches.map(normalizeMatchPattern).filter(Boolean)
      : parsed.meta.matches
  const nextMode =
    patch.targetMode !== undefined
      ? patch.targetMode === 'auto'
        ? undefined
        : patch.targetMode
      : parsed.meta.targetMode

  const block = serializeMetaBlock({
    id: patch.id ?? parsed.id,
    name: patch.name?.trim() || parsed.meta.name,
    description: patch.description !== undefined ? patch.description.trim() : parsed.meta.description,
    icon: patch.icon !== undefined ? patch.icon.trim() : parsed.meta.icon,
    matches: nextMatches && nextMatches.length > 0 ? nextMatches : undefined,
    targetMode: nextMode,
    params: patch.params ?? parsed.meta.params
  })

  const span = findMetaBlockSpan(code)
  if (span) {
    return `${code.slice(0, span.start)}${block}${code.slice(span.end)}`
  }
  return `${block}\n\n${code.trimStart()}`
}

export function defaultWorkflowTemplate(input?: {
  id?: string
  name?: string
  description?: string
  matches?: string[]
  targetMode?: WorkflowTargetMode
  params?: WorkflowParam[]
  body?: string
}): string {
  const metaBlock = serializeMetaBlock({
    id: input?.id,
    name: input?.name?.trim() || 'New Workflow',
    description: input?.description?.trim() ?? '',
    matches: input?.matches ?? ['<all_urls>'],
    targetMode: input?.targetMode ?? 'active-page',
    params: input?.params ?? []
  })
  const body =
    input?.body?.trim() ||
    [
      '  const title = await step("Read current page", async () => {',
      '    return await page.title()',
      '  })',
      '  console.log("Page title:", title)',
      '  return { title, url: await page.url() }'
    ].join('\n')

  return `${metaBlock}\n\nexport default async function run({ page, bp, inputs, step, output, console }) {\n${body}\n}\n`
}
