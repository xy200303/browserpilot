import { existsSync, mkdirSync, writeFileSync } from 'fs'
import { isAbsolute, join } from 'path'
import vm from 'vm'
import { Page } from '@sdk-node/page'
import { ToolError, type ToolPayload } from '@sdk-node/errors'
import type { CallResult, EventWaitOptions, EventWaitResult, Transport } from '@sdk-node/transport'
import type { ActiveWorkflowRun, WorkflowLogEntry, WorkflowScript } from '@shared/types'
import { createId } from '../ids'
import { bridge, enterRun, leaveRun, type TabRuntime } from '../runtime'
import { evalSource, screenshot } from '../page'
import { beginAgentAction, shareControl } from '../windows'
import { mt } from '../i18n'
import { collectArtifacts } from './ArtifactService'
import { waitEvents } from './events'
import { isWatching, netExport } from './NetService'
import { storage } from './store'
import { compileWorkflowSource } from './workflow-parser'
import { findWorkflow as findStoredWorkflow } from './workflow-store'

export class WorkflowAbortError extends Error {
  constructor() {
    super('WORKFLOW_ABORTED')
    this.name = 'WorkflowAbortError'
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new WorkflowAbortError()
}

export function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new WorkflowAbortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => {
      reject(new WorkflowAbortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort)
        resolve(val)
      },
      (err) => {
        signal.removeEventListener('abort', onAbort)
        reject(err)
      }
    )
  })
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return raceAbort(new Promise<void>((resolve) => setTimeout(resolve, Math.max(0, ms))), signal)
}

function formatLogArg(arg: unknown): string {
  if (typeof arg === 'string') return arg
  if (arg === undefined) return 'undefined'
  if (arg === null) return 'null'
  if (typeof arg === 'number' || typeof arg === 'boolean') return String(arg)
  try {
    return JSON.stringify(arg)
  } catch {
    return String(arg)
  }
}

const activeRunsMap = new Map<string, { info: ActiveWorkflowRun; controller: AbortController }>()

export function listActiveWorkflowRuns(envId?: string): ActiveWorkflowRun[] {
  const out: ActiveWorkflowRun[] = []
  for (const entry of activeRunsMap.values()) {
    if (!envId || entry.info.envId === envId) out.push({ ...entry.info })
  }
  return out
}

export function cancelWorkflowRun(filter?: {
  runId?: string
  workflowId?: string
  tabId?: string
  envId?: string
}): { cancelled: number; runIds: string[] } {
  const runIds: string[] = []
  for (const [id, entry] of activeRunsMap.entries()) {
    const info = entry.info
    if (filter?.runId && info.runId !== filter.runId) continue
    if (filter?.workflowId && info.workflowId !== filter.workflowId) continue
    if (filter?.tabId && info.tabId !== filter.tabId) continue
    if (filter?.envId && info.envId !== filter.envId) continue
    runIds.push(id)
    entry.controller.abort()
  }
  return { cancelled: runIds.length, runIds }
}

const SILENT_PROBES = new Set([
  'tab_list',
  'env_list',
  'page_query',
  'page_find',
  'page_console',
  'page_snapshot',
  'page_source',
  'net_start',
  'net_stop',
  'search_tools'
])

function summarizeAutoToolStep(name: string, args: Record<string, unknown>): string {
  if (name === 'page_navigate' && typeof args.url === 'string') return `goto ${args.url.slice(0, 48)}`
  if (name === 'page_click') {
    const target = args.text ?? args.name ?? args.selector ?? args.xpath ?? (args.x !== undefined ? `(${args.x},${args.y})` : '')
    return target ? `click ${String(target).slice(0, 36)}` : 'click'
  }
  if (name === 'page_type') {
    const target = args.label ?? args.placeholder ?? args.selector ?? args.xpath ?? ''
    return target ? `fill ${String(target).slice(0, 32)}` : 'fill'
  }
  if (name === 'page_key' && args.shortcut) return `press ${String(args.shortcut)}`
  if (name === 'page_fetch' && args.url) return `fetch ${String(args.method ?? 'GET')} ${String(args.url).slice(0, 40)}`
  return name
}

