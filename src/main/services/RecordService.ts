import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import vm from 'vm'
import type {
  ActVia,
  ActiveWorkflowRun,
  GestureVia,
  Locator,
  WorkflowApp,
  WorkflowEdge,
  WorkflowLogEntry,
  WorkflowNode,
  WorkflowParam,
  WorkflowParamType,
  WorkflowTargetMode
} from '@shared/types'
import { normalizeMatchPattern } from '@shared/workflow-match'
import { createId } from '../ids'
import { bridge, enterRun, leaveRun, type TabRuntime } from '../runtime'
import { storage } from './store'
import { collectArtifacts } from './ArtifactService'
import { findWorkflow as findStoredWorkflow, listWorkflows, removeWorkflow, saveWorkflow, slugFromName, workflowsDir } from './workflow-store'
import {
  clickLocator,
  clickPoint,
  evalSource,
  navigate,
  pasteLocator,
  pressShortcut,
  queryLocator,
  svgPathToPoints,
  drawPaths,
  canvasSums,
  checkStroke,
  thinPoints,
  scrollLocatorIntoView,
  viewport,
  type CanvasSums,
  locatorSeen,
  resolveLocator,
  screenshot,
  scrollPage,
  selectLocator,
  sendCdp,
  settleNavigation,
  swipePage,
  typeLocator,
  uploadFiles,
  waitForGone,
  waitForLocator
} from '../page'
import { beginAgentAction, beginHandoff, shareControl, showAgentMask } from '../windows'
import { saveMedia } from '../page'
import { netExport, isWatching } from './NetService'
import { solveCaptcha } from '../captcha'
import { downloadTargetDir } from './DownloadService'
import { mt } from '../i18n'

const template = /\{\{#([\w\u4e00-\u9fff.-]+)#\}\}/g

type Pool = Record<string, Record<string, unknown>>
type Data = Record<string, unknown> & { type: string; title?: string }

export function workflowParams(app: WorkflowApp): WorkflowParam[] {
  const start = app.workflow.graph.nodes.find((node) => node.data.type === 'start')
  const variables = start?.data.variables
  if (!Array.isArray(variables)) return []
  return variables.flatMap((item) => {
    if (!item || typeof item !== 'object') return []
    const variable = (item as { variable?: unknown }).variable
    if (typeof variable !== 'string' || !variable) return []
    const label = (item as { label?: unknown }).label
    const description = typeof label === 'string' ? label : undefined
    const options = Array.isArray((item as { options?: unknown }).options)
      ? (item as { options: unknown[] }).options.filter((option): option is string => typeof option === 'string' && option.trim() !== '').map((option) => option.trim())
      : []
    return [{
      name: variable,
      description,
      type: paramType((item as { type?: unknown }).type, variable, description || ''),
      options
    }]
  })
}

function paramType(raw: unknown, name: string, label: string): WorkflowParamType {
  if (raw === 'number') return 'number'
  if (raw === 'time' || raw === 'datetime') return 'time'
  if (raw === 'time-range') return 'time-range'
  if (raw === 'select' || raw === 'radio') return 'select'
  if (raw === 'checkbox' || raw === 'multi-select') return 'checkbox'
  if ((raw === 'text-input' || raw === 'string' || raw === 'paragraph' || raw == null || raw === '') && /时间|日期|time|date/i.test(`${name}${label}`)) return 'time' // i18n-ignore 字段名启发式
  return 'text'
}

export function workflowWrite(
  raw: {
    app: {
      name: string
      description?: string
      icon?: string
      matches?: string[]
      targetMode?: WorkflowTargetMode
    }
    workflow: WorkflowApp['workflow']
  },
  options: { slug?: string } = {}
): WorkflowApp {
  const graph = normalizeLevel(raw.workflow.graph.nodes, raw.workflow.graph.edges)
  assertGraph(graph.nodes, graph.edges)
  const name = raw.app.name.trim()
  if (!name) throw new Error(mt('main.wf.nameRequired'))

  // slug 是身份：市场安装会显式指定。指定了 slug 但那个 slug 属于别的名字，直接拒绝。
  const bySlug = options.slug ? findStoredWorkflow(options.slug) : undefined
  if (bySlug && bySlug.app.name !== name) {
    throw new Error(mt('main.wf.slugConflict', { slug: options.slug ?? '', name: bySlug.app.name }))
  }
  // 没有 slug 命中时退回按显示名找，避免同名重复出现两份
  const existing = bySlug ?? listWorkflows().find((item) => item.app.name === name)
  const icon = raw.app.icon?.trim() || existing?.app.icon || ''
  const matches =
    raw.app.matches !== undefined
      ? raw.app.matches.map(normalizeMatchPattern).filter(Boolean)
      : existing?.app.matches
  const targetMode = raw.app.targetMode ?? existing?.app.targetMode
  const saved: WorkflowApp = {
    id: existing?.id ?? createId('wf'),
    kind: 'app',
    version: '0.3.0',
    slug: existing?.slug,
    app: {
      name,
      mode: 'workflow',
      description: raw.app.description?.trim() ?? '',
      ...(icon ? { icon } : {}),
      ...(matches && matches.length ? { matches } : {}),
      ...(targetMode && targetMode !== 'auto' ? { targetMode } : {})
    },
    workflow: {
      environment_variables: raw.workflow.environment_variables ?? [],
      conversation_variables: [],
      graph
    }
  }
  return saveWorkflow(saved, {
    slug: existing?.slug ?? options.slug,
    onConflict: 'overwrite'
  })
}

export function findWorkflow(nameOrId: string): WorkflowApp {
  const found = findStoredWorkflow(nameOrId)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: nameOrId }))
  return found
}

export function deleteWorkflow(nameOrId: string): { id: string; name: string } {
  const app = removeWorkflow(nameOrId)
  return { id: app.id, name: app.app.name }
}

