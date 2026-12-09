import { execFile } from 'child_process'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { createRequire } from 'module'
import { basename, dirname, isAbsolute, join, resolve, sep } from 'path'
import vm from 'vm'
import { Page } from '@sdk-node/page'
import { ToolError, type ToolPayload } from '@sdk-node/errors'
import type { CallResult, EventWaitOptions, EventWaitResult, Transport } from '@sdk-node/transport'
import type { ActiveWorkflowRun, InstalledPlugin, WorkflowLogEntry } from '@shared/types'
import { createId } from '../ids'
import { bridge, enterRun, leaveRun, type TabRuntime } from '../runtime'
import { screenshot } from '../page'
import { beginAgentAction, shareControl } from '../windows'
import { mt } from '../i18n'
import { collectArtifacts } from './ArtifactService'
import { waitEvents } from './events'
import { isWatching, netExport } from './NetService'
import { findPlugin } from './plugin-store'
import { storage } from './store'

export class PluginAbortError extends Error {
  constructor() {
    super('PLUGIN_ABORTED')
    this.name = 'PluginAbortError'
  }
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new PluginAbortError()
}

export function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new PluginAbortError())
  return new Promise<T>((resolvePromise, rejectPromise) => {
    const onAbort = (): void => {
      rejectPromise(new PluginAbortError())
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (val) => {
        signal.removeEventListener('abort', onAbort)
        resolvePromise(val)
      },
      (err) => {
        signal.removeEventListener('abort', onAbort)
        rejectPromise(err)
      }
    )
  })
}