type RuntimeTracker = {
  signal: AbortSignal
  envId: string
  exportedFiles: string[]
  inExplicitStep: number
  onAutoStep: (title: string) => void
  log: (level: WorkflowLogEntry['level'], text: string, stepMeta?: { id?: string; title?: string }) => void
}

class InProcessTransport {
  private readonly tracker: RuntimeTracker

  constructor(tracker: RuntimeTracker) {
    this.tracker = tracker
  }

  async call(
    name: string,
    args: Record<string, unknown> = {},
    _options: { timeout?: number } = {}
  ): Promise<CallResult> {
    throwIfAborted(this.tracker.signal)
    const shouldAutoTrace = this.tracker.inExplicitStep === 0 && !SILENT_PROBES.has(name)
    const stepLabel = shouldAutoTrace ? summarizeAutoToolStep(name, args) : ''
    const started = Date.now()
    if (shouldAutoTrace) {
      this.tracker.onAutoStep(stepLabel)
    }

    const { callTool } = await import('./tool-catalog')
    const raw = (await raceAbort(callTool(name, args), this.tracker.signal)) as Record<string, unknown>
    throwIfAborted(this.tracker.signal)

    if (raw.ok === false) {
      throw new ToolError(name, raw as ToolPayload)
    }

    if (shouldAutoTrace) {
      this.tracker.log('step', `${stepLabel} (${Date.now() - started}ms)`, { title: stepLabel })
    }

    // Auto-collect file paths produced by native tools (save_media, download await, extract_doc savePath, fetch saveTo)
    if (
      name !== 'page_screenshot' &&
      name !== 'window_preview' &&
      typeof raw.path === 'string' &&
      isAbsolute(raw.path) &&
      existsSync(raw.path) &&
      !this.tracker.exportedFiles.includes(raw.path)
    ) {
      this.tracker.exportedFiles.push(raw.path)
    }

    let image: CallResult['image']
    if (raw.image && typeof raw.image === 'object') {
      const img = raw.image as { mimeType?: unknown; data?: unknown }
      if (typeof img.data === 'string' && typeof img.mimeType === 'string') {
        image = { mimeType: img.mimeType, data: Buffer.from(img.data, 'base64') }
      }
    }

    const data = { ...raw }
    delete data.image
    return { data: data as ToolPayload, ...(image ? { image } : {}) }
  }

  async events(options: EventWaitOptions = {}): Promise<EventWaitResult> {
    throwIfAborted(this.tracker.signal)
    const waitMs = Math.max(0, Math.min(25_000, Number(options.wait ?? 25) * 1000))
    const res = await raceAbort(
      waitEvents({
        since: options.since,
        types: options.types,
        env: options.env ?? this.tracker.envId,
        tabId: options.tabId,
        timeoutMs: waitMs,
        limit: options.limit,
        signal: options.signal ?? this.tracker.signal
      }),
      this.tracker.signal
    )
    return res as unknown as EventWaitResult
  }
}

export class WorkflowPage extends Page {
  private readonly wfTab: TabRuntime
  private readonly wfTracker: RuntimeTracker

  constructor(transport: InProcessTransport, tab: TabRuntime, tracker: RuntimeTracker) {
    super(transport as unknown as Transport, tab.id, tab.envId)
    this.wfTab = tab
    this.wfTracker = tracker
  }

  /** Trusted hardware-level drag (human-like trajectory via page_drag). */
  async drag(options: {
    selector?: string
    xpath?: string
    x?: number
    y?: number
    dx?: number
    dy?: number
    toSelector?: string
    toText?: string
    via?: 'cdp' | 'native' | 'pointer'
  }): Promise<Record<string, unknown>> {
    return this.call('page_drag', options as Record<string, unknown>)
  }

  /** Draw SVG paths, shapes, points, or turtle scripts onto a canvas (page_draw). */
  async draw(options: {
    selector?: string
    path?: string
    viewBox?: [number, number] | number[]
    points?: Array<{ x: number; y: number; pressure?: number }>
    shape?: string
    script?: string
    verify?: boolean
    via?: 'cdp' | 'native' | 'pointer'
  }): Promise<Record<string, unknown>> {
    return this.call('page_draw', options as Record<string, unknown>)
  }