export function exportWorkflow(nameOrId: string, dest?: string): string {
  const app = findWorkflow(nameOrId)
  const slug = app.slug ?? slugFromName(app.app.name)
  const safe = app.app.name.replace(/[\\/:*?"<>|]/g, '_')
  const path = dest || join(storage.dir('exports'), `${safe}.json`)
  mkdirSync(dirname(path), { recursive: true })
  // 直接拷贝存盘文件，保证导出内容与 workflows\<slug>.json 字节一致
  copyFileSync(join(workflowsDir(), `${slug}.json`), path)
  return path
}

export function importWorkflow(filePath: string): WorkflowApp {
  return importWorkflowText(readFileSync(filePath, 'utf8'))
}

export function importWorkflowText(text: string, options: { slug?: string } = {}): WorkflowApp {
  const cleaned = text.replace(/^\uFEFF/, '').trim()
  if (!cleaned) throw new Error(mt('main.wf.emptyFile'))
  let raw: unknown
  try {
    raw = JSON.parse(cleaned)
  } catch {
    throw new Error(mt('main.wf.notJson'))
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error(mt('main.wf.notWorkflow'))
  const doc = raw as {
    slug?: unknown
    app?: {
      name?: unknown
      description?: unknown
      mode?: unknown
      icon?: unknown
      matches?: unknown
      targetMode?: unknown
    }
    workflow?: { graph?: { nodes?: unknown; edges?: unknown }; environment_variables?: { name: string; value: string }[] }
  }
  const name = typeof doc.app?.name === 'string' ? doc.app.name : ''
  const nodes = doc.workflow?.graph?.nodes
  const edges = doc.workflow?.graph?.edges
  if (!name || !Array.isArray(nodes) || !Array.isArray(edges)) throw new Error(mt('main.wf.noGraph'))
  if (doc.app?.mode && doc.app.mode !== 'workflow') throw new Error(mt('main.wf.onlyWorkflow'))
  const docSlug = typeof doc.slug === 'string' && doc.slug.trim() ? doc.slug.trim() : undefined
  const docMatches = Array.isArray(doc.app?.matches)
    ? doc.app.matches.filter((item): item is string => typeof item === 'string')
    : undefined
  const rawMode = doc.app?.targetMode
  const docTargetMode: WorkflowTargetMode | undefined =
    rawMode === 'auto' || rawMode === 'new-tab' || rawMode === 'active-page' || rawMode === 'pure' ? rawMode : undefined
  return workflowWrite(
    {
      app: {
        name,
        description: typeof doc.app?.description === 'string' ? doc.app.description : '',
        icon: typeof doc.app?.icon === 'string' ? doc.app.icon : '',
        ...(docMatches ? { matches: docMatches } : {}),
        ...(docTargetMode ? { targetMode: docTargetMode } : {})
      },
      workflow: {
        environment_variables: doc.workflow?.environment_variables ?? [],
        conversation_variables: [],
        graph: { nodes: nodes as WorkflowApp['workflow']['graph']['nodes'], edges: edges as WorkflowApp['workflow']['graph']['edges'] }
      }
    },
    { slug: options.slug ?? docSlug }
  )
}

function normalizeGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const nextEdges = edges.map((edge, index) => ({
    ...edge,
    id: edge.id || `e${index}-${edge.source}-${edge.target}`,
    sourceHandle: edge.sourceHandle || 'source',
    targetHandle: edge.targetHandle || 'target'
  }))
  return { nodes, edges: nextEdges }
}

function normalizeLevel(nodes: WorkflowNode[], edges: WorkflowEdge[]): { nodes: WorkflowNode[]; edges: WorkflowEdge[] } {
  const level = normalizeGraph(nodes, edges)
  for (const node of level.nodes) {
    if (node.data?.type !== 'loop' || !Array.isArray(node.data.nodes)) continue
    const inner = normalizeLevel(node.data.nodes as WorkflowNode[], Array.isArray(node.data.edges) ? (node.data.edges as WorkflowEdge[]) : [])
    node.data.nodes = inner.nodes
    node.data.edges = inner.edges
  }
  return level
}

type GraphLevel = { nodes: WorkflowNode[]; edges: WorkflowEdge[] }

function eachLevel(graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }, visit: (level: GraphLevel) => boolean): void {
  const walk = (level: GraphLevel): boolean => {
    if (visit(level)) return true
    for (const node of level.nodes) {
      if (node.data?.type === 'loop' && Array.isArray(node.data.nodes) && Array.isArray(node.data.edges)) {
        if (walk({ nodes: node.data.nodes as WorkflowNode[], edges: node.data.edges as WorkflowEdge[] })) return true
      }
    }
    return false
  }
  walk(graph)
}

export function workflowUpdate(
  nameOrId: string,
  patch: {
    description?: string
    rename?: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    nodes?: (WorkflowNode & { parent?: string })[]
    removeNodes?: string[]
    edges?: WorkflowEdge[]
    removeEdges?: string[]
    environment_variables?: { name: string; value: string }[]
  }
): WorkflowApp {
  const existing = findWorkflow(nameOrId)
  const draft = structuredClone(existing)
  let changed = false
  if (typeof patch.description === 'string') {
    draft.app.description = patch.description
    changed = true
  }
  if (Array.isArray(patch.matches)) {
    const clean = patch.matches.map(normalizeMatchPattern).filter(Boolean)
    if (clean.length > 0) draft.app.matches = clean
    else delete draft.app.matches
    changed = true
  }
  if (patch.targetMode !== undefined) {
    if (patch.targetMode === 'auto') delete draft.app.targetMode
    else draft.app.targetMode = patch.targetMode
    changed = true
  }
  if (typeof patch.rename === 'string' && patch.rename.trim() && patch.rename.trim() !== draft.app.name) {
    const name = patch.rename.trim()
    if (listWorkflows().some((item) => item.id !== draft.id && item.app.name === name)) throw new Error(mt('main.wf.nameTaken', { name }))
    draft.app.name = name
    changed = true
  }
  if (patch.environment_variables) {
    draft.workflow.environment_variables = patch.environment_variables
    changed = true
  }
  const graph = draft.workflow.graph
  for (const id of patch.removeNodes ?? []) {
    removeNode(graph, id)
    changed = true
  }
  for (const node of patch.nodes ?? []) {
    const parent = node.parent
    const stored = { ...node }
    delete stored.parent
    upsertNode(graph, stored, parent)
    changed = true
  }
  for (const id of patch.removeEdges ?? []) {
    removeEdge(graph, id)
    changed = true
  }
  for (const edge of patch.edges ?? []) {
    upsertEdge(graph, edge)
    changed = true
  }
  if (!changed) throw new Error(mt('main.wf.nothingToUpdate'))
  draft.workflow.graph = normalizeLevel(graph.nodes, graph.edges)
  assertGraph(draft.workflow.graph.nodes, draft.workflow.graph.edges)
  return saveWorkflow(draft, { slug: existing.slug ?? slugFromName(draft.app.name), onConflict: 'overwrite' })
}

function removeNode(graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }, id: string): void {
  let removed = false
  eachLevel(graph, (level) => {
    const index = level.nodes.findIndex((node) => node.id === id)
    if (index < 0) return false
    level.nodes.splice(index, 1)
    for (let edgeIndex = level.edges.length - 1; edgeIndex >= 0; edgeIndex -= 1) {
      const edge = level.edges[edgeIndex]
      if (edge.source === id || edge.target === id) level.edges.splice(edgeIndex, 1)
    }
    removed = true
    return true
  })
  if (!removed) throw new Error(mt('main.wf.noNode', { id }))
}

function upsertNode(graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }, node: WorkflowNode, parent?: string): void {
  let replaced = false
  eachLevel(graph, (level) => {
    const index = level.nodes.findIndex((item) => item.id === node.id)
    if (index < 0) return false
    level.nodes[index] = node
    replaced = true
    return true
  })
  if (replaced) return
  if (!parent) {
    graph.nodes.push(node)
    return
  }
  let inserted = false
  eachLevel(graph, (level) => {
    const owner = level.nodes.find((item) => item.id === parent)
    if (!owner || owner.data?.type !== 'loop' || !Array.isArray(owner.data.nodes)) return false
    ;(owner.data.nodes as WorkflowNode[]).push(node)
    inserted = true
    return true
  })
  if (!inserted) throw new Error(mt('main.wf.noLoop', { parent }))
}

function removeEdge(graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }, id: string): void {
  let removed = false
  eachLevel(graph, (level) => {
    const index = level.edges.findIndex((edge) => edge.id === id)
    if (index < 0) return false
    level.edges.splice(index, 1)
    removed = true
    return true
  })
  if (!removed) throw new Error(mt('main.wf.noEdge', { id }))
}

function upsertEdge(graph: { nodes: WorkflowNode[]; edges: WorkflowEdge[] }, edge: WorkflowEdge): void {
  if (edge.id) {
    let replaced = false
    eachLevel(graph, (level) => {
      const index = level.edges.findIndex((item) => item.id === edge.id)
      if (index < 0) return false
      level.edges[index] = { ...level.edges[index], ...edge }
      replaced = true
      return true
    })
    if (replaced) return
  }
  let placed = false
  eachLevel(graph, (level) => {
    const ids = new Set(level.nodes.map((node) => node.id))
    if (!ids.has(edge.source) || !ids.has(edge.target)) return false
    const handle = edge.sourceHandle || 'source'
    const index = level.edges.findIndex((item) => item.source === edge.source && item.target === edge.target && (item.sourceHandle || 'source') === handle)
    if (index >= 0) level.edges[index] = { ...level.edges[index], ...edge }
    else level.edges.push(edge)
    placed = true
    return true
  })
  if (!placed) throw new Error(mt('main.wf.edgeLevel', { source: edge.source, target: edge.target }))
}

