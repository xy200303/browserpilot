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

export type PluginManifest = {
  id?: string
  slug?: string
  name: string
  version: string
  description?: string
  author?: string
  category?: string
  icon?: string
  main?: string
  matches?: string[]
  targetMode?: PluginTargetMode
  params?: PluginParam[]
}

export interface PluginPage extends Page {
  drag(options: {
    selector?: string
    xpath?: string
    x?: number
    y?: number
    dx?: number
    dy?: number
    toSelector?: string
    toText?: string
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
  run(pluginKey: string, inputs?: Record<string, unknown>): Promise<Record<string, unknown>>
  sleep(ms: number): Promise<void>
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
  manifest: Readonly<PluginManifest>
  step: <T>(title: string, fn: () => Promise<T> | T) => Promise<T>
  output: PluginOutputApi
  console: Pick<Console, 'log' | 'info' | 'warn' | 'error'>
  signal: AbortSignal
  env: string
  tabId: string
}