  /** Save video, audio, image, or DASH stream from an element to disk (page_save_media). */
  async saveMedia(
    options: { selector?: string; xpath?: string; x?: number; y?: number; savePath?: string } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('page_save_media', options as Record<string, unknown>)
  }

  /** Detect Geetest slider gap distance and knob center (captcha_detect). */
  async detectCaptcha(
    options: { type?: string; engine?: 'auto' | 'ddddocr' | 'onnx' | 'cv'; mark?: boolean } = {}
  ): Promise<Record<string, unknown>> {
    return this.call('captcha_detect', options as Record<string, unknown>)
  }

  /**
   * Detect and solve Geetest slider / icon captcha.
   * When `strict: true` (e.g. standalone captcha workflow), throws if no captcha panel is open on the page.
   * When `strict` is omitted/false, smoothly skips with `{ detected: false, solved: true, skipped: true }`.
   */
  async solveCaptcha(
    options: {
      type?: string
      engine?: 'auto' | 'ddddocr' | 'onnx' | 'cv'
      retries?: number
      via?: 'cdp' | 'native' | 'pointer'
      strict?: boolean
    } = {}
  ): Promise<Record<string, unknown>> {
    const present = await this.probeCaptchaDom()
    if (!present) {
      if (options.strict) {
        throw new Error(mt('main.wf.noCaptchaOnPage'))
      }
      return { detected: false, solved: true, attempts: 0, skipped: true }
    }
    const { strict: _strict, ...rest } = options
    const solved = await this.call('captcha_solve', rest as Record<string, unknown>)
    return { detected: true, ...solved }
  }

  private async probeCaptchaDom(): Promise<boolean> {
    if (!this.wfTab.id) return false
    const probe = `(() => {
      const sel = '[class*=geetest_bg],[class*=geetest_slider],[class*=geetest_slice],[class*=geetest_holder],[class*=geetest_box],[class*=gt_slider]';
      if (document.querySelector(sel)) return true;
      for (const f of document.querySelectorAll('iframe')) {
        try { if (f.contentDocument && f.contentDocument.querySelector(sel)) return true; } catch {}
      }
      return false;
    })()`
    for (let i = 0; i < 4; i += 1) {
      throwIfAborted(this.wfTracker.signal)
      const hit = Boolean(await evalSource(this.wfTab, probe).catch(() => false))
      if (hit) return true
      if (i < 3) await sleepAbortable(300, this.wfTracker.signal)
    }
    return false
  }