async function strokeBaseline(tab: TabRuntime, points: Array<{ x: number; y: number }>): Promise<{ sample: Array<{ x: number; y: number }>; before: CanvasSums }> {
  const sample = thinPoints(points, 32)
  const before = await canvasSums(tab, sample)
  return { sample, before }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

/**
 * 量出落笔区域，并给一个“按下之后立刻核对”的回调：
 * 广告位、图片、焦点都可能让页面在几十毫秒里上下挪一截，那一下按到的就不是原来的位置。
 */
async function strokeTarget(tab: TabRuntime, data: Data, pool: Pool): Promise<{ box: { x: number; y: number; width: number; height: number }; guard: () => Promise<void> }> {
  const box = await strokeBox(tab, data, pool)
  if (Array.isArray(data.rect)) return { box, guard: async () => undefined }
  const locator = locatorFrom(data.locator ?? data.target, pool)
  const guard = async (): Promise<void> => {
    if (!locator) return
    const found = await queryLocator(tab, locator).catch(() => undefined)
    const now = found && found.total === 1 ? found.matches[0]?.rect : undefined
    if (!now) return
    const drift = Math.max(Math.abs(now.x - box.x), Math.abs(now.y - box.y))
    if (drift > 2) throw new Error(mt('main.wf.dragDrift', { pixels: Math.round(drift) }))
  }
  return { box, guard }
}

/** 落笔前后目标位置差了多少像素：差得多说明页面在落笔时动了，这一笔不可信。 */
async function strokeDrift(tab: TabRuntime, data: Data, pool: Pool, box: { x: number; y: number }): Promise<number> {
  if (Array.isArray(data.rect)) return 0
  const locator = locatorFrom(data.locator ?? data.target, pool)
  if (!locator) return 0
  const found = await queryLocator(tab, locator).catch(() => undefined)
  const now = found && found.total === 1 ? found.matches[0]?.rect : undefined
  if (!now) return 0
  return Math.max(Math.abs(now.x - box.x), Math.abs(now.y - box.y))
}

async function strokeBox(tab: TabRuntime, data: Data, pool: Pool): Promise<{ x: number; y: number; width: number; height: number }> {
  const rect = data.rect
  if (Array.isArray(rect) && rect.length === 4) {
    const [x, y, width, height] = rect.map((item) => Number(render(String(item), pool)))
    if (![x, y, width, height].every((value) => Number.isFinite(value)) || width <= 0 || height <= 0) {
      throw new Error(mt('main.wf.rectArgs'))
    }
    return { x, y, width, height }
  }
  const raw = data.locator ?? data.target
  const locator = locatorFrom(raw, pool)
  if (!locator) throw new Error(mt('main.wf.strokeTarget'))
  // 只有露不全的时候才滚：有些站点点击后会自己把画布滚到中间，多滚一次坐标就偏了
  const first = await queryLocator(tab, locator).catch(() => undefined)
  const seen = first && first.total === 1 ? first.matches[0]?.rect : undefined
  const [viewWidth, viewHeight] = viewport(tab)
  if (!seen || seen.y < 0 || seen.x < 0 || seen.y + seen.h > viewHeight || seen.x + seen.w > viewWidth) {
    await scrollLocatorIntoView(tab, locator).catch(() => undefined)
  }
  // 广告位、图片、字体会在几百毫秒里撑开或收起页面，量到的矩形会过期。
  // 连续三次量到同一个位置才落笔，避免按旧坐标画到别处。
  let box: { x: number; y: number; w: number; h: number } | undefined
  let stable = 0
  for (let attempt = 0; attempt < 16; attempt += 1) {
    const found = await queryLocator(tab, locator)
    if (found.total !== 1) throw new Error(mt('main.wf.strokeAmbiguous', { count: found.total }))
    const next = found.matches[0]?.rect
    if (!next) throw new Error(mt('main.wf.strokeInvisible'))
    const same = box
      && Math.abs(box.x - next.x) < 0.5
      && Math.abs(box.y - next.y) < 0.5
      && Math.abs(box.w - next.w) < 0.5
      && Math.abs(box.h - next.h) < 0.5
    stable = same ? stable + 1 : 0
    box = next
    if (stable >= 2) break
    await sleep(110)
  }
  if (stable < 2) throw new Error(mt('main.wf.strokeMoving'))
  if (!box) throw new Error(mt('main.wf.strokeInvisible'))
  return { x: box.x, y: box.y, width: box.w, height: box.h }
}

const KNOWN_NODE_TYPES = new Set([
  'start', 'end', 'goto', 'click', 'fill', 'select', 'press', 'scroll', 'swipe', 'stroke', 'upload',
  'handoff', 'captcha', 'wait', 'download', 'script', 'code', 'cdp', 'http-request', 'extract',
  'export', 'if-else', 'loop'
])

function assertGraph(nodes: WorkflowNode[], edges: WorkflowEdge[]): void {
  if (!nodes.length) throw new Error(mt('main.wf.nodesRequired'))
  const starts = nodes.filter((node) => node.data.type === 'start')
  if (starts.length !== 1) throw new Error(mt('main.wf.startRequired'))
  const ids = new Set<string>()
  for (const node of nodes) {
    if (!node.id) throw new Error(mt('main.wf.nodeNoId'))
    if (!KNOWN_NODE_TYPES.has(node.data.type)) throw new Error(mt('main.wf.unknownNodeType', { type: node.data.type, id: node.id }))
    if (ids.has(node.id)) throw new Error(mt('main.wf.dupId', { id: node.id }))
    ids.add(node.id)
    if (!node.data?.type) throw new Error(mt('main.wf.nodeNoType', { id: node.id }))
  }
  for (const edge of edges) {
    if (!ids.has(edge.source) || !ids.has(edge.target)) throw new Error(mt('main.wf.edgeMissing', { source: edge.source, target: edge.target }))
  }
  for (const node of nodes) {
    if (node.data.type === 'loop') assertLoop(node.id, node.data as Data, ids)
  }
}

function assertLoop(ownerId: string, data: Data, used: Set<string>): void {
  const innerNodes = Array.isArray(data.nodes) ? (data.nodes as WorkflowNode[]) : []
  const innerEdges = Array.isArray(data.edges) ? (data.edges as WorkflowEdge[]) : []
  if (!innerNodes.length) throw new Error(mt('main.wf.loopNoInner', { owner: ownerId }))
  const innerIds = new Set<string>()
  for (const inner of innerNodes) {
    if (!inner.id || innerIds.has(inner.id) || used.has(inner.id)) throw new Error(mt('main.wf.loopDupId', { owner: ownerId }))
    innerIds.add(inner.id)
    used.add(inner.id)
  }
  for (const edge of innerEdges) {
    if (!innerIds.has(edge.source) || !innerIds.has(edge.target)) throw new Error(mt('main.wf.loopEdgeMissing', { owner: ownerId }))
  }
  for (const inner of innerNodes) {
    if (inner.data?.type === 'loop') assertLoop(inner.id, inner.data as Data, used)
  }
}

class WorkflowAbortError extends Error {
  constructor() {
    super('WORKFLOW_ABORTED')
    this.name = 'WorkflowAbortError'
  }
}

type RunContext = {
  runId: string
  signal: AbortSignal
  logs: WorkflowLogEntry[]
  standaloneCaptcha: boolean
  stepIndex: number
  totalSteps: number
  onStep: (node: WorkflowNode) => void
  log: (level: WorkflowLogEntry['level'], text: string, node?: { id?: string; title?: string }) => void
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

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) throw new WorkflowAbortError()
}