function sleepAbortable(ms: number, signal?: AbortSignal): Promise<void> {
  return raceAbort(new Promise<void>((resolvePromise) => setTimeout(resolvePromise, Math.max(0, ms))), signal)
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

export function listActivePluginRuns(envId?: string): ActiveWorkflowRun[] {
  const out: ActiveWorkflowRun[] = []
  for (const entry of activeRunsMap.values()) {
    if (!envId || entry.info.envId === envId) out.push({ ...entry.info })
  }
  return out
}

export function cancelPluginRun(filter?: {
  runId?: string
  workflowId?: string
  pluginId?: string
  tabId?: string
  envId?: string
}): { cancelled: number; runIds: string[] } {
  const targetPluginId = filter?.pluginId ?? filter?.workflowId
  const runIds: string[] = []
  for (const [id, entry] of activeRunsMap.entries()) {
    const info = entry.info
    if (filter?.runId && info.runId !== filter.runId) continue
    if (targetPluginId && info.workflowId !== targetPluginId) continue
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

export class PluginPage extends Page {
  private readonly wfTracker: RuntimeTracker

  constructor(transport: InProcessTransport, tab: TabRuntime, tracker: RuntimeTracker) {
    super(transport as unknown as Transport, tab.id, tab.envId)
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

function resolvePluginInputs(
  pluginDoc: InstalledPlugin,
  rawInputs: Record<string, unknown>
): Record<string, unknown> {
  const resolved: Record<string, unknown> = { ...rawInputs }
  for (const param of pluginDoc.manifest.params) {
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

function extractErrorLocation(error: unknown, entryFile: string): string {
  if (!(error instanceof Error) || !error.stack) return ''
  const base = basename(entryFile).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const match = error.stack.match(new RegExp(`${base}:(\\d+)(?::(\\d+))?`))
  if (!match) return ''
  return `L${match[1]}`
}

function loadPluginRunFunction(
  entryPath: string,
  consoleProxy: Record<string, (...args: unknown[]) => void>
): (ctx: Record<string, unknown>) => unknown {
  const rawCode = readFileSync(entryPath, 'utf8').replace(/^#![^\r\n]*/, '')
  const wrapped = `(function (exports, require, module, __filename, __dirname, console) { ${rawCode}\n});`
  let script: vm.Script
  try {
    script = new vm.Script(wrapped, { filename: entryPath })
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    throw new Error(mt('main.wf.syntaxError', { error: msg }))
  }

  const factory = script.runInThisContext({ timeout: 5_000 }) as (
    exports: Record<string, unknown>,
    req: NodeRequire,
    mod: { exports: unknown },
    filename: string,
    dir: string,
    con: Record<string, (...args: unknown[]) => void>
  ) => void

  const exportsBag: Record<string, unknown> = {}
  const moduleBag: { exports: unknown } = { exports: exportsBag }
  const localRequire = createRequire(entryPath)
  factory(exportsBag, localRequire, moduleBag, entryPath, dirname(entryPath), consoleProxy)

  const modExp = moduleBag.exports
  if (typeof modExp === 'function') {
    return modExp as (ctx: Record<string, unknown>) => unknown
  }
  const objExp = modExp && typeof modExp === 'object' ? (modExp as Record<string, unknown>) : exportsBag
  const candidate = objExp.default ?? objExp.run ?? exportsBag.default ?? exportsBag.run
  if (typeof candidate !== 'function') {
    throw new Error(mt('main.wf.runFnRequired'))
  }
  return candidate as (ctx: Record<string, unknown>) => unknown
}

export async function executePlugin(
  tab: TabRuntime,
  pluginDoc: InstalledPlugin,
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
  let currentStepTitle = ''

  const activeInfo: ActiveWorkflowRun = {
    runId,
    workflowId: pluginDoc.id,
    workflowName: pluginDoc.manifest.name,
    envId: tab.envId,
    tabId: options.pure ? undefined : tab.id,
    stepIndex: 0,
    totalSteps: 1,
    nodeId: 'init',
    nodeTitle: pluginDoc.manifest.name,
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
      activeInfo.stepIndex = stepCounter
      activeInfo.totalSteps = Math.max(activeInfo.totalSteps, stepCounter)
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

  try {
    if (isTopLevel && !options.pure && tab.control !== 'shared') {
      beginAgentAction(tab)
    }

    const inputs = resolvePluginInputs(pluginDoc, rawInputs)
    const transport = new InProcessTransport(tracker)
    const page = new PluginPage(transport, tab, tracker)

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

    const pluginRoot = resolve(pluginDoc.dir)

    const bp = Object.freeze({
      pluginDir: pluginRoot,
      asset: (relPath: string): string => {
        const clean = String(relPath || '').replace(/\\/g, '/').replace(/^\/+/, '').trim()
        if (!clean || clean.includes('..')) {
          throw new Error(`Invalid asset path: ${relPath}`)
        }
        const inAssets = resolve(pluginRoot, 'assets', ...clean.split('/'))
        if (inAssets.startsWith(`${pluginRoot}${sep}`) && existsSync(inAssets)) {
          return inAssets
        }
        const inRoot = resolve(pluginRoot, ...clean.split('/'))
        if (!inRoot.startsWith(`${pluginRoot}${sep}`)) {
          throw new Error(`Asset path escapes plugin root: ${relPath}`)
        }
        return inRoot
      },
      exec: (
        command: string,
        args: string[] = [],
        execOpts: { cwd?: string; timeoutMs?: number; env?: Record<string, string> } = {}
      ): Promise<{ stdout: string; stderr: string; exitCode: number }> => {
        throwIfAborted(controller.signal)
        return raceAbort(
          new Promise((resolveExec, rejectExec) => {
            execFile(
              command,
              args,
              {
                cwd: execOpts.cwd ?? pluginRoot,
                timeout: execOpts.timeoutMs ?? 60_000,
                maxBuffer: 16 * 1024 * 1024,
                signal: controller.signal,
                env: execOpts.env ? { ...process.env, ...execOpts.env } : process.env
              },
              (err, stdout, stderr) => {
                if (err) {
                  rejectExec(err)
                  return
                }
                resolveExec({ stdout: String(stdout ?? ''), stderr: String(stderr ?? ''), exitCode: 0 })
              }
            )
          }),
          controller.signal
        )
      },
      call: async (toolName: string, args: Record<string, unknown> = {}): Promise<Record<string, unknown>> => {
        const withDefaults: Record<string, unknown> = { ...args }
        if (
          !options.pure &&
          tab.id &&
          withDefaults.tabId === undefined &&
          (toolName.startsWith('page_') || toolName.startsWith('net_'))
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
        const subDoc = findPlugin(String(targetKey || '').trim())
        if (!subDoc) throw new Error(mt('main.wf.noWorkflow', { id: String(targetKey) }))
        const subRes = await executePlugin(tab, subDoc, subInputs, {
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
            pushLog(entry.level, `[${subDoc.manifest.name}] ${entry.text}`, { title: entry.nodeTitle })
          }
        }
        if (subRes.ok === false) {
          throw new Error(String(subRes.error || 'Sub-plugin execution failed'))
        }
        return (subRes.outputs as Record<string, unknown>) ?? {}
      },
      sleep: (ms: number): Promise<void> => sleepAbortable(ms, controller.signal)
    })

    const runFn = loadPluginRunFunction(pluginDoc.entryPath, consoleProxy)

    const rawReturn = await raceAbort(
      Promise.resolve(
        runFn({
          page,
          bp,
          inputs,
          manifest: Object.freeze({ ...pluginDoc.manifest }),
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
        workflowId: pluginDoc.id,
        at: startedAt,
        ok: true,
        durationMs,
        targetUrl: targetUrl || undefined,
        title: options.pure ? pluginDoc.manifest.name : tab.title,
        outputs,
        files: exportedFiles,
        artifacts,
        logs
      })
    }

    return {
      ok: true,
      runId,
      plugin: pluginDoc.id,
      workflow: pluginDoc.id,
      title: options.pure ? pluginDoc.manifest.name : tab.title,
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
    const loc = extractErrorLocation(error, pluginDoc.entryPath)
    const failedLabel = [currentStepTitle, loc].filter(Boolean).join(' · ') || loc || undefined

    if (error instanceof PluginAbortError || controller.signal.aborted) {
      if (isTopLevel && !options.pure && tab.control === 'agent') {
        shareControl(tab, false)
      }
      const cancelMsg = mt('main.wf.cancelled')
      pushLog('warn', cancelMsg, { title: failedLabel })
      if (isTopLevel) {
        storage.addRun({
          id: runId,
          workflowId: pluginDoc.id,
          at: startedAt,
          ok: false,
          cancelled: true,
          durationMs,
          targetUrl: targetUrl || undefined,
          node: failedLabel,
          title: options.pure ? pluginDoc.manifest.name : tab.title,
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
        plugin: pluginDoc.id,
        workflow: pluginDoc.id,
        node: failedLabel ?? '',
        error: cancelMsg,
        title: options.pure ? pluginDoc.manifest.name : tab.title,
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
    const message = loc ? `${rawMessage} (${pluginDoc.slug}:${loc.slice(1)})` : rawMessage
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
        workflowId: pluginDoc.id,
        at: startedAt,
        ok: false,
        durationMs,
        targetUrl: targetUrl || undefined,
        node: failedLabel,
        title: options.pure ? pluginDoc.manifest.name : tab.title,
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
      plugin: pluginDoc.id,
      workflow: pluginDoc.id,
      node: failedLabel ?? '',
      error: shotError ? mt('main.wf.shotFailed', { message, error: shotError }) : message,
      screenshot: shot,
      har,
      title: options.pure ? pluginDoc.manifest.name : tab.title,
      targetUrl,
      durationMs,
      files: exportedFiles,
      artifacts,
      logs,
      takenOver: !options.pure && tab.control === 'shared'
    }
  } finally {
    if (isTopLevel) {
      activeRunsMap.delete(runId)
      leaveRun()
      bridge.broadcast(tab.envId)
    }
  }
}