  /**
   * Override evaluate so `console.log/info/warn/error` inside webpage evaluations
   * are also captured into the Workflow 4-Channel Print Console.
   */
  override async evaluate<T = unknown>(
    source: string | (() => T),
    options: { frame?: string } = {}
  ): Promise<T> {
    const expr = typeof source === 'function' ? `(${source.toString()})()` : source
    const wrapped = `(async () => {
      const __bpLogs = [];
      const __fmt = (v) => {
        if (typeof v === 'string') return v;
        try { return JSON.stringify(v); } catch { return String(v); }
      };
      const __push = (lv, args) => {
        if (__bpLogs.length < 100) __bpLogs.push([lv, args.map(__fmt).join(' ')]);
      };
      const console = {
        ...window.console,
        log: (...a) => { __push('info', a); window.console.log(...a); },
        info: (...a) => { __push('info', a); window.console.info(...a); },
        warn: (...a) => { __push('warn', a); window.console.warn(...a); },
        error: (...a) => { __push('error', a); window.console.error(...a); }
      };
      const __bpVal = await (async () => (${expr}))();
      return { __bpVal, __bpLogs };
    })()`
    const data = await this.call('page_script', { source: wrapped, ...options })
    const packet = data.value as { __bpVal?: T; __bpLogs?: Array<[string, string]> } | undefined
    if (packet && typeof packet === 'object' && Array.isArray(packet.__bpLogs)) {
      for (const [lv, line] of packet.__bpLogs) {
        const level: WorkflowLogEntry['level'] = lv === 'warn' ? 'warn' : lv === 'error' ? 'error' : 'info'
        this.wfTracker.log(level, String(line), { title: 'page.evaluate' })
      }
      return packet.__bpVal as T
    }
    return data.value as T
  }
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function safeExportPath(filename: string, defaultExt?: string): string {
  const clean = String(filename || 'export').replace(/[\\/:*?"<>|]/g, '_').trim() || 'export'
  const finalName = defaultExt && !clean.toLowerCase().endsWith(defaultExt) ? `${clean}${defaultExt}` : clean
  const dir = storage.dir('exports')
  mkdirSync(dir, { recursive: true })
  return join(dir, finalName)
}

function writeCsvExport(
  filenameOrSheet: string | { filename: string; headers: string[]; rows: unknown[][] },
  headers?: string[],
  rows?: unknown[][]
): string {
  let file: string
  let cols: string[]
  let matrix: unknown[][]

  if (filenameOrSheet && typeof filenameOrSheet === 'object') {
    if (typeof filenameOrSheet.filename !== 'string') throw new Error(mt('main.wf.exportNoFilename'))
    file = filenameOrSheet.filename
    cols = Array.isArray(filenameOrSheet.headers) ? filenameOrSheet.headers.map(String) : []
    matrix = Array.isArray(filenameOrSheet.rows) ? filenameOrSheet.rows : []
  } else {
    file = String(filenameOrSheet || 'export.csv')
    cols = Array.isArray(headers) ? headers.map(String) : []
    matrix = Array.isArray(rows) ? rows : []
  }

  if (matrix.some((r) => !Array.isArray(r))) throw new Error(mt('main.wf.exportRows'))
  const dest = safeExportPath(file, '.csv')
  const allRows = cols.length > 0 ? [cols, ...matrix] : matrix
  const lines = allRows.map((row) => row.map(csvCell).join(','))
  writeFileSync(dest, `\uFEFF${lines.join('\r\n')}`, 'utf8')
  return dest
}

function resolveWorkflowInputs(
  scriptDoc: WorkflowScript,
  rawInputs: Record<string, unknown>
): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...rawInputs }
  for (const param of scriptDoc.meta.params) {
    const provided = rawInputs[param.name]
    const rawVal =
      provided !== undefined && provided !== null && String(provided) !== ''
        ? provided
        : param.defaultValue !== undefined
          ? param.defaultValue
          : ''
    if ((rawVal === '' || rawVal === null || rawVal === undefined) && param.required !== false) {
      throw new Error(mt('main.wf.missingParam', { name: param.name }))
    }
    resolved[param.name] = param.type === 'number' && rawVal !== '' ? Number(rawVal) : rawVal
  }
  return resolved
}

function extractErrorLocation(error: unknown, slug: string): string {
  if (!(error instanceof Error) || !error.stack) return ''
  const escaped = slug.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = error.stack.match(new RegExp(`${escaped}\\.js:(\\d+)(?::(\\d+))?`))
  if (!match) return ''
  return `L${match[1]}`
}

export async function executeWorkflowScript(
  tab: TabRuntime,
  scriptDoc: WorkflowScript,
  rawInputs: Record<string, unknown>,
  options: { pure?: boolean; depth?: number; parentController?: AbortController } = {}
): Promise<Record<string, unknown>> {
  const depth = options.depth ?? 0
  if (depth > 6) throw new Error(mt('main.wf.maxSubflowDepth'))

  const isTopLevel = depth === 0
  if (isTopLevel) enterRun()

  const runId = createId('run')
  const startedAt = Date.now()
  const controller = options.parentController ?? new AbortController()
  const exportedFiles: string[] = []
  const logs: WorkflowLogEntry[] = []
  const totalSteps = Math.max(1, scriptDoc.steps.length)
  let currentStepTitle = ''

  const activeInfo: ActiveWorkflowRun = {
    runId,
    workflowId: scriptDoc.id,
    workflowName: scriptDoc.meta.name,
    envId: tab.envId,
    tabId: options.pure ? undefined : tab.id,
    stepIndex: 0,
    totalSteps,
    nodeId: 'init',
    nodeTitle: scriptDoc.meta.name,
    startedAt
  }

  if (isTopLevel) {
    activeRunsMap.set(runId, { info: activeInfo, controller })
    bridge.broadcast(tab.envId)
  }

  const pushLog = (
    level: WorkflowLogEntry['level'],
    text: string,
    stepMeta?: { id?: string; title?: string }
  ): void => {
    if (logs.length >= 300) return
    const clean = text.length > 4000 ? `${text.slice(0, 4000)}...` : text
    logs.push({
      at: Date.now(),
      level,
      ...(stepMeta?.id ? { nodeId: stepMeta.id } : {}),
      ...(stepMeta?.title ? { nodeTitle: stepMeta.title } : {}),
      text: clean
    })
  }

  let stepCounter = 0
  const advanceProgress = (title: string): void => {
    stepCounter += 1
    currentStepTitle = title
    if (isTopLevel) {
      activeInfo.stepIndex = Math.min(stepCounter, Math.max(totalSteps, stepCounter))
      activeInfo.totalSteps = Math.max(totalSteps, stepCounter)
      activeInfo.nodeId = `step-${stepCounter}`
      activeInfo.nodeTitle = title
      bridge.broadcast(tab.envId)
    }
  }

  const tracker: RuntimeTracker = {
    signal: controller.signal,
    envId: tab.envId,
    exportedFiles,
    inExplicitStep: 0,
    onAutoStep: (title) => advanceProgress(title),
    log: pushLog
  }

  const timers = new Set<ReturnType<typeof setTimeout>>()

  try {
    if (isTopLevel && !options.pure && tab.control !== 'shared') {
      beginAgentAction(tab)
    }

    const inputs = resolveWorkflowInputs(scriptDoc, rawInputs)
    const transport = new InProcessTransport(tracker)
    const page = new WorkflowPage(transport, tab, tracker)

    const step = async <T>(title: string, fn: () => Promise<T> | T): Promise<T> => {
      throwIfAborted(controller.signal)
      const label = String(title || `Step ${stepCounter + 1}`).trim()
      advanceProgress(label)
      const stepId = `step-${stepCounter}`
      const t0 = Date.now()
      tracker.inExplicitStep += 1
      try {
        const val = await raceAbort(Promise.resolve().then(fn), controller.signal)
        pushLog('step', `${label} (${Date.now() - t0}ms)`, { id: stepId, title: label })
        return val
      } finally {
        tracker.inExplicitStep = Math.max(0, tracker.inExplicitStep - 1)
      }
    }

    const output = Object.freeze({
      csv: async (
        filenameOrSheet: string | { filename: string; headers: string[]; rows: unknown[][] },
        headers?: string[],
        rows?: unknown[][]
      ): Promise<string> => {
        const dest = writeCsvExport(filenameOrSheet, headers, rows)
        if (!exportedFiles.includes(dest)) exportedFiles.push(dest)
        return dest
      },
      json: async (filename: string, data: unknown): Promise<string> => {
        const dest = safeExportPath(filename, '.json')
        writeFileSync(dest, JSON.stringify(data, null, 2), 'utf8')
        if (!exportedFiles.includes(dest)) exportedFiles.push(dest)
        return dest
      },
      text: async (filename: string, content: string): Promise<string> => {
        const dest = safeExportPath(filename)
        writeFileSync(dest, String(content ?? ''), 'utf8')
        if (!exportedFiles.includes(dest)) exportedFiles.push(dest)
        return dest
      },
      file: (filePath: string): string => {
        const clean = String(filePath || '').trim()
        if (clean && existsSync(clean) && !exportedFiles.includes(clean)) {
          exportedFiles.push(clean)
        }
        return clean
      }
    })

    const consoleProxy = Object.freeze({
      log: (...args: unknown[]) => pushLog('info', args.map(formatLogArg).join(' '), { title: currentStepTitle || undefined }),
      info: (...args: unknown[]) => pushLog('info', args.map(formatLogArg).join(' '), { title: currentStepTitle || undefined }),
      warn: (...args: unknown[]) => pushLog('warn', args.map(formatLogArg).join(' '), { title: currentStepTitle || undefined }),
      error: (...args: unknown[]) => pushLog('error', args.map(formatLogArg).join(' '), { title: currentStepTitle || undefined })
    })

    const bp = Object.freeze({
      call: async (toolName: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
        const withDefaults: Record<string, unknown> = { ...args }
        if (
          !options.pure &&
          tab.id &&
          withDefaults.tabId === undefined &&
          (toolName.startsWith('page_') || toolName.startsWith('captcha_') || toolName.startsWith('net_'))
        ) {
          withDefaults.tabId = tab.id
        }
        const res = await transport.call(toolName, withDefaults)
        return res.data
      },
      run: async (
        targetKey: string,
        subInputs: Record<string, unknown> = {}
      ): Promise<Record<string, unknown>> => {
        const subDoc = findStoredWorkflow(String(targetKey || '').trim())
        if (!subDoc) throw new Error(mt('main.wf.noWorkflow', { id: String(targetKey) }))
        const subRes = await executeWorkflowScript(tab, subDoc, subInputs, {
          pure: options.pure,
          depth: depth + 1,
          parentController: controller
        })
        if (Array.isArray(subRes.files)) {
          for (const f of subRes.files as string[]) {
            if (!exportedFiles.includes(f)) exportedFiles.push(f)
          }
        }
        if (Array.isArray(subRes.logs)) {
          for (const entry of subRes.logs as WorkflowLogEntry[]) {
            pushLog(entry.level, `[${subDoc.meta.name}] ${entry.text}`, { title: entry.nodeTitle })
          }
        }
        if (subRes.ok === false) {
          throw new Error(String(subRes.error || 'Sub-workflow failed'))
        }
        return (subRes.outputs as Record<string, unknown>) ?? {}
      },
      sleep: (ms: number): Promise<void> => sleepAbortable(ms, controller.signal)
    })

    const compiled = compileWorkflowSource(scriptDoc.code, `${scriptDoc.slug}.js`)
    const exportsBag: Record<string, unknown> = {}
    const moduleBag = { exports: exportsBag }

    const safeSetTimeout = (fn: (...a: unknown[]) => void, ms?: number, ...rest: unknown[]) => {
      const handle = setTimeout(() => {
        timers.delete(handle)
        if (!controller.signal.aborted) fn(...rest)
      }, Math.max(0, Number(ms ?? 0)))
      timers.add(handle)
      return handle
    }
    const safeClearTimeout = (handle: ReturnType<typeof setTimeout>): void => {
      timers.delete(handle)
      clearTimeout(handle)
    }

    const sandbox = Object.assign(Object.create(null), {
      __bpExports: exportsBag,
      exports: exportsBag,
      module: moduleBag,
      console: consoleProxy,
      setTimeout: safeSetTimeout,
      clearTimeout: safeClearTimeout,
      URL,
      URLSearchParams,
      TextEncoder,
      TextDecoder,
      Buffer,
      AbortController,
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
      TypeError,
      RangeError,
      Promise,
      encodeURIComponent,
      decodeURIComponent,
      parseInt,
      parseFloat,
      isNaN,
      isFinite
    })

    const vmCtx = vm.createContext(sandbox, {
      codeGeneration: { strings: false, wasm: false }
    })
    compiled.script.runInContext(vmCtx, { timeout: 2_000 })

    const finalExports =
      moduleBag.exports && typeof moduleBag.exports === 'object'
        ? (moduleBag.exports as Record<string, unknown>)
        : exportsBag
    const runFn = (exportsBag.default ??
      exportsBag.run ??
      finalExports.default ??
      finalExports.run ??
      (typeof moduleBag.exports === 'function' ? moduleBag.exports : undefined)) as
      | ((ctx: Record<string, unknown>) => unknown)
      | undefined

    if (typeof runFn !== 'function') {
      throw new Error(mt('main.wf.runFnRequired'))
    }

    const rawReturn = await raceAbort(
      Promise.resolve(
        runFn({
          page,
          bp,
          inputs,
          step,
          output,
          console: consoleProxy,
          signal: controller.signal,
          env: tab.envId,
          tabId: options.pure ? '' : tab.id
        })
      ),
      controller.signal
    )

    const outputs: Record<string, unknown> =
      rawReturn && typeof rawReturn === 'object' && !Array.isArray(rawReturn)
        ? { ...(rawReturn as Record<string, unknown>) }
        : rawReturn !== undefined
          ? { result: rawReturn }
          : {}

    const takenOver = !options.pure && tab.control === 'shared'
    const durationMs = Math.max(0, Date.now() - startedAt)
    const targetUrl = options.pure ? '' : tab.url
    const artifacts = collectArtifacts(exportedFiles, outputs)

    if (isTopLevel) {
      storage.addRun({
        id: runId,
        workflowId: scriptDoc.id,
        at: startedAt,
        ok: true,
        durationMs,
        targetUrl: targetUrl || undefined,
        title: options.pure ? scriptDoc.meta.name : tab.title,
        outputs,
        files: exportedFiles,
        artifacts,
        logs
      })
    }

    return {
      ok: true,
      runId,
      workflow: scriptDoc.id,
      title: options.pure ? scriptDoc.meta.name : tab.title,
      targetUrl,
      durationMs,
      files: exportedFiles,
      artifacts,
      logs,
      outputs,
      takenOver
    }
  } catch (error) {
    const durationMs = Math.max(0, Date.now() - startedAt)
    const targetUrl = options.pure ? '' : tab.url
    const artifacts = collectArtifacts(exportedFiles, {})
    const loc = extractErrorLocation(error, scriptDoc.slug)
    const failedLabel = [currentStepTitle, loc].filter(Boolean).join(' · ') || loc || undefined

    if (error instanceof WorkflowAbortError || controller.signal.aborted) {
      if (isTopLevel && !options.pure && tab.control === 'agent') {
        shareControl(tab, false)
      }
      const cancelMsg = mt('main.wf.cancelled')
      pushLog('warn', cancelMsg, { title: failedLabel })
      if (isTopLevel) {
        storage.addRun({
          id: runId,
          workflowId: scriptDoc.id,
          at: startedAt,
          ok: false,
          cancelled: true,
          durationMs,
          targetUrl: targetUrl || undefined,
          node: failedLabel,
          title: options.pure ? scriptDoc.meta.name : tab.title,
          error: cancelMsg,
          files: exportedFiles,
          artifacts,
          logs
        })
      }
      return {
        ok: false,
        cancelled: true,
        runId,
        workflow: scriptDoc.id,
        node: failedLabel ?? '',
        error: cancelMsg,
        title: options.pure ? scriptDoc.meta.name : tab.title,
        targetUrl,
        durationMs,
        files: exportedFiles,
        artifacts,
        logs,
        takenOver: false
      }
    }

    const rawMessage =
      error instanceof ToolError
        ? String(error.payload.error || error.message)
        : error instanceof Error
          ? error.message
          : String(error)
    const message = loc ? `${rawMessage} (${scriptDoc.slug}.js:${loc.slice(1)})` : rawMessage
    pushLog('error', message, { title: failedLabel })

    let shot = ''
    let shotError = ''
    if (isTopLevel && !options.pure && tab.view && !tab.view.webContents.isDestroyed()) {
      try {
        shot = (await screenshot(tab, storage.dir('runs'))).path
      } catch (shotFailure) {
        shotError = shotFailure instanceof Error ? shotFailure.message : String(shotFailure)
      }
    }
    const har = isTopLevel && !options.pure && isWatching(tab.id) ? netExport(tab.id, storage.dir('runs')) : undefined

    if (isTopLevel) {
      storage.addRun({
        id: runId,
        workflowId: scriptDoc.id,
        at: startedAt,
        ok: false,
        durationMs,
        targetUrl: targetUrl || undefined,
        node: failedLabel,
        title: options.pure ? scriptDoc.meta.name : tab.title,
        error: message,
        screenshot: shot,
        files: exportedFiles,
        artifacts,
        logs
      })
    }

    return {
      ok: false,
      runId,
      workflow: scriptDoc.id,
      node: failedLabel ?? '',
      error: shotError ? mt('main.wf.shotFailed', { message, error: shotError }) : message,
      screenshot: shot,
      har,
      title: options.pure ? scriptDoc.meta.name : tab.title,
      targetUrl,
      durationMs,
      files: exportedFiles,
      artifacts,
      logs,
      takenOver: !options.pure && tab.control === 'shared'
    }
  } finally {
    for (const timer of timers) clearTimeout(timer)
    timers.clear()
    if (isTopLevel) {
      activeRunsMap.delete(runId)
      leaveRun()
      bridge.broadcast(tab.envId)
    }
  }
}