function raceAbort<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise
  if (signal.aborted) return Promise.reject(new WorkflowAbortError())
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(new WorkflowAbortError())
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

export async function runWorkflow(
  tab: TabRuntime,
  app: WorkflowApp,
  inputs: Record<string, string>,
  options: { pure?: boolean } = {}
): Promise<Record<string, unknown>> {
  enterRun()
  const runId = createId('run')
  const startedAt = Date.now()
  const controller = new AbortController()
  const failed = { node: '' }
  const exported = { files: [] as string[] }
  const outputs: Record<string, unknown> = {}
  const produced = { id: '' }
  const logs: WorkflowLogEntry[] = []
  const actionNodes = app.workflow.graph.nodes.filter((n) => n.data.type !== 'start' && n.data.type !== 'end')
  const totalSteps = Math.max(1, actionNodes.length)
  const standaloneCaptcha = actionNodes.length === 1 && actionNodes[0]?.data.type === 'captcha'

  const activeInfo: ActiveWorkflowRun = {
    runId,
    workflowId: app.id,
    workflowName: app.app.name,
    envId: tab.envId,
    tabId: options.pure ? undefined : tab.id,
    stepIndex: 0,
    totalSteps,
    nodeId: 'start',
    nodeTitle: app.app.name,
    startedAt
  }
  activeRunsMap.set(runId, { info: activeInfo, controller })
  bridge.broadcast(tab.envId)

  const ctx: RunContext = {
    runId,
    signal: controller.signal,
    logs,
    standaloneCaptcha,
    stepIndex: 0,
    totalSteps,
    onStep: (node) => {
      ctx.stepIndex += 1
      activeInfo.stepIndex = Math.min(ctx.stepIndex, totalSteps)
      activeInfo.nodeId = node.id
      activeInfo.nodeTitle = String(node.data?.title || node.data?.type || node.id)
      bridge.broadcast(tab.envId)
    },
    log: (level, text, node) => {
      if (logs.length >= 250) return
      const clean = text.length > 4000 ? `${text.slice(0, 4000)}...` : text
      logs.push({
        at: Date.now(),
        level,
        ...(node?.id ? { nodeId: node.id } : {}),
        ...(node?.title ? { nodeTitle: node.title } : {}),
        text: clean
      })
    }
  }

  try {
    if (!options.pure && tab.control !== 'shared') beginAgentAction(tab)
    const pool = seed(app, tab, inputs)
    const nodes = new Map(app.workflow.graph.nodes.map((node) => [node.id, node]))
    const start = app.workflow.graph.nodes.find((node) => node.data.type === 'start')
    if (!start) throw new Error(mt('main.wf.startRequired'))
    await walk(tab, nodes, app.workflow.graph.edges, pool, exported, outputs, start.id, new Set(), failed, produced, ctx)
    if (!Object.keys(outputs).length && produced.id && pool[produced.id]) Object.assign(outputs, pool[produced.id])
    const takenOver = !options.pure && tab.control === 'shared'
    const durationMs = Math.max(0, Date.now() - startedAt)
    const targetUrl = options.pure ? '' : tab.url
    const artifacts = collectArtifacts(exported.files, outputs)
    storage.addRun({
      id: runId,
      workflowId: app.id,
      at: startedAt,
      ok: true,
      durationMs,
      targetUrl: targetUrl || undefined,
      title: options.pure ? app.app.name : tab.title,
      outputs,
      files: exported.files,
      artifacts,
      logs
    })
    return {
      ok: true,
      runId,
      workflow: app.id,
      title: options.pure ? app.app.name : tab.title,
      targetUrl,
      durationMs,
      files: exported.files,
      artifacts,
      logs,
      outputs,
      takenOver
    }
  } catch (error) {
    const durationMs = Math.max(0, Date.now() - startedAt)
    const targetUrl = options.pure ? '' : tab.url
    const artifacts = collectArtifacts(exported.files, outputs)
    if (error instanceof WorkflowAbortError || controller.signal.aborted) {
      if (!options.pure && tab.control === 'agent') shareControl(tab, false)
      const cancelMsg = mt('main.wf.cancelled')
      ctx.log('warn', cancelMsg, { id: failed.node })
      storage.addRun({
        id: runId,
        workflowId: app.id,
        at: startedAt,
        ok: false,
        cancelled: true,
        durationMs,
        targetUrl: targetUrl || undefined,
        node: failed.node || undefined,
        title: options.pure ? app.app.name : tab.title,
        error: cancelMsg,
        files: exported.files,
        artifacts,
        logs
      })
      return {
        ok: false,
        cancelled: true,
        runId,
        workflow: app.id,
        node: failed.node,
        error: cancelMsg,
        title: options.pure ? app.app.name : tab.title,
        targetUrl,
        durationMs,
        files: exported.files,
        artifacts,
        logs,
        takenOver: false
      }
    }

    const message = error instanceof Error ? error.message : String(error)
    ctx.log('error', message, { id: failed.node })
    let shot = ''
    let shotError = ''
    if (!options.pure && tab.view && !tab.view.webContents.isDestroyed()) {
      try {
        shot = (await screenshot(tab, storage.dir('runs'))).path
      } catch (shotFailure) {
        shotError = shotFailure instanceof Error ? shotFailure.message : String(shotFailure)
      }
    }
    const har = !options.pure && isWatching(tab.id) ? netExport(tab.id, storage.dir('runs')) : undefined
    storage.addRun({
      id: runId,
      workflowId: app.id,
      at: startedAt,
      ok: false,
      durationMs,
      targetUrl: targetUrl || undefined,
      node: failed.node,
      title: options.pure ? app.app.name : tab.title,
      error: message,
      screenshot: shot,
      files: exported.files,
      artifacts,
      logs
    })
    return {
      ok: false,
      runId,
      workflow: app.id,
      node: failed.node,
      error: shotError ? mt('main.wf.shotFailed', { message, error: shotError }) : message,
      screenshot: shot,
      har,
      title: options.pure ? app.app.name : tab.title,
      targetUrl,
      durationMs,
      files: exported.files,
      artifacts,
      logs,
      takenOver: false
    }
  } finally {
    activeRunsMap.delete(runId)
    leaveRun()
    bridge.broadcast(tab.envId)
  }
}

function seed(app: WorkflowApp, tab: TabRuntime, inputs: Record<string, string>): Pool {
  const pool: Pool = {
    sys: {},
    env: {},
    input: {}
  }
  for (const item of app.workflow.environment_variables) pool.env[item.name] = item.value
  const start = app.workflow.graph.nodes.find((node) => node.data.type === 'start')
  const variables = Array.isArray(start?.data.variables) ? start.data.variables : []
  for (const item of variables) {
    if (!item || typeof item !== 'object') continue
    const variable = (item as { variable?: unknown }).variable
    if (typeof variable !== 'string' || !variable) continue
    const required = (item as { required?: unknown }).required !== false
    const raw = inputs[variable]
    if ((raw == null || raw === '') && required) throw new Error(mt('main.wf.missingParam', { name: variable }))
    const type = (item as { type?: unknown }).type
    pool.input[variable] = type === 'number' ? Number(raw ?? 0) : (raw ?? '')
  }
  syncSys(pool, tab)
  return pool
}

