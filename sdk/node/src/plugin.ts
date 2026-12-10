import type { Page } from './page.js'

export type PluginParamType = 'text' | 'number' | 'time' | 'time-range' | 'select' | 'checkbox'

export type PluginParam = {
  name: string
  label?: string
  description?: string
  type?: PluginParamType
  defaultValue?: string
  required?: boolean
  options?: string[]
}

export type PluginTargetMode = 'auto' | 'new-tab' | 'active-page' | 'pure'

export type PluginTaskManifest = {
  id: string
  name: string
  description?: string
  matches?: string[]
  targetMode?: PluginTargetMode
  params?: PluginParam[]
}

export type PluginManifest = {
  id?: string
  slug?: string
  name: string
  version: string
  description?: string
  author?: string
  category?: string
  site?: string
  icon?: string
  main?: string
  matches?: string[]
  targetMode?: PluginTargetMode
  params?: PluginParam[]
  defaultTask?: string
  tasks?: PluginTaskManifest[]
}

export interface PluginPage extends Page {
  drag(options: {
    selector?: string
    xpath?: string
    x?: number
    y?: number
    dx?: number
    dy?: number
    direction?: 'up' | 'down' | 'left' | 'right'
    toSelector?: string
    toText?: string
    untilSelector?: string
    untilXpath?: string
    track?: 'human' | 'linear'
    via?: 'cdp' | 'native' | 'pointer'
  }): Promise<Record<string, unknown>>
  draw(options: {
    selector?: string
    path?: string
    viewBox?: [number, number] | number[]
    points?: Array<{ x: number; y: number; pressure?: number }>
    shape?: string
    script?: string
    verify?: boolean
    via?: 'cdp' | 'native' | 'pointer'
  }): Promise<Record<string, unknown>>
  saveMedia(options?: {
    selector?: string
    xpath?: string
    x?: number
    y?: number
    savePath?: string
  }): Promise<Record<string, unknown>>
}

export type PluginExecOptions = {
  cwd?: string
  timeoutMs?: number
  env?: Record<string, string>
}

export type PluginBpApi = {
  readonly pluginDir: string
  asset(relPath: string): string
  exec(command: string, args?: string[], options?: PluginExecOptions): Promise<{ stdout: string; stderr: string; exitCode: number }>
  call(toolName: string, args?: Record<string, unknown>): Promise<Record<string, unknown>>
  run(pluginKey: string, inputs?: Record<string, unknown>, options?: { task?: string }): Promise<Record<string, unknown>>
  sleep(ms: number): Promise<void>
}

export type PluginStorageApi = {
  readonly dataDir: string
  readonly path: string
  get<T = unknown>(key: string, fallback?: T): T | undefined
  set(key: string, value: unknown): void
  delete(key: string): boolean
  clear(): void
  all(): Record<string, unknown>
}

export type PluginOutputApi = {
  csv(
    filenameOrSheet: string | { filename: string; headers: string[]; rows: unknown[][] },
    headers?: string[],
    rows?: unknown[][]
  ): Promise<string>
  json(filename: string, data: unknown): Promise<string>
  text(filename: string, content: string): Promise<string>
  file(filePath: string): string
}

export type PluginContext<TInputs extends Record<string, unknown> = Record<string, unknown>> = {
  page: PluginPage
  bp: PluginBpApi
  inputs: TInputs
  taskId: string
  taskName: string
  params: ReadonlyArray<PluginParam>
  manifest: Readonly<PluginManifest>
  dataDir: string
  storage: PluginStorageApi
  step: <T>(title: string, fn: () => Promise<T> | T) => Promise<T>
  output: PluginOutputApi
  console: Pick<Console, 'log' | 'info' | 'warn' | 'error'>
  signal: AbortSignal
  env: string
  tabId: string
}

export type PluginLifecycleContext = {
  bp: PluginBpApi
  manifest: Readonly<PluginManifest>
  previousVersion?: string
  dataDir: string
  storage: PluginStorageApi
  console: Pick<Console, 'log' | 'info' | 'warn' | 'error'>
  signal: AbortSignal
}

export type PluginAfterTaskContext<TInputs extends Record<string, unknown> = Record<string, unknown>> =
  PluginContext<TInputs> & {
    result?: unknown
    error?: Error
  }

export type PluginTaskHandler<TInputs extends Record<string, unknown> = Record<string, unknown>> = (
  ctx: PluginContext<TInputs>
) => Promise<unknown> | unknown

export type PluginDefinition = {
  onInstall?: (ctx: PluginLifecycleContext) => Promise<void> | void
  onUpgrade?: (ctx: PluginLifecycleContext & { previousVersion: string }) => Promise<void> | void
  onUninstall?: (ctx: PluginLifecycleContext) => Promise<void> | void
  beforeTask?: (ctx: PluginContext) => Promise<void> | void
  afterTask?: (ctx: PluginAfterTaskContext) => Promise<void> | void
  tasks: Record<string, PluginTaskHandler<any>>
}

export function definePlugin<TDef extends PluginDefinition>(definition: TDef): TDef {
  return definition
}