function syncSys(pool: Pool, tab: TabRuntime): void {
  pool.sys.url = tab.url
  pool.sys.title = tab.title
  pool.sys.tabId = tab.id
  pool.sys.env = tab.envId
}

function outgoing(edges: WorkflowEdge[], id: string, handle = 'source'): string[] {
  return edges
    .filter((edge) => edge.source === id && (edge.sourceHandle || 'source') === handle)
    .map((edge) => edge.target)
}

async function walk(
  tab: TabRuntime,
  nodes: Map<string, WorkflowNode>,
  edges: WorkflowEdge[],
  pool: Pool,
  exported: { files: string[] },
  outputs: Record<string, unknown>,
  id: string,
  ran: Set<string>,
  failed: { node: string },
  produced: { id: string },
  ctx: RunContext
): Promise<void> {
  throwIfAborted(ctx.signal)
  if (ran.has(id)) throw new Error(mt('main.wf.ranTwice', { id }))
  const node = nodes.get(id)
  if (!node) throw new Error(mt('main.wf.noNode', { id }))
  ran.add(id)
  failed.node = id
  const data = node.data as Data
  const nodeTitle = String(data.title || data.type || id)
  let handle = 'source'
  if (data.type === 'if-else') {
    ctx.onStep(node)
    const t0 = Date.now()
    handle = await raceAbort(chooseCase(tab, data, pool), ctx.signal)
    ctx.log('step', `${nodeTitle} -> ${handle} (${Date.now() - t0}ms)`, { id, title: nodeTitle })
  } else if (data.type === 'end') {
    collectEnd(data, pool, outputs)
  } else if (data.type !== 'start') {
    ctx.onStep(node)
    const t0 = Date.now()
    await raceAbort(execNode(tab, nodes, edges, node, data, pool, exported, outputs, failed, produced, ctx), ctx.signal)
    ctx.log('step', `${nodeTitle} (${Date.now() - t0}ms)`, { id, title: nodeTitle })
  }
  throwIfAborted(ctx.signal)
  if (data.type === 'end') return
  syncSys(pool, tab)
  for (const next of outgoing(edges, id, handle)) {
    await walk(tab, nodes, edges, pool, exported, outputs, next, ran, failed, produced, ctx)
  }
}

async function chooseCase(tab: TabRuntime, data: Data, pool: Pool): Promise<string> {
  const cases = Array.isArray(data.cases) ? data.cases : []
  return matchCase(tab, pool, cases, 0)
}

async function matchCase(tab: TabRuntime, pool: Pool, cases: unknown[], index: number): Promise<string> {
  const item = cases[index]
  if (!item) return 'false'
  if (typeof item !== 'object') return matchCase(tab, pool, cases, index + 1)
  const caseId = (item as { case_id?: unknown }).case_id
  const conditions = (item as { conditions?: unknown }).conditions
  if (typeof caseId !== 'string' || !Array.isArray(conditions) || conditions.length === 0) {
    return matchCase(tab, pool, cases, index + 1)
  }
  if (await matchConditions(tab, pool, conditions, 0)) return caseId
  return matchCase(tab, pool, cases, index + 1)
}

async function matchConditions(tab: TabRuntime, pool: Pool, conditions: unknown[], index: number): Promise<boolean> {
  const condition = conditions[index]
  if (condition === undefined) return true
  if (!(await conditionMatches(tab, condition, pool))) return false
  return matchConditions(tab, pool, conditions, index + 1)
}

async function conditionMatches(tab: TabRuntime, condition: unknown, pool: Pool): Promise<boolean> {
  if (!condition || typeof condition !== 'object') return false
  const item = condition as Record<string, unknown>
  const operator = String(item.comparison_operator || '')
  if (operator === 'locator') return locatorSeen(tab, locatorFrom(item.locator, pool) ?? {}, Number(item.timeoutMs ?? 3000))
  const selector = asSelector(item.variable_selector)
  const current = asText(readSelector(pool, selector))
  const expected = typeof item.value === 'string' ? render(item.value, pool) : ''
  if (operator === 'contains') return current.includes(expected)
  if (operator === 'is') return current === expected
  if (operator === 'not empty') return current.trim() !== ''
  if (operator === 'empty') return current.trim() === ''
  throw new Error(mt('main.wf.unknownOperator', { operator }))
}

function collectEnd(data: Data, pool: Pool, outputs: Record<string, unknown>): void {
  const list = Array.isArray(data.outputs) ? data.outputs : []
  for (const item of list) {
    if (!item || typeof item !== 'object') continue
    const variable = (item as { variable?: unknown }).variable
    const selector = (item as { value_selector?: unknown }).value_selector
    if (typeof variable !== 'string' || !variable) continue
    outputs[variable] = readSelector(pool, asSelector(selector))
  }
}

async function detectCaptchaPresent(tab: TabRuntime, signal: AbortSignal): Promise<boolean> {
  const probe = `(() => {
    const sel = '[class*=geetest_bg],[class*=geetest_slider],[class*=geetest_slice],[class*=geetest_holder],[class*=geetest_box],[class*=gt_slider]';
    if (document.querySelector(sel)) return true;
    for (const f of document.querySelectorAll('iframe')) {
      try { if (f.contentDocument && f.contentDocument.querySelector(sel)) return true; } catch {}
    }
    return false;
  })()`
  for (let i = 0; i < 4; i += 1) {
    throwIfAborted(signal)
    const found = Boolean(await evalSource(tab, probe))
    if (found) return true
    if (i < 3) await raceAbort(sleep(300), signal)
  }
  return false
}

async function execNode(
  tab: TabRuntime,
  nodes: Map<string, WorkflowNode>,
  edges: WorkflowEdge[],
  node: WorkflowNode,
  data: Data,
  pool: Pool,
  exported: { files: string[] },
  outputs: Record<string, unknown>,
  failed: { node: string },
  produced: { id: string },
  ctx: RunContext
): Promise<void> {
  const id = node.id
  const nodeTitle = String(data.title || data.type || id)
  if (data.type === 'goto') {
    await navigate(tab, textOf(data, 'url', pool))
    return
  }
  if (data.type === 'click') {
    const point = pointFrom(data, pool)
    if (point) {
      await clickPoint(tab, point.x, point.y, viaOf(data.via), point.shot)
      await settleNavigation(tab)
      return
    }
    const locator = mustLocator(data.locator, pool)
    await waitForLocator(tab, locator)
    await clickLocator(tab, locator, viaOf(data.via), locatorFrom(data.until, pool))
    await settleNavigation(tab)
    return
  }
  if (data.type === 'stroke') {
    const path = textOf(data, 'path', pool)
    if (!path.trim()) throw new Error(mt('main.wf.strokePathRequired'))
    const viewBox = Array.isArray(data.viewBox) && data.viewBox.length === 2
      ? ([Number(data.viewBox[0]), Number(data.viewBox[1])] as [number, number])
      : undefined
    // 冷启动吃掉第一笔、落笔前页面又撑高了一截，这两种都会让这一笔不在预期位置，各补一次
    for (let attempt = 0; attempt < 2; attempt += 1) {
      throwIfAborted(ctx.signal)
      const { box, guard } = await strokeTarget(tab, data, pool)
      const subpaths = svgPathToPoints(path, box, viewBox)
      const baseline = data.verify === false ? undefined : await strokeBaseline(tab, subpaths.flat())
      await drawPaths(tab, gestureOf(data.via), subpaths, guard)
      if (!baseline) return
      const result = await checkStroke(tab, baseline.sample, baseline.before)
      if (result.wiped) {
        throw new Error(mt('main.wf.strokeWiped'))
      }
      const moved = await strokeDrift(tab, data, pool, box)
      if (!result.empty && moved < 2) return
      if (attempt === 0) await raceAbort(sleep(200), ctx.signal)
    }
    throw new Error(mt('main.wf.strokeMissed'))
  }
  if (data.type === 'fill') {
    const locator = mustLocator(data.locator, pool)
    const text = textOf(data, 'text', pool)
    const entry = data.entry === 'paste' ? 'paste' : data.entry === 'type' ? 'type' : ''
    if (!entry) throw new Error(mt('main.wf.entryRequired'))
    await waitForLocator(tab, locator)
    if (entry === 'type') await typeLocator(tab, locator, text, viaOf(data.via))
    else await pasteLocator(tab, locator, text, viaOf(data.via))
    return
  }
  if (data.type === 'select') {
    const locator = mustLocator(data.locator, pool)
    await waitForLocator(tab, locator)
    await selectLocator(tab, locator, textOf(data, 'option', pool), viaOf(data.via))
    return
  }
  if (data.type === 'press') {
    await pressShortcut(tab, textOf(data, 'shortcut', pool), gestureOf(data.via))
    return
  }
  if (data.type === 'scroll' || data.type === 'swipe') {
    const locator = locatorFrom(data.locator, pool)
    const until = locatorFrom(data.until, pool)
    const direction = textOf(data, 'direction', pool)
    if (data.type === 'scroll') {
      if (direction !== 'up' && direction !== 'down') throw new Error(mt('main.wf.scrollDir'))
      await scrollPage(tab, direction, gestureOf(data.via), locator, until)
    } else {
      if (direction !== 'up' && direction !== 'down' && direction !== 'left' && direction !== 'right') {
        throw new Error(mt('main.wf.swipeDir'))
      }
      await swipePage(tab, direction, locator, until, gestureOf(data.via))
    }
    return
  }
  if (data.type === 'upload') {
    const locator = mustLocator(data.locator, pool)
    const paths = Array.isArray(data.paths) ? data.paths.map((item) => render(String(item), pool)) : []
    if (!paths.length) throw new Error(mt('main.wf.uploadPaths'))
    await waitForLocator(tab, locator)
    const target = await resolveLocator(tab, locator)
    await uploadFiles(tab, paths, target.backendNodeId)
    return
  }
  if (data.type === 'handoff') {
    beginHandoff(tab, textOf(data, 'message', pool))
    const nextIds = outgoing(edges, id)
    if (nextIds.length === 1) {
      const next = nodes.get(nextIds[0])
      const locator = next ? locatorFrom((next.data as Data).locator, pool) : undefined
      if (locator) await raceAbort(waitForLocator(tab, locator, 10 * 60_000), ctx.signal)
    }
    showAgentMask(tab)
    return
  }
  if (data.type === 'wait') {
    const locator = mustLocator(data.locator, pool)
    const gone = textOf(data, 'state', pool) === 'gone'
    const timeout = Math.max(1, Number(textOf(data, 'timeout', pool) || 10)) * 1000
    if (gone) await raceAbort(waitForGone(tab, locator, timeout), ctx.signal)
    else await raceAbort(waitForLocator(tab, locator, timeout), ctx.signal)
    return
  }
  if (data.type === 'download') {
    const locator = mustLocator(data.locator, pool)
    const savePath = textOf(data, 'savePath', pool) || undefined
    const saved = await raceAbort(saveMedia(tab, { locator }, downloadTargetDir(), savePath), ctx.signal)
    exported.files.push(saved.path)
    pool[id] = { path: saved.path, kind: saved.kind, bytes: saved.bytes }
    produced.id = id
    return
  }
  if (data.type === 'captcha') {
    const present = await detectCaptchaPresent(tab, ctx.signal)
    if (!present) {
      if (ctx.standaloneCaptcha || data.strict === true) {
        throw new Error(mt('main.wf.noCaptchaOnPage'))
      }
      pool[id] = { detected: false, solved: true, attempts: 0, skipped: true }
      produced.id = id
      return
    }
    const engine = textOf(data, 'engine', pool) || 'auto'
    const retries = Number(textOf(data, 'retries', pool) || 2)
    const result = await raceAbort(
      solveCaptcha(
        tab,
        'auto',
        'cdp',
        Number.isFinite(retries) ? Math.max(0, Math.min(5, retries)) : 2,
        (['auto', 'ddddocr', 'onnx', 'cv'].includes(engine) ? engine : 'auto') as 'auto' | 'ddddocr' | 'onnx' | 'cv'
      ),
      ctx.signal
    )
    pool[id] = { detected: true, solved: result.solved, attempts: result.attempts, detail: result.detail }
    produced.id = id
    return
  }
  if (data.type === 'script') {
    pool[id] = await runScript(tab, data, pool, ctx, { id, title: nodeTitle })
    produced.id = id
    await settleNavigation(tab)
    return
  }
  if (data.type === 'cdp') {
    const method = textOf(data, 'method', pool)
    const params = renderValue(data.params ?? {}, pool)
    if (!params || typeof params !== 'object' || Array.isArray(params)) throw new Error(mt('main.wf.cdpParams'))
    await sendCdp(tab, method, params as Record<string, unknown>)
    return
  }
  if (data.type === 'http-request') {
    pool[id] = await httpRequest(tab, data, pool)
    produced.id = id
    return
  }
  if (data.type === 'code') {
    pool[id] = await runCode(data, pool, ctx, { id, title: nodeTitle })
    produced.id = id
    return
  }
  if (data.type === 'loop') {
    pool[id] = await runLoop(tab, nodes, node, data, pool, exported, outputs, failed, produced, ctx)
    produced.id = id
    return
  }
  if (data.type === 'extract') {
    pool[id] = extractText(data, pool)
    produced.id = id
    return
  }
  if (data.type === 'export') {
    const path = writeExport(data, pool)
    exported.files.push(path)
    pool[id] = { path }
    produced.id = id
    return
  }
  throw new Error(mt('main.wf.unknownNode', { type: data.type }))
}

async function httpRequest(tab: TabRuntime, data: Data, pool: Pool): Promise<Record<string, unknown>> {
  const method = (typeof data.method === 'string' ? data.method : 'get').toUpperCase()
  const url = textOf(data, 'url', pool)
  const headerText = typeof data.headers === 'string' ? render(data.headers, pool) : ''
  const headers: Record<string, string> = {}
  for (const line of headerText.split('\n')) {
    const split = line.indexOf(':')
    if (split <= 0) continue
    headers[line.slice(0, split).trim()] = line.slice(split + 1).trim()
  }
  const body = bodyText(data.body, pool)
  const result = await evalSource(
    tab,
    `(async () => {
      const res = await fetch(${JSON.stringify(url)}, {
        method: ${JSON.stringify(method)},
        headers: ${JSON.stringify(headers)},
        body: ${method === 'GET' || method === 'HEAD' || body == null ? 'undefined' : JSON.stringify(body)}
      })
      return { status_code: res.status, body: await res.text() }
    })()`
  )
  if (!result || typeof result !== 'object') throw new Error(mt('main.wf.httpNoResult'))
  const record = result as Record<string, unknown>
  if (typeof record.body === 'string') {
    try {
      const parsed = JSON.parse(record.body) as unknown
      if (parsed && typeof parsed === 'object') record.json = parsed
    } catch {
      record.json = null
    }
  }
  return record
}

function bodyText(body: unknown, pool: Pool): string | undefined {
  if (typeof body === 'string') return render(body, pool)
  if (!body || typeof body !== 'object') return undefined
  const data = (body as { data?: unknown }).data
  if (typeof data === 'string') return render(data, pool)
  return undefined
}

function declaredInputs(data: Data, pool: Pool): Record<string, unknown> {
  const inputs: Record<string, unknown> = {}
  const variables = Array.isArray(data.variables) ? data.variables : []
  for (const item of variables) {
    if (!item || typeof item !== 'object') continue
    const variable = (item as { variable?: unknown }).variable
    const selector = (item as { value_selector?: unknown }).value_selector
    if (typeof variable !== 'string' || !variable) continue
    inputs[variable] = readSelector(pool, asSelector(selector))
  }
  return inputs
}

function nodeInputs(data: Data, pool: Pool): Record<string, unknown> {
  // 默认带上工作流的全部输入参数，节点声明的同名变量覆盖
  const base = (pool.input && typeof pool.input === 'object' ? pool.input : {}) as Record<string, unknown>
  return { ...base, ...declaredInputs(data, pool) }
}

async function runScript(
  tab: TabRuntime,
  data: Data,
  pool: Pool,
  ctx: RunContext,
  meta: { id: string; title: string }
): Promise<Record<string, unknown>> {
  const source = typeof data.source === 'string' ? data.source : ''
  if (!source.trim()) throw new Error(mt('main.wf.scriptNoSource'))
  const inputs = nodeInputs(data, pool)
  const wrapped = (await evalSource(
    tab,
    `(async () => {
      const inputs = ${JSON.stringify(inputs)};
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
      const __bpOut = await (async () => { ${source} })();
      return { __bpOut, __bpLogs };
    })()`
  )) as { __bpOut?: unknown; __bpLogs?: Array<[string, string]> } | undefined
  const rawLogs = Array.isArray(wrapped?.__bpLogs) ? wrapped.__bpLogs : []
  for (const [lv, line] of rawLogs) {
    const level: WorkflowLogEntry['level'] = lv === 'warn' ? 'warn' : lv === 'error' ? 'error' : 'info'
    ctx.log(level, String(line), meta)
  }
  const out = wrapped?.__bpOut === undefined && rawLogs.length > 0 && !data.outputs ? {} : wrapped?.__bpOut
  return checkOutput(out, data, mt('main.wf.labelScript'))
}

async function runCode(
  data: Data,
  pool: Pool,
  ctx: RunContext,
  meta: { id: string; title: string }
): Promise<Record<string, unknown>> {
  const source = typeof data.code === 'string' ? data.code : ''
  if (!source.trim()) throw new Error(mt('main.wf.codeNoCode'))
  const rawInputs = JSON.stringify(nodeInputs(data, pool) ?? {})
  let capturedCount = 0
  const emitLog = (level: WorkflowLogEntry['level'], args: unknown[]): void => {
    capturedCount += 1
    ctx.log(level, args.map(formatLogArg).join(' '), meta)
  }
  const sandbox = Object.assign(Object.create(null), {
    console: Object.freeze({
      log: (...args: unknown[]) => emitLog('info', args),
      info: (...args: unknown[]) => emitLog('info', args),
      warn: (...args: unknown[]) => emitLog('warn', args),
      error: (...args: unknown[]) => emitLog('error', args)
    })
  })
  const context = vm.createContext(sandbox, {
    codeGeneration: { strings: false, wasm: false }
  })
  const script = new vm.Script(
    `(async () => {
      const inputs = JSON.parse(${JSON.stringify(rawInputs)});
      const out = await (async () => {\n${source}\n})();
      return out === undefined ? undefined : JSON.stringify(out);
    })()`
  )
  let timer: ReturnType<typeof setTimeout> | undefined
  try {
    const rawOut = await raceAbort(
      Promise.race([
        Promise.resolve(script.runInContext(context, { timeout: 15_000 }) as Promise<string | undefined>),
        new Promise<never>((_resolve, reject) => {
          timer = setTimeout(() => reject(new Error(mt('main.wf.codeTimeout'))), 120_000)
          timer.unref?.()
        })
      ]),
      ctx.signal
    )
    const parsed = typeof rawOut === 'string' ? (JSON.parse(rawOut) as unknown) : undefined
    const result = parsed === undefined && capturedCount > 0 && !data.outputs ? {} : parsed
    return checkOutput(result, data, mt('main.wf.labelCode'))
  } finally {
    if (timer) clearTimeout(timer)
  }
}

async function runLoop(
  tab: TabRuntime,
  outer: Map<string, WorkflowNode>,
  _node: WorkflowNode,
  data: Data,
  pool: Pool,
  exported: { files: string[] },
  _outputs: Record<string, unknown>,
  failed: { node: string },
  _produced: { id: string },
  ctx: RunContext
): Promise<Record<string, unknown>> {
  const bodyNodes = (Array.isArray(data.nodes) ? data.nodes : []) as WorkflowNode[]
  const bodyEdges = (Array.isArray(data.edges) ? data.edges : []) as WorkflowEdge[]
  const map = new Map(bodyNodes.map((item) => [item.id, item]))
  for (const id of map.keys()) {
    if (outer.has(id)) throw new Error(mt('main.wf.loopOuterConflict', { id }))
  }
  const targeted = new Set(bodyEdges.map((edge) => edge.target))
  const entries = bodyNodes.filter((item) => !targeted.has(item.id)).map((item) => item.id)
  if (!entries.length) throw new Error(mt('main.wf.loopNoEntry'))
  const mode = data.mode === 'until' ? 'until' : 'list'
  if (mode === 'until' && !data.until) throw new Error(mt('main.wf.loopNoUntil'))
  const items = mode === 'list' ? asArray(readSelector(pool, asSelector(data.items_selector))) : []
  const max = typeof data.max === 'number' ? data.max : mode === 'list' ? Math.max(items.length, 1) : 40
  if (mode === 'list' && items.length > max) throw new Error(mt('main.wf.loopTooMany', { count: items.length, max }))
  const rounds = mode === 'list' ? items.length : max
  const collected: Record<string, unknown>[] = []
  const saved = pool.loop
  let stopped = mode === 'list'
  try {
    for (let index = 0; index < rounds; index += 1) {
      throwIfAborted(ctx.signal)
      const state: Record<string, unknown> = { index: index + 1 }
      if (mode === 'list') state.item = items[index]
      pool.loop = state
      const local: Record<string, unknown> = {}
      const innerProduced = { id: '' }
      const keepGoing = String(data.continueOnError) === 'true'
      try {
        for (const entry of entries) {
          await walk(tab, map, bodyEdges, pool, exported, local, entry, new Set(), failed, innerProduced, ctx)
        }
      } catch (error) {
        if (error instanceof WorkflowAbortError || ctx.signal.aborted || !keepGoing) throw error
        local.error = error instanceof Error ? error.message : String(error)
        local.failedAt = index + 1
        failed.node = ''
      }
      const snapshot = Object.keys(local).length ? local : innerProduced.id ? pool[innerProduced.id] : {}
      collected.push({ ...snapshot })
      if (mode === 'until' && (await raceAbort(conditionMatches(tab, data.until, pool), ctx.signal))) {
        stopped = true
        break
      }
    }
  } finally {
    if (saved) pool.loop = saved
  }
  if (!stopped) throw new Error(mt('main.wf.loopExceeded', { max }))
  return { output: collected, index: collected.length }
}

function asArray(value: unknown): unknown[] {
  if (!Array.isArray(value)) throw new Error(mt('main.wf.loopNotArray'))
  return value
}

function checkOutput(result: unknown, data: Data, label: string): Record<string, unknown> {
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error(mt('main.wf.mustReturnObject', { label }))
  const output = result as Record<string, unknown>
  const schema = data.outputs
  if (schema && typeof schema === 'object' && !Array.isArray(schema)) {
    for (const [key, spec] of Object.entries(schema as Record<string, { type?: string }>)) {
      if (!(key in output)) throw new Error(mt('main.wf.missingOutput', { label, key }))
      const expected = spec?.type
      if (expected && !typeMatches(output[key], expected)) throw new Error(mt('main.wf.wrongType', { label, key, type: expected }))
    }
  }
  return output
}

function typeMatches(value: unknown, expected: string): boolean {
  if (expected === 'string') return typeof value === 'string'
  if (expected === 'number') return typeof value === 'number'
  if (expected === 'boolean') return typeof value === 'boolean'
  if (expected === 'array') return Array.isArray(value)
  if (expected === 'object') return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
  return true
}

function extractText(data: Data, pool: Pool): Record<string, unknown> {
  const source = asText(readSelector(pool, asSelector(data.variable_selector)))
  const pattern = typeof data.pattern === 'string' ? data.pattern : ''
  if (!pattern) throw new Error(mt('main.wf.regexNoPattern'))
  const flags = typeof data.flags === 'string' ? data.flags : ''
  if ([...flags].some((flag) => !'imsgu'.includes(flag))) throw new Error(mt('main.wf.regexFlags'))
  const expression = new RegExp(pattern, flags.includes('g') ? flags : `${flags}g`)
  const matches: string[] = []
  const group = typeof data.group === 'number' ? data.group : 1
  for (const found of source.matchAll(expression)) matches.push(found[group] ?? found[0] ?? '')
  if (!matches.length) throw new Error(mt('main.wf.noMatch'))
  return { value: matches[0], matches }
}

function writeExport(data: Data, pool: Pool): string {
  if (Array.isArray(data.data_selector)) {
    const table = readSelector(pool, asSelector(data.data_selector))
    if (!table || typeof table !== 'object' || Array.isArray(table)) throw new Error(mt('main.wf.exportNeedsObject'))
    const record = table as Record<string, unknown>
    if (typeof record.filename !== 'string') throw new Error(mt('main.wf.exportNoFilename'))
    return writeTable(record.filename, asStringList(record.headers), asRows(record.rows))
  }
  const filename = textOf(data, 'filename', pool)
  const headers = Array.isArray(data.headers)
    ? data.headers.map((item) => String(item))
    : asStringList(readSelector(pool, asSelector(data.headers_selector)))
  return writeTable(filename, headers, asRows(readSelector(pool, asSelector(data.rows_selector))))
}

function asRows(value: unknown): unknown[][] {
  if (!Array.isArray(value) || value.some((row) => !Array.isArray(row))) throw new Error(mt('main.wf.exportRows'))
  return value
}

function writeTable(filename: string, headers: string[], rows: unknown[][]): string {
  const safe = filename.replace(/[\\/:*?"<>|]/g, '_')
  const dir = storage.dir('exports')
  mkdirSync(dir, { recursive: true })
  const path = join(dir, safe.endsWith('.csv') ? safe : `${safe}.csv`)
  const lines = [headers, ...rows].map((row) => row.map(csvCell).join(','))
  writeFileSync(path, `\uFEFF${lines.join('\r\n')}`, 'utf8')
  return path
}

function csvCell(value: unknown): string {
  const text = value == null ? '' : String(value)
  if (/[",\r\n]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function asStringList(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) throw new Error(mt('main.wf.headersArray'))
  return value
}

function render(text: string, pool: Pool): string {
  return text.replace(template, (_full, path: string) => asText(readSelector(pool, path.split('.'))))
}

function renderValue(value: unknown, pool: Pool): unknown {
  if (typeof value === 'string') return render(value, pool)
  if (Array.isArray(value)) return value.map((item) => renderValue(item, pool))
  if (value && typeof value === 'object') {
    const next: Record<string, unknown> = {}
    for (const [key, item] of Object.entries(value)) next[key] = renderValue(item, pool)
    return next
  }
  return value
}

function readSelector(pool: Pool, selector: string[]): unknown {
  if (selector.length < 2) throw new Error(mt('main.wf.selectorTooShort'))
  const [node, ...rest] = selector
  if (!pool[node]) throw new Error(mt('main.wf.missingVar', { name: selector.join('.') }))
  let current: unknown = pool[node]
  for (const part of rest) {
    if (!current || typeof current !== 'object' || !(part in (current as Record<string, unknown>))) {
      throw new Error(mt('main.wf.missingVar', { name: selector.join('.') }))
    }
    current = (current as Record<string, unknown>)[part]
  }
  return current
}

function asSelector(value: unknown): string[] {
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) throw new Error(mt('main.wf.selectorStringArray'))
  return value
}

function asText(value: unknown): string {
  if (value == null) return ''
  if (typeof value === 'string') return value
  if (typeof value === 'number' || typeof value === 'boolean') return String(value)
  return JSON.stringify(value)
}

function textOf(data: Data, key: string, pool: Pool): string {
  const value = data[key]
  if (typeof value !== 'string') throw new Error(mt('main.wf.nodeMissingKey', { key }))
  return render(value, pool)
}

function pointFrom(data: Data, pool: Pool): { x: number; y: number; shot?: { width: number; height: number } } | undefined {
  const hasX = data.x != null && String(data.x) !== ''
  const hasY = data.y != null && String(data.y) !== ''
  if (!hasX && !hasY) return undefined
  if (!hasX || !hasY) throw new Error(mt('main.wf.bothXY'))
  const x = Number(render(String(data.x), pool))
  const y = Number(render(String(data.y), pool))
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error(mt('main.wf.xyNumber'))
  const hasW = data.shotWidth != null && String(data.shotWidth) !== ''
  const hasH = data.shotHeight != null && String(data.shotHeight) !== ''
  if (hasW !== hasH) throw new Error(mt('main.wf.bothWH'))
  if (!hasW) return { x, y }
  const width = Number(render(String(data.shotWidth), pool))
  const height = Number(render(String(data.shotHeight), pool))
  if (!Number.isFinite(width) || !Number.isFinite(height)) throw new Error(mt('main.wf.whNumber'))
  return { x, y, shot: { width, height } }
}

function locatorFrom(raw: unknown, pool: Pool): Locator | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const item = raw as Record<string, unknown>
  const loc: Locator = {}
  for (const key of ['xpath', 'selector'] as const) {
    const value = item[key]
    if (typeof value === 'string' && value) loc[key] = render(value, pool)
  }
  for (const key of ['text', 'role', 'name'] as const) {
    const value = item[key]
    if (typeof value === 'string' && value) loc[key] = render(value, pool)
  }
  if (item.textMatch === 'exact' || item.textMatch === 'contains') loc.textMatch = item.textMatch
  if (item.nameMatch === 'exact' || item.nameMatch === 'contains') loc.nameMatch = item.nameMatch
  if (!loc.xpath && !loc.selector && !loc.text && !loc.role) return undefined
  return loc
}

function mustLocator(raw: unknown, pool: Pool): Locator {
  const locator = locatorFrom(raw, pool)
  if (!locator) throw new Error(mt('main.wf.nodeNoLocator'))
  return locator
}

function viaOf(value: unknown): ActVia {
  return value === 'inject' || value === 'native' || value === 'cdp' ? value : 'cdp'
}

function gestureOf(value: unknown): GestureVia {
  return value === 'native' ? 'native' : 'cdp'
}
