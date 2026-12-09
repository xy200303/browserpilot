import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react'
import {
  Activity,
  ArrowDownUp,
  ArrowLeft,
  Braces,
  ChevronRight,
  Clock3,
  Code2,
  Cpu,
  Download,
  FileDown,
  FileOutput,
  Flag,
  GitBranch,
  Globe,
  Hand,
  Keyboard,
  ListChecks,
  Maximize2,
  MousePointerClick,
  PenTool,
  Play,
  Repeat,
  ScanSearch,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  TextCursorInput,
  Upload,
  X
} from 'lucide-react'
import {
  Background,
  Controls,
  Handle,
  Position,
  ReactFlow,
  ReactFlowProvider,
  applyEdgeChanges,
  applyNodeChanges,
  useReactFlow,
  type Connection,
  type Edge,
  type EdgeChange,
  type Node,
  type NodeChange,
  type NodeProps
} from '@xyflow/react'
import '@xyflow/react/dist/style.css'
import type { UiState, WorkflowEdge, WorkflowInfo, WorkflowNode, WorkflowTargetMode } from '../../shared/types'
import { isHttpWebUrl, normalizeMatchPattern } from '../../shared/workflow-match'
import { WorkflowUse } from './Market'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { Switch } from '@/components/ui/switch'
import { cn } from 'cn'
import i18n from './i18n'

type HandleInfo = { id: string; label: string }
type CardData = {
  title: string
  kind: string
  kindText: string
  summary: string
  loopCount?: number
  running?: boolean
  hasTarget: boolean
  sources: HandleInfo[]
  inputs: string[]
  outputs: string[]
}
type FlowNode = Node<CardData, 'card'>
type Graph = { nodes: WorkflowNode[]; edges: WorkflowEdge[] }
type Patch = {
  matches?: string[]
  targetMode?: WorkflowTargetMode
  nodes?: (WorkflowNode & { parent?: string })[]
  removeNodes?: string[]
  edges?: WorkflowEdge[]
  removeEdges?: string[]
}
type Choice = { key: string; label: string; selector: string[] }

const kindKeys: Record<string, string> = {
  start: 'workflow.node.start',
  end: 'workflow.node.end',
  goto: 'workflow.node.goto',
  click: 'workflow.node.click',
  fill: 'workflow.node.fill',
  select: 'workflow.node.select',
  press: 'workflow.node.press',
  scroll: 'workflow.node.scroll',
  swipe: 'workflow.node.swipe',
  stroke: 'workflow.node.stroke',
  upload: 'workflow.node.upload',
  handoff: 'workflow.node.handoff',
  script: 'workflow.node.script',
  code: 'workflow.node.code',
  cdp: 'workflow.node.cdp',
  'http-request': 'workflow.node.httpRequest',
  extract: 'workflow.node.extract',
  export: 'workflow.node.export',
  'if-else': 'workflow.node.ifElse',
  loop: 'workflow.node.loop',
  captcha: 'workflow.node.captcha',
  wait: 'workflow.node.wait',
  download: 'workflow.node.download'
}

function getKindText(kind: string): string {
  const key = kindKeys[kind]
  return key ? i18n.t(key) : kind
}

const addable = ['goto', 'click', 'fill', 'select', 'press', 'scroll', 'swipe', 'stroke', 'upload', 'handoff', 'captcha', 'wait', 'download', 'script', 'code', 'http-request', 'extract', 'export', 'if-else', 'loop', 'end', 'cdp'] as const

function getOperators(): Array<{ id: string; label: string }> {
  return [
    { id: 'contains', label: i18n.t('workflow.op.contains') },
    { id: 'is', label: i18n.t('workflow.op.is') },
    { id: 'empty', label: i18n.t('workflow.op.empty') },
    { id: 'not empty', label: i18n.t('workflow.op.notEmpty') },
    { id: 'locator', label: i18n.t('workflow.op.locator') }
  ]
}

function nodeId(): string {
  return `node-${crypto.randomUUID().slice(0, 8)}`
}

function sourceHandles(node: WorkflowNode): HandleInfo[] {
  if (node.data.type === 'end') return []
  if (node.data.type !== 'if-else') return [{ id: 'source', label: '' }]
  const cases = Array.isArray(node.data.cases) ? node.data.cases : []
  const handles = cases.flatMap((item, index) => {
    if (!item || typeof item !== 'object') return []
    const id = (item as { case_id?: unknown }).case_id
    if (typeof id !== 'string' || !id) return []
    return [{ id, label: index === 0 ? 'IF' : 'ELIF' }]
  })
  handles.push({ id: 'false', label: 'ELSE' })
  return handles
}

function nodeHeight(node: WorkflowNode): number {
  const ports = portSummary(node)
  const extra = (ports.inputs.length ? 18 : 0) + (ports.outputs.length ? 18 : 0)
  const count = sourceHandles(node).length
  return (count <= 1 ? 78 : 54 + count * 28) + extra
}

function autoPositions(nodes: WorkflowNode[], edges: WorkflowEdge[]): Map<string, { x: number; y: number }> {
  const incoming = new Set(edges.map((edge) => edge.target))
  const depth = new Map<string, number>()
  const queue = nodes.filter((node) => !incoming.has(node.id)).map((node) => ({ id: node.id, depth: 0 }))
  const seen = new Set<string>()
  while (queue.length) {
    const current = queue.shift()
    if (!current || seen.has(current.id)) continue
    seen.add(current.id)
    depth.set(current.id, current.depth)
    for (const edge of edges) {
      if (edge.source === current.id) queue.push({ id: edge.target, depth: current.depth + 1 })
    }
  }
  const columns = new Map<number, WorkflowNode[]>()
  for (const node of nodes) {
    const column = depth.get(node.id) ?? 0
    const list = columns.get(column) ?? []
    list.push(node)
    columns.set(column, list)
  }
  const positions = new Map<string, { x: number; y: number }>()
  for (const [column, list] of columns) {
    let y = 0
    for (const node of list) {
      positions.set(node.id, node.position ?? { x: column * 272, y })
      y += nodeHeight(node) + 36
    }
  }
  return positions
}

function summarizeNode(node: WorkflowNode): string {
  const d = node.data
  const kind = String(d.type || '')
  if (kind === 'goto' && d.url) return String(d.url)
  if (kind === 'http-request') return `${String(d.method || 'GET')} ${String(d.url || '')}`.trim()
  if ((kind === 'click' || kind === 'select' || kind === 'wait' || kind === 'upload' || kind === 'download') && d.locator && typeof d.locator === 'object') {
    const loc = d.locator as Record<string, unknown>
    const target = loc.text || loc.name || loc.selector || loc.xpath || loc.role
    if (target) return String(target)
  }
  if (kind === 'fill') {
    const text = String(d.text || '')
    if (text) return text
  }
  if (kind === 'press' && d.shortcut) return String(d.shortcut)
  if ((kind === 'scroll' || kind === 'swipe') && d.direction) return String(d.direction)
  if (kind === 'handoff' && d.message) return String(d.message)
  if (kind === 'cdp' && d.method) return String(d.method)
  if (kind === 'extract' && d.pattern) return String(d.pattern)
  if (kind === 'export' && d.filename) return String(d.filename)
  if (kind === 'captcha' && d.engine) return String(d.engine)
  return ''
}

function toFlow(nodes: WorkflowNode[], edges: WorkflowEdge[]): { nodes: FlowNode[]; edges: Edge[] } {
  const positions = autoPositions(nodes, edges)
  return {
    nodes: nodes.map((node) => {
      const kind = String(node.data.type || '')
      const subNodes = kind === 'loop' && Array.isArray(node.data.nodes) ? node.data.nodes.length : undefined
      return {
        id: node.id,
        type: 'card',
        position: node.position ?? positions.get(node.id) ?? { x: 0, y: 0 },
        data: {
          title: String(node.data.title || getKindText(kind)),
          kind,
          kindText: getKindText(kind),
          summary: summarizeNode(node),
          loopCount: subNodes,
          hasTarget: kind !== 'start',
          sources: sourceHandles(node),
          inputs: portSummary(node).inputs,
          outputs: portSummary(node).outputs
        }
      }
    }),
    edges: edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      sourceHandle: edge.sourceHandle || 'source',
      targetHandle: edge.targetHandle || 'target',
      type: 'smoothstep',
      label: edge.sourceHandle === 'false' ? 'ELSE' : edge.sourceHandle === 'true' ? 'IF' : edge.sourceHandle && edge.sourceHandle !== 'source' ? edge.sourceHandle : undefined
    }))
  }
}

function levelAt(graph: Graph, stack: string[]): { nodes: WorkflowNode[]; edges: WorkflowEdge[]; parentId?: string; missing: boolean; titles: string[] } {
  let nodes = graph.nodes
  let edges = graph.edges
  const titles: string[] = []
  for (const id of stack) {
    const node = nodes.find((item) => item.id === id && item.data.type === 'loop')
    if (!node) return { nodes, edges, parentId: titles.length ? stack[titles.length - 1] : undefined, missing: true, titles }
    titles.push(String(node.data.title || i18n.t('workflow.node.loop')))
    nodes = Array.isArray(node.data.nodes) ? (node.data.nodes as WorkflowNode[]) : []
    edges = Array.isArray(node.data.edges) ? (node.data.edges as WorkflowEdge[]) : []
  }
  return { nodes, edges, parentId: stack.length ? stack[stack.length - 1] : undefined, missing: false, titles }
}

function reaches(edges: WorkflowEdge[], from: string, goal: string): boolean {
  const seen = new Set<string>()
  const queue = [from]
  while (queue.length) {
    const id = queue.shift()
    if (!id || seen.has(id)) continue
    if (id === goal) return true
    seen.add(id)
    for (const edge of edges) if (edge.source === id) queue.push(edge.target)
  }
  return false
}

function connectError(edges: WorkflowEdge[], connection: { source?: string | null; target?: string | null; sourceHandle?: string | null }): string {
  const source = connection.source || ''
  const target = connection.target || ''
  if (!source || !target) return ''
  if (source === target) return i18n.t('workflow.err.selfLoop')
  const handle = connection.sourceHandle || 'source'
  if (edges.some((edge) => edge.source === source && edge.target === target && (edge.sourceHandle || 'source') === handle)) return i18n.t('workflow.err.duplicate')
  const incoming = edges.filter((edge) => edge.target === target)
  if (incoming.length && incoming.some((edge) => edge.source !== source)) return i18n.t('workflow.err.merge')
  if (reaches(edges, target, source)) return i18n.t('workflow.err.cycle')
  return ''
}

function ancestors(id: string, edges: WorkflowEdge[]): Set<string> {
  const reverse = new Map<string, string[]>()
  for (const edge of edges) {
    const list = reverse.get(edge.target) ?? []
    list.push(edge.source)
    reverse.set(edge.target, list)
  }
  const found = new Set<string>()
  const queue = [...(reverse.get(id) ?? [])]
  while (queue.length) {
    const current = queue.shift()
    if (!current || found.has(current)) continue
    found.add(current)
    queue.push(...(reverse.get(current) ?? []))
  }
  return found
}

function withPoint(data: WorkflowNode['data'], key: 'x' | 'y', value: string): WorkflowNode['data'] {
  const next = { ...data }
  if (!value.trim()) delete next[key]
  else next[key] = value.trim()
  return next
}

function defaultData(type: string): WorkflowNode['data'] {
  const title = getKindText(type)
  if (type === 'goto') return { type, title, url: 'https://' }
  if (type === 'upload') return { type, title, locator: {}, paths: [] }
  if (type === 'click' || type === 'select') return { type, title, locator: {} }
  if (type === 'fill') return { type, title, entry: 'type', text: '', locator: {} }
  if (type === 'press') return { type, title, shortcut: 'Enter' }
  if (type === 'scroll') return { type, title, direction: 'down' }
  if (type === 'swipe') return { type, title, direction: 'down' }
  if (type === 'stroke') return { type, title, locator: {}, path: 'M 100 100 C 160 60 220 60 280 100', viewBox: [640, 480] }
  if (type === 'handoff') return { type, title, message: '' }
  if (type === 'captcha') return { type, title, engine: 'auto', retries: '2' }
  if (type === 'wait') return { type, title, state: 'appear', timeout: '10', locator: {} }
  if (type === 'download') return { type, title, locator: {}, savePath: '' }
  if (type === 'script') return { type, title, source: 'return {}' }
  if (type === 'code') return { type, title, code: 'return {}' }
  if (type === 'cdp') return { type, title, method: '', params: {} }
  if (type === 'http-request') return { type, title, method: 'GET', url: 'https://' }
  if (type === 'extract') return { type, title, pattern: '', variable_selector: ['sys', 'url'] }
  if (type === 'export') return { type, title, filename: i18n.t('workflow.defaults.exportFile'), headers: [], rows_selector: ['sys', 'url'] }
  if (type === 'if-else') {
    return {
      type,
      title,
      cases: [{ case_id: 'true', conditions: [{ comparison_operator: 'not empty', variable_selector: ['sys', 'url'] }] }]
    }
  }
  if (type === 'loop') {
    return {
      type,
      title,
      mode: 'until',
      max: 40,
      until: { comparison_operator: 'not empty', variable_selector: ['loop', 'index'] },
      nodes: [{ id: nodeId(), position: { x: 0, y: 0 }, data: { type: 'code', title: i18n.t('workflow.defaults.loopBody'), code: 'return {}' } }],
      edges: []
    }
  }
  if (type === 'end') return { type, title, outputs: [] }
  return { type, title }
}

function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) return []
  return value.filter((item) => item && typeof item === 'object') as Record<string, unknown>[]
}

function selectorText(selector: unknown): string[] {
  if (!Array.isArray(selector) || !selector.length) return []
  return [selector.map((item) => String(item)).join(' / ')]
}

function outputFields(node: WorkflowNode): string[] {
  const type = node.data.type
  if (type === 'http-request') return ['status_code', 'body', 'json']
  if (type === 'extract') return ['value', 'matches']
  if (type === 'export') return ['path']
  if (type === 'loop') return ['output', 'index']
  if (type === 'captcha') return ['solved', 'attempts']
  if (type === 'download') return ['path', 'kind', 'bytes']
  if (type === 'code' || type === 'script') {
    const outputs = node.data.outputs
    if (outputs && typeof outputs === 'object' && !Array.isArray(outputs)) return Object.keys(outputs)
  }
  return []
}

function portSummary(node: WorkflowNode): { inputs: string[]; outputs: string[] } {
  const type = node.data.type
  if (type === 'start') return { inputs: records(node.data.variables).map((item) => String(item.variable || '')).filter(Boolean), outputs: [] }
  if (type === 'end') return { inputs: [], outputs: records(node.data.outputs).map((item) => String(item.variable || '')).filter(Boolean) }
  if (type === 'code' || type === 'script') return { inputs: records(node.data.variables).map((item) => String(item.variable || '')).filter(Boolean), outputs: outputFields(node) }
  if (type === 'http-request') return { inputs: [], outputs: ['status_code', 'body', 'json'] }
  if (type === 'captcha') return { inputs: [], outputs: ['solved', 'attempts'] }
  if (type === 'download') return { inputs: [], outputs: ['path', 'kind', 'bytes'] }
  if (type === 'extract') return { inputs: selectorText(node.data.variable_selector), outputs: ['value', 'matches'] }
  if (type === 'export') return { inputs: selectorText(Array.isArray(node.data.data_selector) ? node.data.data_selector : node.data.rows_selector), outputs: ['path'] }
  if (type === 'loop') {
    const until = node.data.until && typeof node.data.until === 'object' ? (node.data.until as { variable_selector?: unknown }).variable_selector : []
    return { inputs: selectorText(node.data.mode === 'list' ? node.data.items_selector : until), outputs: ['output', 'index'] }
  }
  return { inputs: [], outputs: [] }
}

function startVariables(graph: Graph): Record<string, unknown>[] {
  const start = graph.nodes.find((node) => node.data.type === 'start')
  return records(start?.data.variables)
}

function producersFor(graph: Graph, stack: string[], nodeId: string): WorkflowNode[] {
  const level = levelAt(graph, stack)
  const found = level.nodes.filter((node) => ancestors(nodeId, level.edges).has(node.id) && node.data.type !== 'start')
  let nodes = graph.nodes
  let edges = graph.edges
  for (const loopId of stack) {
    const prior = ancestors(loopId, edges)
    for (const node of nodes) if (prior.has(node.id) && node.data.type !== 'start') found.push(node)
    const loop = nodes.find((node) => node.id === loopId && node.data.type === 'loop')
    if (!loop) break
    nodes = Array.isArray(loop.data.nodes) ? (loop.data.nodes as WorkflowNode[]) : []
    edges = Array.isArray(loop.data.edges) ? (loop.data.edges as WorkflowEdge[]) : []
  }
  return found
}

function choiceList(graph: Graph, stack: string[], nodeId: string, insideLoop: boolean): Choice[] {
  const list: Choice[] = [
    { key: selectorKey(['sys', 'url']), label: i18n.t('workflow.sel.url'), selector: ['sys', 'url'] },
    { key: selectorKey(['sys', 'title']), label: i18n.t('workflow.sel.title'), selector: ['sys', 'title'] },
    { key: selectorKey(['sys', 'tabId']), label: i18n.t('workflow.sel.tabId'), selector: ['sys', 'tabId'] },
    { key: selectorKey(['sys', 'env']), label: i18n.t('workflow.sel.env'), selector: ['sys', 'env'] }
  ]
  if (insideLoop) {
    list.push({ key: selectorKey(['loop', 'index']), label: i18n.t('workflow.sel.loopIndex'), selector: ['loop', 'index'] })
    list.push({ key: selectorKey(['loop', 'item']), label: i18n.t('workflow.sel.loopItem'), selector: ['loop', 'item'] })
  }
  for (const item of startVariables(graph)) {
    const variable = String(item.variable || '')
    if (!variable) continue
    list.push({ key: selectorKey(['input', variable]), label: i18n.t('workflow.sel.param', { name: String(item.label || variable) }), selector: ['input', variable] })
  }
  for (const node of producersFor(graph, stack, nodeId)) {
    for (const field of outputFields(node)) {
      list.push({
        key: selectorKey([node.id, field]),
        label: `${String(node.data.title || node.id)} / ${field}`,
        selector: [node.id, field]
      })
    }
  }
  const self = levelAt(graph, stack).nodes.find((node) => node.id === nodeId)
  if (self?.data.type === 'loop' && Array.isArray(self.data.nodes)) {
    for (const inner of self.data.nodes as WorkflowNode[]) {
      for (const field of outputFields(inner)) {
        list.push({
          key: selectorKey([inner.id, field]),
          label: `${String(inner.data.title || inner.id)} / ${field}`,
          selector: [inner.id, field]
        })
      }
    }
  }
  return list
}

type NodeVisual = { accent: string; Icon: ComponentType<{ className?: string }> }

const NODE_VISUALS: Record<string, NodeVisual> = {
  start: { accent: '#059669', Icon: Play },
  end: { accent: '#64748b', Icon: Flag },
  'if-else': { accent: '#7c3aed', Icon: GitBranch },
  loop: { accent: '#7c3aed', Icon: Repeat },
  goto: { accent: '#2563eb', Icon: Globe },
  wait: { accent: '#2563eb', Icon: Clock3 },
  scroll: { accent: '#2563eb', Icon: ArrowDownUp },
  swipe: { accent: '#2563eb', Icon: ArrowDownUp },
  click: { accent: '#0d9488', Icon: MousePointerClick },
  fill: { accent: '#0d9488', Icon: TextCursorInput },
  select: { accent: '#0d9488', Icon: ListChecks },
  press: { accent: '#0d9488', Icon: Keyboard },
  stroke: { accent: '#0d9488', Icon: PenTool },
  upload: { accent: '#0d9488', Icon: Upload },
  download: { accent: '#0d9488', Icon: FileDown },
  handoff: { accent: '#d97706', Icon: Hand },
  captcha: { accent: '#d97706', Icon: ShieldCheck },
  script: { accent: '#4f46e5', Icon: Code2 },
  code: { accent: '#4f46e5', Icon: Braces },
  cdp: { accent: '#4f46e5', Icon: Cpu },
  'http-request': { accent: '#4f46e5', Icon: Send },
  extract: { accent: '#4f46e5', Icon: ScanSearch },
  export: { accent: '#4f46e5', Icon: FileOutput }
}

function visualFor(kind: string): NodeVisual {
  return NODE_VISUALS[kind] ?? { accent: '#2563eb', Icon: Sparkles }
}

function CardNode({ data, selected }: NodeProps<FlowNode>) {
  const { accent, Icon } = visualFor(data.kind)
  const hasDetails = Boolean(data.summary) || data.inputs.length > 0 || data.outputs.length > 0 || data.kind === 'loop'
  return (
    <div
      className={cn(
        'w-52 rounded-xl border bg-bp-surface text-foreground transition-all',
        data.running
          ? 'border-bp-agent ring-3 ring-bp-agent/35'
          : selected
            ? 'border-bp-agent ring-3 ring-bp-agent/25'
            : 'border-border hover:border-muted-foreground/40'
      )}
    >
      {data.hasTarget && (
        <Handle
          type="target"
          position={Position.Left}
          id="target"
          className="!size-2.5 !border-2 !border-bp-surface !bg-muted-foreground"
        />
      )}
      <div className={cn('flex items-center gap-2 px-2.5 py-2', hasDetails && 'border-b border-border/65')}>
        <span
          className="grid size-6 shrink-0 place-items-center rounded-lg"
          style={{ backgroundColor: `${accent}1c`, color: accent }}
        >
          <Icon className="size-3.5" />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-xs font-semibold text-foreground" title={data.title}>
            {data.title}
          </div>
          <div className="truncate text-[10px] font-medium" style={{ color: accent }}>
            {data.kindText}
          </div>
        </div>
        {data.running && (
          <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-bp-agent/15 px-1.5 py-0.5 text-[10px] font-medium text-bp-agent">
            <span className="bp-pulse size-1.5 rounded-full bg-bp-agent" />
            {i18n.t('workflow.run.runningBadge')}
          </span>
        )}
        {data.kind === 'loop' && data.loopCount !== undefined && (
          <span className="shrink-0 rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
            {data.loopCount}
          </span>
        )}
      </div>

      {hasDetails && (
        <div className="grid gap-1 px-2.5 py-2">
          {data.summary && (
            <div className="truncate rounded-md bg-bp-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground" title={data.summary}>
              {data.summary}
            </div>
          )}
          {data.inputs.length > 0 && (
            <div className="truncate text-[10px] text-muted-foreground" title={data.inputs.join('、')}>
              <span className="font-medium text-foreground/75">{i18n.t('workflow.port.input')}:</span> {data.inputs.join(', ')}
            </div>
          )}
          {data.outputs.length > 0 && (
            <div className="truncate text-[10px] text-muted-foreground" title={data.outputs.join('、')}>
              <span className="font-medium text-bp-agent">{i18n.t('workflow.port.output')}:</span> {data.outputs.join(', ')}
            </div>
          )}
          {data.kind === 'loop' && (
            <div className="text-[10px] text-muted-foreground/85">{i18n.t('workflow.port.doubleClick')}</div>
          )}
        </div>
      )}

      {data.sources.length === 1 && (
        <Handle
          type="source"
          position={Position.Right}
          id={data.sources[0].id}
          className="!size-2.5 !border-2 !border-bp-surface"
          style={{ backgroundColor: accent }}
        />
      )}
      {data.sources.length > 1 && (
        <div className="divide-y divide-border/60 border-t border-border/65 bg-bp-canvas/50 rounded-b-xl">
          {data.sources.map((source) => (
            <div key={source.id} className="relative flex h-7 items-center justify-end pr-4 font-mono text-[10px] font-semibold text-muted-foreground">
              {source.label}
              <Handle
                type="source"
                position={Position.Right}
                id={source.id}
                className="!size-2.5 !border-2 !border-bp-surface"
                style={{ backgroundColor: source.id === 'false' ? '#94a3b8' : accent }}
              />
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

const nodeTypes = { card: CardNode }

function TextField({ label, value, multiline, onCommit }: { label: string; value: string; multiline?: boolean; onCommit: (value: string) => void }) {
  const [text, setText] = useState(value)
  const [source, setSource] = useState(value)
  if (source !== value) {
    setSource(value)
    setText(value)
  }
  const commit = () => {
    if (text !== value) onCommit(text)
  }
  return (
    <Label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      {multiline ? (
        <Textarea value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} />
      ) : (
        <Input value={text} onChange={(event) => setText(event.target.value)} onBlur={commit} />
      )}
    </Label>
  )
}

function selectorKey(selector: unknown): string {
  return Array.isArray(selector) ? selector.map((item) => String(item)).join('\u0000') : ''
}

function SelectorField({ label, value, choices, onChange }: { label: string; value: unknown; choices: Choice[]; onChange: (selector: string[]) => void }) {
  const selected = selectorKey(value)
  const known = choices.some((choice) => choice.key === selected)
  return (
    <Label className="grid gap-1 text-xs text-muted-foreground">
      {label}
      <Select
        value={selected || '__empty'}
        onValueChange={(key) => {
          if (key === '__empty') return
          const choice = choices.find((item) => item.key === key)
          if (choice) onChange(choice.selector)
        }}
      >
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {!selected && <SelectItem value="__empty">{i18n.t('workflow.port.pick')}</SelectItem>}
          {!known && selected && <SelectItem value={selected}>{Array.isArray(value) ? value.map((item) => String(item)).join(' / ') : i18n.t('workflow.sel.variable')}</SelectItem>}
          {choices.map((choice) => <SelectItem key={choice.key} value={choice.key}>{choice.label}</SelectItem>)}
        </SelectContent>
      </Select>
    </Label>
  )
}

function shownType(type: unknown): string {
  if (type === 'number' || type === 'time' || type === 'time-range' || type === 'select' || type === 'checkbox' || type === 'text-input') return type
  return 'text-input'
}

function StartInputs({ variables, onChange }: { variables: Record<string, unknown>[]; onChange: (variables: Record<string, unknown>[]) => void }) {
  return (
    <div className="grid gap-2">
      <div className="text-xs">{i18n.t('workflow.port.input')}</div>
      {variables.map((item, index) => (
        <div key={String(item.variable || item.label || i18n.t('workflow.defaults.param'))} className="grid gap-2 rounded-lg border p-2">
          <TextField label={i18n.t('workflow.field.paramName')} value={String(item.variable || '')} onCommit={(variable) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, variable } : candidate))} />
          <TextField label={i18n.t('workflow.field.displayName')} value={String(item.label || '')} onCommit={(label) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, label } : candidate))} />
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('workflow.field.type')}
            <Select value={shownType(item.type)} onValueChange={(type) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, type } : candidate))}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="text-input">{i18n.t('workflow.field.text')}</SelectItem>
                <SelectItem value="number">{i18n.t('workflow.field.number')}</SelectItem>
                <SelectItem value="time">{i18n.t('workflow.field.time')}</SelectItem>
                <SelectItem value="time-range">{i18n.t('workflow.field.timeRange')}</SelectItem>
                <SelectItem value="select">{i18n.t('workflow.field.single')}</SelectItem>
                <SelectItem value="checkbox">{i18n.t('workflow.field.multi')}</SelectItem>
              </SelectContent>
            </Select>
          </Label>
          {(item.type === 'select' || item.type === 'checkbox') && (
            <TextField
              label={i18n.t('workflow.field.options')}
              value={Array.isArray(item.options) ? item.options.join('，') : ''}
              onCommit={(text) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, options: text.split(/[,，]/).map((part) => part.trim()).filter(Boolean) } : candidate))}
            />
          )}
          <div className="flex items-center justify-between">
            <span className="text-xs text-muted-foreground">{i18n.t('workflow.field.required')}</span>
            <Switch checked={item.required !== false} onCheckedChange={(required) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, required } : candidate))} />
          </div>
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange(variables.filter((_candidate, cursor) => cursor !== index))}>{i18n.t('workflow.field.remove')}</Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...variables, { variable: `${i18n.t('workflow.defaults.param')}${variables.length + 1}`, label: `${i18n.t('workflow.defaults.param')}${variables.length + 1}`, type: 'text-input', required: true }])}>{i18n.t('workflow.field.addParam')}</Button>
    </div>
  )
}

function EndOutputs({ outputs, choices, onChange }: { outputs: Record<string, unknown>[]; choices: Choice[]; onChange: (outputs: Record<string, unknown>[]) => void }) {
  return (
    <div className="grid gap-2">
      <div className="text-xs">{i18n.t('workflow.port.output')}</div>
      {outputs.map((item, index) => (
        <div key={String(item.variable || i18n.t('workflow.defaults.result'))} className="grid gap-2 rounded-lg border p-2">
          <TextField label={i18n.t('workflow.field.name')} value={String(item.variable || '')} onCommit={(variable) => onChange(outputs.map((candidate, cursor) => cursor === index ? { ...candidate, variable } : candidate))} />
          <SelectorField label={i18n.t('workflow.field.value')} value={item.value_selector} choices={choices} onChange={(value_selector) => onChange(outputs.map((candidate, cursor) => cursor === index ? { ...candidate, value_selector } : candidate))} />
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange(outputs.filter((_candidate, cursor) => cursor !== index))}>{i18n.t('workflow.field.remove')}</Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...outputs, { variable: `${i18n.t('workflow.defaults.result')}${outputs.length + 1}`, value_selector: ['sys', 'url'] }])}>{i18n.t('workflow.field.addOutput')}</Button>
    </div>
  )
}

function CodePorts({
  variables,
  outputs,
  choices,
  onChange
}: {
  variables: Record<string, unknown>[]
  outputs: Record<string, { type?: string }>
  choices: Choice[]
  onChange: (variables: Record<string, unknown>[], outputs: Record<string, { type?: string }>) => void
}) {
  const names = Object.keys(outputs)
  return (
    <div className="grid gap-2">
      <div className="text-xs">{i18n.t('workflow.port.input')}</div>
      {variables.map((item, index) => (
        <div key={String(item.variable || i18n.t('workflow.defaults.input'))} className="grid gap-2 rounded-lg border p-2">
          <TextField label={i18n.t('workflow.field.name')} value={String(item.variable || '')} onCommit={(variable) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, variable } : candidate), outputs)} />
          <SelectorField label={i18n.t('workflow.field.value')} value={item.value_selector} choices={choices} onChange={(value_selector) => onChange(variables.map((candidate, cursor) => cursor === index ? { ...candidate, value_selector } : candidate), outputs)} />
          <Button type="button" variant="ghost" size="xs" onClick={() => onChange(variables.filter((_candidate, cursor) => cursor !== index), outputs)}>{i18n.t('workflow.field.remove')}</Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange([...variables, { variable: `${i18n.t('workflow.defaults.input')}${variables.length + 1}`, value_selector: ['sys', 'url'] }], outputs)}>{i18n.t('workflow.field.addParam')}</Button>
      <div className="text-xs">{i18n.t('workflow.port.output')}</div>
      {names.map((name) => (
        <div key={name} className="grid gap-2 rounded-lg border p-2">
          <TextField
            label={i18n.t('workflow.field.name')}
            value={name}
            onCommit={(next) => {
              if (!next || next === name) return
              const renamed: Record<string, { type?: string }> = {}
              for (const [key, value] of Object.entries(outputs)) renamed[key === name ? next : key] = value
              onChange(variables, renamed)
            }}
          />
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('workflow.field.type')}
            <Select
              value={outputs[name]?.type || 'string'}
              onValueChange={(type) => onChange(variables, { ...outputs, [name]: { ...outputs[name], type } })}
            >
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="string">{i18n.t('workflow.field.text')}</SelectItem>
                <SelectItem value="number">{i18n.t('workflow.field.number')}</SelectItem>
                <SelectItem value="boolean">{i18n.t('workflow.field.boolean')}</SelectItem>
                <SelectItem value="object">{i18n.t('workflow.field.object')}</SelectItem>
                <SelectItem value="array">{i18n.t('workflow.field.array')}</SelectItem>
              </SelectContent>
            </Select>
          </Label>
          <Button
            type="button"
            variant="ghost"
            size="xs"
            onClick={() => {
              const next = { ...outputs }
              delete next[name]
              onChange(variables, next)
            }}
          >
            {i18n.t('workflow.field.remove')}
          </Button>
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" onClick={() => onChange(variables, { ...outputs, [`${i18n.t('workflow.port.outputNamed')}${names.length + 1}`]: { type: 'string' } })}>{i18n.t('workflow.field.addOutput')}</Button>
    </div>
  )
}

function showFor(node: WorkflowNode, types: string[], view: ReactNode): ReactNode {
  if (!types.includes(node.data.type)) return null
  return view
}

function ExportSelectors({ node, choices, patch }: { node: WorkflowNode; choices: Choice[]; patch: (data: WorkflowNode['data']) => void }) {
  if (node.data.type !== 'export') return null
  if (Array.isArray(node.data.rows_selector) && !Array.isArray(node.data.data_selector)) {
    return (
      <>
        <SelectorField label={i18n.t('workflow.field.headers')} value={node.data.headers_selector} choices={choices} onChange={(headers_selector) => patch({ ...node.data, headers_selector })} />
        <SelectorField label={i18n.t('workflow.field.rows')} value={node.data.rows_selector} choices={choices} onChange={(rows_selector) => patch({ ...node.data, rows_selector })} />
      </>
    )
  }
  return <SelectorField label={i18n.t('workflow.port.input')} value={node.data.data_selector} choices={choices} onChange={(data_selector) => patch({ ...node.data, data_selector })} />
}

function LoopSelectors({ node, choices, until, patch }: { node: WorkflowNode; choices: Choice[]; until: Record<string, unknown>; patch: (data: WorkflowNode['data']) => void }) {
  if (node.data.type !== 'loop') return null
  const keepGoing = (
    <Label className="grid gap-1 text-xs text-muted-foreground">
      {i18n.t('workflow.loop.onFail')}
      <Select value={String(node.data.continueOnError === 'true' ? 'true' : 'false')} onValueChange={(continueOnError) => patch({ ...node.data, continueOnError })}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="false">{i18n.t('workflow.loop.stop')}</SelectItem>
          <SelectItem value="true">{i18n.t('workflow.loop.keepGoing')}</SelectItem>
        </SelectContent>
      </Select>
    </Label>
  )
  if (node.data.mode === 'list') {
    return (
      <>
        <SelectorField label={i18n.t('workflow.port.input')} value={node.data.items_selector} choices={choices} onChange={(items_selector) => patch({ ...node.data, items_selector })} />
        {keepGoing}
      </>
    )
  }
  const untilOp = String(until.comparison_operator || 'not empty')
  return (
    <>
      <SelectorField label={i18n.t('workflow.field.until')} value={until.variable_selector} choices={choices} onChange={(variable_selector) => patch({ ...node.data, until: { ...until, variable_selector } })} />
      <Select value={untilOp} onValueChange={(comparison_operator) => patch({ ...node.data, until: { ...until, comparison_operator } })}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {getOperators().filter((item) => item.id !== 'locator').map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {(untilOp === 'contains' || untilOp === 'is') && (
        <TextField label={i18n.t('workflow.field.compare')} value={String(until.value || '')} onCommit={(value) => patch({ ...node.data, until: { ...until, value } })} />
      )}
      {keepGoing}
    </>
  )
}

function FillFields({ node, patch }: { node: WorkflowNode; patch: (data: WorkflowNode['data']) => void }) {
  if (node.data.type !== 'fill') return null
  return (
    <>
      <Label className="grid gap-1 text-xs text-muted-foreground">
        {i18n.t('workflow.field.writeMode')}
        <Select value={node.data.entry === 'paste' ? 'paste' : 'type'} onValueChange={(entry) => patch({ ...node.data, entry })}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            <SelectItem value="type">{i18n.t('workflow.field.typeChar')}</SelectItem>
            <SelectItem value="paste">{i18n.t('workflow.field.paste')}</SelectItem>
          </SelectContent>
        </Select>
      </Label>
      <TextField label={i18n.t('workflow.field.content')} value={String(node.data.text || '')} onCommit={(text) => patch({ ...node.data, text })} />
    </>
  )
}

function DirectionField({ node, patch }: { node: WorkflowNode; patch: (data: WorkflowNode['data']) => void }) {
  if (node.data.type !== 'scroll' && node.data.type !== 'swipe') return null
  return (
    <Label className="grid gap-1 text-xs text-muted-foreground">
      {i18n.t('workflow.field.direction')}
      <Select value={String(node.data.direction || 'down')} onValueChange={(direction) => patch({ ...node.data, direction })}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          <SelectItem value="up">{i18n.t('workflow.field.up')}</SelectItem>
          <SelectItem value="down">{i18n.t('workflow.field.down')}</SelectItem>
          {node.data.type === 'swipe' && <SelectItem value="left">{i18n.t('workflow.field.left')}</SelectItem>}
          {node.data.type === 'swipe' && <SelectItem value="right">{i18n.t('workflow.field.right')}</SelectItem>}
        </SelectContent>
      </Select>
    </Label>
  )
}

function StrokeFields({ node, patch }: { node: WorkflowNode; patch: (data: WorkflowNode['data']) => void }) {
  if (node.data.type !== 'stroke') return null
  const viewBox = Array.isArray(node.data.viewBox) ? node.data.viewBox as unknown[] : [640, 480]
  const setBox = (index: number, value: string): void => {
    const next = [Number(viewBox[0] ?? 0), Number(viewBox[1] ?? 0)]
    next[index] = Math.max(1, Number(value) || 1)
    patch({ ...node.data, viewBox: next })
  }
  return (
    <>
      <TextField label={i18n.t('workflow.field.path')} multiline value={String(node.data.path || '')} onCommit={(path) => patch({ ...node.data, path })} />
      <div className="grid grid-cols-2 gap-2">
        <TextField label={i18n.t('workflow.field.canvasWidth')} value={String(viewBox[0] ?? '')} onCommit={(value) => setBox(0, value)} />
        <TextField label={i18n.t('workflow.field.canvasHeight')} value={String(viewBox[1] ?? '')} onCommit={(value) => setBox(1, value)} />
      </div>
    </>
  )
}

function LocatorFields({ node, locator, patch }: { node: WorkflowNode; locator: Record<string, unknown> | null; patch: (data: WorkflowNode['data']) => void }) {
  if (!locator) return null
  const roleDisplay = [locator.role, locator.name].map((part) => String(part || '').trim()).filter(Boolean).join(' ')
  return (
    <div className="grid gap-2">
      {(['xpath', 'selector', 'text'] as const).map((key) => (
        <TextField
          key={key}
          label={key === 'selector' ? 'CSS' : key === 'xpath' ? 'XPath' : i18n.t('workflow.field.text')}
          value={String(locator[key] || '')}
          onCommit={(value) => {
            const next = { ...locator, [key]: value }
            delete next.role
            delete next.name
            if (key === 'text') {
              delete next.xpath
              delete next.selector
            }
            for (const name of Object.keys(next)) if (!String(next[name] || '').trim()) delete next[name]
            patch({ ...node.data, locator: next })
          }}
        />
      ))}
      <TextField
        label={i18n.t('workflow.field.roleName')}
        value={roleDisplay}
        onCommit={(value) => {
          const trimmed = value.trim()
          const spaceAt = trimmed.indexOf(' ')
          const role = spaceAt > 0 ? trimmed.slice(0, spaceAt).trim() : trimmed
          const roleName = spaceAt > 0 ? trimmed.slice(spaceAt + 1).trim() : ''
          const next: Record<string, unknown> = { ...locator }
          delete next.xpath
          delete next.selector
          delete next.text
          delete next.role
          delete next.name
          if (role) next.role = role
          if (roleName) next.name = roleName
          for (const name of Object.keys(next)) if (!String(next[name] || '').trim()) delete next[name]
          patch({ ...node.data, locator: next })
        }}
      />
    </div>
  )
}

function ConditionEditor({
  condition,
  caseId,
  choices,
  onChange
}: {
  condition: Record<string, unknown>
  conditionIndex?: number
  caseId: string
  choices: Choice[]
  onChange: (condition: Record<string, unknown>) => void
}) {
  const operator = String(condition.comparison_operator || 'not empty')
  const selected = selectorKey(condition.variable_selector)
  const known = choices.some((choice) => choice.key === selected)
  const condLoc = (condition.locator && typeof condition.locator === 'object' ? condition.locator : {}) as Record<string, unknown>
  return (
    <div key={`${caseId}-${operator}-${selected}`} className="grid gap-2">
      {operator !== 'locator' && (
        <Select
          value={selected || '__empty'}
          onValueChange={(key) => {
            if (key === '__empty') return
            const choice = choices.find((item) => item.key === key)
            if (!choice) return
            onChange({ ...condition, variable_selector: choice.selector })
          }}
        >
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {!selected && <SelectItem value="__empty">{i18n.t('workflow.port.pick')}</SelectItem>}
            {!known && selected && <SelectItem value={selected}>{Array.isArray(condition.variable_selector) ? condition.variable_selector.join(' / ') : i18n.t('workflow.sel.variable')}</SelectItem>}
            {choices.map((choice) => <SelectItem key={choice.key} value={choice.key}>{choice.label}</SelectItem>)}
          </SelectContent>
        </Select>
      )}
      <Select value={operator} onValueChange={(comparison_operator) => onChange({ ...condition, comparison_operator })}>
        <SelectTrigger><SelectValue /></SelectTrigger>
        <SelectContent>
          {getOperators().map((item) => <SelectItem key={item.id} value={item.id}>{item.label}</SelectItem>)}
        </SelectContent>
      </Select>
      {operator === 'locator' && (
        <div className="grid gap-1.5">
          <TextField label="CSS" value={String(condLoc.selector || '')} onCommit={(selector) => onChange({ ...condition, locator: { ...condLoc, selector } })} />
          <TextField label={i18n.t('workflow.field.text')} value={String(condLoc.text || '')} onCommit={(text) => onChange({ ...condition, locator: { ...condLoc, text } })} />
        </div>
      )}
      {(operator === 'contains' || operator === 'is') && (
        <TextField label={i18n.t('workflow.field.compare')} value={String(condition.value || '')} onCommit={(value) => onChange({ ...condition, value })} />
      )}
    </div>
  )
}

function CaseFields({
  node,
  cases,
  edges,
  choices,
  patch
}: {
  node: WorkflowNode
  cases: Record<string, unknown>[]
  edges: WorkflowEdge[]
  choices: Choice[]
  patch: (data: WorkflowNode['data'], removeEdges?: string[]) => void
}) {
  if (node.data.type !== 'if-else') return null
  return (
    <div className="grid gap-2">
      {cases.map((item, index) => {
        const caseId = String(item.case_id || '')
        const conditions = Array.isArray(item.conditions) ? item.conditions.filter((condition) => condition && typeof condition === 'object') as Record<string, unknown>[] : []
        return (
          <div key={caseId || 'branch'} className="grid gap-2 rounded-lg border p-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs">{index === 0 ? 'IF' : 'ELIF'}</span>
              <Button
                type="button"
                variant="ghost"
                size="xs"
                disabled={cases.length <= 1}
                onClick={() => {
                  if (cases.length <= 1) return
                  const next = cases.filter((candidate) => candidate !== item)
                  const dropped = edges.filter((edge) => edge.source === node.id && (edge.sourceHandle || 'source') === caseId).map((edge) => edge.id)
                  patch({ ...node.data, cases: next }, dropped)
                }}
              >
                {i18n.t('workflow.field.remove')}
              </Button>
            </div>
            {conditions.map((condition, conditionIndex) => (
              <ConditionEditor
                key={`${caseId}-${selectorKey(condition.variable_selector)}-${String(condition.comparison_operator || '')}`}
                condition={condition}
                conditionIndex={conditionIndex}
                caseId={caseId}
                choices={choices}
                onChange={(next) => {
                  const replaced = conditions.map((candidate, cursor) => cursor === conditionIndex ? next : candidate)
                  patch({ ...node.data, cases: cases.map((candidate) => candidate === item ? { ...item, conditions: replaced } : candidate) })
                }}
              />
            ))}
          </div>
        )
      })}
      <Button
        type="button"
        variant="outline"
        size="sm"
        onClick={() => {
          const caseId = `case-${crypto.randomUUID().slice(0, 8)}`
          patch({
            ...node.data,
            cases: [...cases, { case_id: caseId, conditions: [{ comparison_operator: 'not empty', variable_selector: ['sys', 'url'] }] }]
          })
        }}
      >
        {i18n.t('workflow.add.branch')}
      </Button>
      <p className="text-xs text-muted-foreground">{i18n.t('workflow.hint.elseBranch')}</p>
    </div>
  )
}

function readNodeBits(node: WorkflowNode): {
  cases: Record<string, unknown>[]
  locator: Record<string, unknown> | null
  codeOutputs: Record<string, { type?: string }>
  until: Record<string, unknown>
} {
  const cases = Array.isArray(node.data.cases) ? node.data.cases.filter((item) => item && typeof item === 'object') as Record<string, unknown>[] : []
  const locator = node.data.locator && typeof node.data.locator === 'object' ? node.data.locator as Record<string, unknown> : null
  const outputs = node.data.outputs
  const codeOutputs = outputs && typeof outputs === 'object' && !Array.isArray(outputs) ? outputs as Record<string, { type?: string }> : {}
  const until = node.data.until && typeof node.data.until === 'object' ? node.data.until as Record<string, unknown> : {}
  return { cases, locator, codeOutputs, until }
}

function RemoveNode({ node, onRemove }: { node: WorkflowNode; onRemove: () => void }) {
  if (node.data.type === 'start') return null
  return <Button type="button" variant="destructive" size="sm" onClick={onRemove}>{i18n.t('workflow.btn.deleteNode')}</Button>
}

function NextLink({
  sources,
  handle,
  addType,
  onPick,
  onAddType,
  onAdd
}: {
  sources: { id: string; label?: string }[]
  handle: string
  addType: string
  onPick: (handle: string) => void
  onAddType: (type: string) => void
  onAdd: (type: string, handle: string) => void
}) {
  if (sources.length === 0) return null
  return (
    <div className="grid gap-2 border-t pt-3">
      {sources.length > 1 && (
        <Label className="grid gap-1 text-xs text-muted-foreground">
          {i18n.t('workflow.port.from')}
          <Select value={handle} onValueChange={onPick}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>
              {sources.map((source) => <SelectItem key={source.id} value={source.id}>{source.label || i18n.t('workflow.port.output')}</SelectItem>)}
            </SelectContent>
          </Select>
        </Label>
      )}
      <Label className="grid gap-1 text-xs text-muted-foreground">
        {i18n.t('workflow.add.step')}
        <Select value={addType} onValueChange={onAddType}>
          <SelectTrigger><SelectValue /></SelectTrigger>
          <SelectContent>
            {addable.map((type) => <SelectItem key={type} value={type}>{getKindText(type)}</SelectItem>)}
          </SelectContent>
        </Select>
      </Label>
      <Button type="button" size="sm" onClick={() => onAdd(addType, handle)}>{i18n.t('workflow.add.connect')}</Button>
    </div>
  )
}

type NodePatch = (data: WorkflowNode['data'], removeEdges?: string[]) => void

function chosenHandle(sources: { id: string }[], nodeId: string, picked: { nodeId: string; handle: string } | null): string {
  const fallback = sources[0]?.id || 'source'
  const pickedHandle = picked?.nodeId === nodeId ? picked.handle : ''
  return sources.some((item) => item.id === pickedHandle) ? pickedHandle : fallback
}

function NodeHeading({ node, patch }: { node: WorkflowNode; patch: NodePatch }) {
  return (
    <>
      <div>
        <div className="text-[10px] text-muted-foreground">{getKindText(node.data.type)}</div>
        <div className="truncate text-xs text-muted-foreground">{node.id}</div>
      </div>
      <TextField label={i18n.t('workflow.field.title')} value={String(node.data.title || '')} onCommit={(title) => patch({ ...node.data, title })} />
    </>
  )
}

function NodePorts({
  node,
  choices,
  codeOutputs,
  until,
  patch
}: {
  node: WorkflowNode
  choices: Choice[]
  codeOutputs: Record<string, { type?: string }>
  until: Record<string, unknown>
  patch: NodePatch
}) {
  return (
    <>
      {showFor(node, ['start'], <StartInputs variables={records(node.data.variables)} onChange={(variables) => patch({ ...node.data, variables })} />)}
      {showFor(node, ['code', 'script'], <CodePorts variables={records(node.data.variables)} outputs={codeOutputs} choices={choices} onChange={(variables, outputs) => patch({ ...node.data, variables, outputs })} />)}
      {showFor(node, ['end'], <EndOutputs outputs={records(node.data.outputs)} choices={choices} onChange={(outputs) => patch({ ...node.data, outputs })} />)}
      {showFor(node, ['extract'], <SelectorField label={i18n.t('workflow.port.input')} value={node.data.variable_selector} choices={choices} onChange={(variable_selector) => patch({ ...node.data, variable_selector })} />)}
      <ExportSelectors node={node} choices={choices} patch={patch} />
      <LoopSelectors node={node} choices={choices} until={until} patch={patch} />
      {showFor(node, ['http-request', 'extract', 'export', 'loop', 'captcha', 'download'], <p className="text-xs text-muted-foreground">{i18n.t('workflow.port.output')} {portSummary(node).outputs.join(', ')}</p>)}
    </>
  )
}

function NodePageFields({ node, patch }: { node: WorkflowNode; patch: NodePatch }) {
  const uploadPaths = Array.isArray(node.data.paths) ? (node.data.paths as unknown[]).map(String).join('\n') : ''
  return (
    <>
      {showFor(node, ['goto'], <TextField label={i18n.t('workflow.field.address')} value={String(node.data.url || '')} onCommit={(url) => patch({ ...node.data, url })} />)}
      <FillFields node={node} patch={patch} />
      {showFor(node, ['select'], <TextField label={i18n.t('workflow.field.option')} value={String(node.data.option || '')} onCommit={(option) => patch({ ...node.data, option })} />)}
      {showFor(node, ['upload'], (
        <TextField
          label={i18n.t('workflow.field.filename')}
          multiline
          value={uploadPaths}
          onCommit={(raw) => {
            const paths = raw.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
            patch({ ...node.data, paths })
          }}
        />
      ))}
      {showFor(node, ['download'], <TextField label={i18n.t('workflow.field.filename')} value={String(node.data.savePath || '')} onCommit={(savePath) => patch({ ...node.data, savePath })} />)}
      {showFor(node, ['press'], <TextField label={i18n.t('workflow.field.key')} value={String(node.data.shortcut || '')} onCommit={(shortcut) => patch({ ...node.data, shortcut })} />)}
      <DirectionField node={node} patch={patch} />
      <StrokeFields node={node} patch={patch} />
      {showFor(node, ['captcha'], (
        <>
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('workflow.field.engine')}
            <Select value={String(node.data.engine || 'auto')} onValueChange={(engine) => patch({ ...node.data, engine })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="auto">{i18n.t('workflow.field.auto')}</SelectItem>
                <SelectItem value="cv">{i18n.t('workflow.field.cv')}</SelectItem>
                <SelectItem value="ddddocr">ddddocr</SelectItem>
                <SelectItem value="onnx">{i18n.t('workflow.field.onnx')}</SelectItem>
              </SelectContent>
            </Select>
          </Label>
          <TextField label={i18n.t('workflow.field.retries')} value={String(node.data.retries ?? '2')} onCommit={(retries) => patch({ ...node.data, retries })} />
        </>
      ))}
      {showFor(node, ['wait'], (
        <>
          <Label className="grid gap-1 text-xs text-muted-foreground">
            {i18n.t('workflow.field.waitFor')}
            <Select value={String(node.data.state || 'appear')} onValueChange={(state) => patch({ ...node.data, state })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="appear">{i18n.t('workflow.field.appear')}</SelectItem>
                <SelectItem value="gone">{i18n.t('workflow.field.gone')}</SelectItem>
              </SelectContent>
            </Select>
          </Label>
          <TextField label={i18n.t('workflow.field.timeout')} value={String(node.data.timeout ?? '10')} onCommit={(timeout) => patch({ ...node.data, timeout })} />
        </>
      ))}
      {showFor(node, ['handoff'], <TextField label={i18n.t('workflow.field.message')} value={String(node.data.message || '')} onCommit={(message) => patch({ ...node.data, message })} />)}
    </>
  )
}

function HttpFields({ node, patch }: { node: WorkflowNode; patch: NodePatch }) {
  if (node.data.type !== 'http-request') return null
  return (
    <>
      <TextField label={i18n.t('workflow.field.method')} value={String(node.data.method || 'GET')} onCommit={(method) => patch({ ...node.data, method })} />
      <TextField label={i18n.t('workflow.field.address')} value={String(node.data.url || '')} onCommit={(url) => patch({ ...node.data, url })} />
      <TextField label={i18n.t('workflow.field.body')} multiline value={typeof node.data.body === 'string' ? node.data.body : ''} onCommit={(body) => patch({ ...node.data, body })} />
    </>
  )
}

function NodeCodeFields({ node, patch }: { node: WorkflowNode; patch: NodePatch }) {
  return (
    <>
      <HttpFields node={node} patch={patch} />
      {showFor(node, ['script'], <TextField label={i18n.t('workflow.field.pageScript')} multiline value={String(node.data.source || '')} onCommit={(source) => patch({ ...node.data, source })} />)}
      {showFor(node, ['code'], <TextField label={i18n.t('workflow.field.code')} multiline value={String(node.data.code || '')} onCommit={(code) => patch({ ...node.data, code })} />)}
      {showFor(node, ['cdp'], (
        <>
          <TextField label={i18n.t('workflow.field.method')} value={String(node.data.method || '')} onCommit={(method) => patch({ ...node.data, method })} />
          <TextField
            label={i18n.t('workflow.field.body')}
            multiline
            value={node.data.params && typeof node.data.params === 'object' ? JSON.stringify(node.data.params, null, 2) : '{}'}
            onCommit={(raw) => {
              try {
                const params = raw.trim() ? (JSON.parse(raw) as Record<string, unknown>) : {}
                patch({ ...node.data, params })
              } catch {
                /* 非法 JSON 暂不覆盖 */
              }
            }}
          />
        </>
      ))}
      {showFor(node, ['extract'], <TextField label={i18n.t('workflow.field.regex')} value={String(node.data.pattern || '')} onCommit={(pattern) => patch({ ...node.data, pattern })} />)}
      {showFor(node, ['export'], <TextField label={i18n.t('workflow.field.filename')} value={String(node.data.filename || '')} onCommit={(filename) => patch({ ...node.data, filename })} />)}
      {showFor(node, ['click'], (
        <div className="grid gap-2">
          <TextField label={i18n.t('workflow.field.canvasX')} value={node.data.x == null ? '' : String(node.data.x)} onCommit={(x) => patch(withPoint(node.data, 'x', x))} />
          <TextField label={i18n.t('workflow.field.canvasY')} value={node.data.y == null ? '' : String(node.data.y)} onCommit={(y) => patch(withPoint(node.data, 'y', y))} />
        </div>
      ))}
    </>
  )
}

function NodePanel({
  node,
  graph,
  stack,
  edges,
  insideLoop,
  onChange,
  onRemove,
  onEnter,
  onAdd
}: {
  node: WorkflowNode
  graph: Graph
  stack: string[]
  edges: WorkflowEdge[]
  insideLoop: boolean
  onChange: (node: WorkflowNode, removeEdges?: string[]) => void
  onRemove: () => void
  onEnter: () => void
  onAdd: (type: string, handle: string) => void
}) {
  const sources = sourceHandles(node)
  const [picked, setPicked] = useState<{ nodeId: string; handle: string } | null>(null)
  const handle = chosenHandle(sources, node.id, picked)
  const [addType, setAddType] = useState<string>('goto')
  const choices = useMemo(() => choiceList(graph, stack, node.id, insideLoop), [graph, stack, node.id, insideLoop])
  const patch: NodePatch = (data, removeEdges) => onChange({ ...node, data }, removeEdges)
  const { cases, locator, codeOutputs, until } = readNodeBits(node)

  return (
    <div className="grid gap-3 p-3">
      <NodeHeading node={node} patch={patch} />
      <NodePorts node={node} choices={choices} codeOutputs={codeOutputs} until={until} patch={patch} />
      <NodePageFields node={node} patch={patch} />
      <NodeCodeFields node={node} patch={patch} />
      <LocatorFields node={node} locator={locator} patch={patch} />
      <CaseFields node={node} cases={cases} edges={edges} choices={choices} patch={patch} />
      {showFor(node, ['loop'], <Button type="button" variant="outline" size="sm" onClick={onEnter}>{i18n.t('workflow.port.enterLoop')}</Button>)}
      <NextLink
        sources={sources}
        handle={handle}
        addType={addType}
        onPick={(value) => setPicked({ nodeId: node.id, handle: value })}
        onAddType={setAddType}
        onAdd={onAdd}
      />
      <RemoveNode node={node} onRemove={onRemove} />
    </div>
  )
}

function WorkflowScopeCard({
  workflow,
  state,
  onSave
}: {
  workflow: WorkflowInfo
  state?: UiState
  onSave: (patch: { matches: string[]; targetMode: WorkflowTargetMode }) => Promise<void>
}) {
  const sourceMatches = (workflow.declaredMatches ?? workflow.matches).join('\n')
  const sourceMode: WorkflowTargetMode = workflow.declaredTargetMode || 'auto'
  const [mode, setMode] = useState<WorkflowTargetMode>(sourceMode)
  const [text, setText] = useState(sourceMatches)
  const [savedFlag, setSavedFlag] = useState(false)

  useEffect(() => {
    setMode(sourceMode)
  }, [workflow.id, sourceMode])

  useEffect(() => {
    setText(sourceMatches)
  }, [workflow.id, sourceMatches])

  const openHostPatterns = useMemo(() => {
    const out: string[] = []
    const seen = new Set<string>()
    for (const tab of state?.tabs ?? []) {
      if (tab.kind !== 'page' || !isHttpWebUrl(tab.url)) continue
      try {
        const host = new URL(tab.url).hostname.toLowerCase()
        if (!host) continue
        const clean = host.startsWith('www.') ? host.slice(4) : host
        const pattern =
          clean === 'localhost' || /^\d+\.\d+\.\d+\.\d+$/.test(clean) || !clean.includes('.')
            ? `*://${clean}/*`
            : `*://*.${clean}/*`
        if (!seen.has(pattern)) {
          seen.add(pattern)
          out.push(pattern)
        }
      } catch {
        /* ignore malformed url */
      }
      if (out.length >= 3) break
    }
    return out
  }, [state?.tabs])

  const appendPattern = (pattern: string): void => {
    const lines = text
      .split(/[\r\n,]+/)
      .map((line) => normalizeMatchPattern(line))
      .filter(Boolean)
    if (!lines.includes(pattern)) lines.push(pattern)
    setText(lines.join('\n'))
  }

  return (
    <div className="grid gap-2.5 rounded-xl border border-border/85 bg-bp-canvas/70 p-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <Globe className="size-3.5 text-bp-agent" />
          <span>{i18n.t('workflow.target.scopeTitle')}</span>
        </div>
        {savedFlag && (
          <span className="rounded-full bg-bp-success/15 px-2 py-0.5 text-[10px] font-medium text-bp-success">
            {i18n.t('workflow.target.savedRules')}
          </span>
        )}
      </div>

      <Label className="grid gap-1 text-xs text-muted-foreground">
        {i18n.t('workflow.target.modeLabel')}
        <Select value={mode} onValueChange={(next) => setMode(next as WorkflowTargetMode)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">{i18n.t('workflow.target.modeAuto')}</SelectItem>
            <SelectItem value="active-page">{i18n.t('workflow.target.modeActive')}</SelectItem>
            <SelectItem value="new-tab">{i18n.t('workflow.target.modeNewTab')}</SelectItem>
            <SelectItem value="pure">{i18n.t('workflow.target.modePure')}</SelectItem>
          </SelectContent>
        </Select>
      </Label>

      {mode !== 'pure' && (
        <div className="grid gap-1.5">
          <span className="text-[11px] leading-snug text-muted-foreground">{i18n.t('workflow.target.matchesHint')}</span>
          <Textarea
            rows={3}
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder="<all_urls>&#10;*://*.example.com/*"
            className="font-mono text-[11px]"
          />
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => appendPattern('<all_urls>')}
              className="rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-bp-agent/40 hover:text-foreground"
            >
              {i18n.t('workflow.target.addAllUrls')}
            </button>
            {openHostPatterns.map((pat) => (
              <button
                key={pat}
                type="button"
                onClick={() => appendPattern(pat)}
                className="max-w-44 truncate rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 font-mono text-[10px] text-muted-foreground transition-colors hover:border-bp-agent/40 hover:text-foreground"
                title={pat}
              >
                + {pat.replace(/^\*:\/\//, '').replace(/\/\*$/, '')}
              </button>
            ))}
          </div>
        </div>
      )}

      <Button
        type="button"
        variant="outline"
        size="sm"
        className="h-7 text-xs"
        onClick={() => {
          const parsed =
            mode === 'pure'
              ? []
              : Array.from(
                  new Set(
                    text
                      .split(/[\r\n,]+/)
                      .map((line) => normalizeMatchPattern(line))
                      .filter(Boolean)
                  )
                )
          void onSave({ matches: parsed, targetMode: mode }).then(() => {
            setSavedFlag(true)
            window.setTimeout(() => setSavedFlag(false), 1600)
          })
        }}
      >
        {i18n.t('workflow.target.saveRules')}
      </Button>
    </div>
  )
}

function EditorCanvas({ workflow, state, onBack }: { workflow: WorkflowInfo; state?: UiState; onBack: () => void }) {
  const [stack, setStack] = useState<string[]>([])
  const [selectedId, setSelectedId] = useState('')
  const [trialOpen, setTrialOpen] = useState(false)
  const [error, setError] = useState('')
  const activeRun = state?.activeRuns?.find((run) => run.workflowId === workflow.id)
  const level = useMemo(() => levelAt(workflow.graph, stack), [workflow.graph, stack])
  useEffect(() => {
    if (level.missing && stack.length > 0) setStack([])
  }, [level.missing, stack.length])
  const graphKey = useMemo(() => JSON.stringify([level.nodes, level.edges]), [level.nodes, level.edges])
  const flow = useMemo(() => toFlow(level.nodes, level.edges), [graphKey])
  const [nodes, setNodes] = useState<FlowNode[]>(flow.nodes)
  const [edges, setEdges] = useState<Edge[]>(flow.edges)
  const { fitView } = useReactFlow()
  const stackKey = stack.join('/')
  const nodeCount = level.nodes.length
  const edgeCount = level.edges.length

  useEffect(() => {
    setNodes(flow.nodes)
    setEdges(flow.edges)
  }, [graphKey, flow])

  const displayNodes = useMemo(
    () =>
      nodes.map((node) => ({
        ...node,
        selected: node.id === selectedId,
        data: activeRun?.nodeId === node.id ? { ...node.data, running: true } : node.data
      })),
    [nodes, selectedId, activeRun?.nodeId]
  )

  useEffect(() => {
    const timer = window.setTimeout(() => fitView({ padding: 0.2 }), 30)
    return () => window.clearTimeout(timer)
  }, [workflow.id, stackKey, nodeCount, edgeCount, fitView])

  const save = useCallback(async (patch: Patch) => {
    setError('')
    try {
      await window.browser.updateWorkflow({ workflow: workflow.id, ...patch })
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : i18n.t('workflow.err.saveFailed'))
    }
  }, [workflow.id])

  const onNodesChange = useCallback((changes: NodeChange<FlowNode>[]) => {
    setNodes((current) => applyNodeChanges(changes.filter((change) => change.type !== 'remove'), current))
  }, [])

  const onEdgesChange = useCallback((changes: EdgeChange[]) => {
    setEdges((current) => applyEdgeChanges(changes.filter((change) => change.type !== 'remove'), current))
  }, [])

  const onConnect = useCallback((connection: Connection) => {
    const reason = connectError(level.edges, connection)
    if (reason) {
      setError(reason)
      return
    }
    const source = connection.source || ''
    const target = connection.target || ''
    if (!source || !target) return
    const sourceHandle = connection.sourceHandle || 'source'
    void save({
      edges: [{
        id: `${source}-${sourceHandle}-${target}-target`,
        source,
        target,
        sourceHandle,
        targetHandle: 'target'
      }]
    })
  }, [level.edges, save])

  const selected = level.nodes.find((node) => node.id === selectedId)

  const appendQuickNode = (type: string): void => {
    const outgoing = new Set(level.edges.map((e) => e.source))
    const tail = [...level.nodes]
      .reverse()
      .find((n) => n.data.type !== 'end' && n.data.type !== 'if-else' && !outgoing.has(n.id))
    const tailFlow = tail ? nodes.find((n) => n.id === tail.id) : undefined
    const maxX = nodes.reduce((acc, item) => Math.max(acc, item.position.x), 0)
    const newId = nodeId()
    const created: WorkflowNode & { parent?: string } = {
      id: newId,
      position: tailFlow ? { x: tailFlow.position.x + 272, y: tailFlow.position.y } : { x: nodes.length ? maxX + 272 : 0, y: 0 },
      data: defaultData(type),
      parent: level.parentId
    }
    const nextEdges: WorkflowEdge[] = tail
      ? [
          {
            id: `${tail.id}-source-${newId}-target`,
            source: tail.id,
            target: newId,
            sourceHandle: 'source',
            targetHandle: 'target'
          }
        ]
      : []
    setSelectedId(newId)
    void save({ nodes: [created], ...(nextEdges.length ? { edges: nextEdges } : {}) })
  }

  return (
    <section className="flex h-full min-h-0 flex-col gap-2.5">
      <div className="flex flex-wrap items-center gap-1.5 rounded-xl border border-border bg-bp-surface px-3 py-2">
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onBack}>
          <ArrowLeft className="size-3.5" />
          {i18n.t('workflow.btn.close')}
        </Button>
        <span className="h-4 w-px bg-border" />
        <button
          type="button"
          className={`max-w-44 truncate rounded-md px-2 py-1 text-xs font-semibold transition-colors ${
            stack.length === 0 ? 'bg-secondary text-foreground' : 'text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
          }`}
          onClick={() => setStack([])}
        >
          {workflow.name}
        </button>
        {level.titles.map((title, index) => (
          <div key={stack[index]} className="flex items-center gap-1">
            <ChevronRight className="size-3.5 text-muted-foreground" />
            <button
              type="button"
              className={`max-w-36 truncate rounded-md px-2 py-1 text-xs font-medium transition-colors ${
                index === level.titles.length - 1
                  ? 'bg-bp-agent/12 text-bp-agent'
                  : 'text-muted-foreground hover:bg-bp-surface-hover hover:text-foreground'
              }`}
              onClick={() => setStack(stack.slice(0, index + 1))}
            >
              {title}
            </button>
          </div>
        ))}

        <div className="ml-auto flex items-center gap-1.5">
          <span className="hidden rounded-md bg-secondary px-2 py-1 font-mono text-[11px] text-muted-foreground sm:inline-block">
            {nodeCount}N · {edgeCount}E
          </span>
          {activeRun ? (
            <Button
              type="button"
              variant="destructive"
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={() => void window.browser.cancelWorkflow({ runId: activeRun.runId, workflowId: workflow.id })}
            >
              <Square className="size-3 fill-current" />
              <span>
                {i18n.t('workflow.run.stop')} ({activeRun.stepIndex}/{activeRun.totalSteps})
              </span>
            </Button>
          ) : (
            <Button
              type="button"
              variant={trialOpen && !selected ? 'default' : 'outline'}
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={() => {
                if (trialOpen && !selected) {
                  setTrialOpen(false)
                } else {
                  setSelectedId('')
                  setTrialOpen(true)
                }
              }}
            >
              <Play className="size-3 fill-current" />
              {i18n.t('workflow.run.trialRun')}
            </Button>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            className="h-7 gap-1 px-2 text-xs"
            onClick={() => fitView({ padding: 0.2, duration: 200 })}
          >
            <Maximize2 className="size-3.5" />
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            onClick={() => void window.browser.openWorkflowRuns(workflow.id)}
          >
            <Activity className="size-3.5" />
            {i18n.t('market.runs')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            onClick={() => {
              void window.browser.exportWorkflow(workflow.id).catch((caught: unknown) => {
                setError(caught instanceof Error ? caught.message : i18n.t('workflow.err.exportFailed'))
              })
            }}
          >
            <Download className="size-3.5" />
            {i18n.t('workflow.btn.export')}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-1.5 text-xs text-destructive">
          {error}
        </div>
      )}

      <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-[var(--bp-flow-bg)]">
        <ReactFlow
          className="h-full min-w-0 flex-1"
          nodes={displayNodes}
          edges={edges}
          nodeTypes={nodeTypes}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          onConnect={onConnect}
          onNodeClick={(_event, node) => setSelectedId(node.id)}
          onPaneClick={() => setSelectedId('')}
          onNodeDoubleClick={(_event, node) => {
            if (node.data.kind === 'loop') {
              setStack((current) => [...current, node.id])
              setSelectedId('')
            }
          }}
          onNodeDragStop={(_event, node) => {
            const raw = level.nodes.find((item) => item.id === node.id)
            if (!raw) return
            void save({ nodes: [{ ...raw, position: { x: node.position.x, y: node.position.y } }] })
          }}
          onEdgesDelete={(deleted) => {
            if (!deleted.length) return
            void save({ removeEdges: deleted.map((edge) => edge.id) })
          }}
          onNodesDelete={(deleted) => {
            const ids = deleted.filter((node) => node.data.kind !== 'start').map((node) => node.id)
            if (!ids.length) return
            if (ids.includes(selectedId)) setSelectedId('')
            void save({ removeNodes: ids })
          }}
          onBeforeDelete={async ({ nodes: doomed, edges: doomedEdges }) => {
            const start = doomed.find((node) => node.data.kind !== undefined && node.data.kind === 'start')
            if (start && doomed.length === 1 && doomedEdges.length === 0) {
              setError(i18n.t('workflow.err.startUndeletable'))
              return false
            }
            return { nodes: doomed.filter((node) => node.data.kind !== 'start'), edges: doomedEdges }
          }}
          isValidConnection={(connection) => !connectError(level.edges, connection)}
          deleteKeyCode={['Backspace', 'Delete']}
          zoomOnDoubleClick={false}
          fitView
          minZoom={0.2}
          maxZoom={1.5}
          proOptions={{ hideAttribution: true }}
        >
          <Background gap={18} color="var(--bp-flow-dot)" />
          <Controls showInteractive={false} />
        </ReactFlow>

        <aside className="w-80 shrink-0 overflow-y-auto border-l border-border bg-bp-surface">
          {selected ? (
            <NodePanel
              key={selected.id}
              node={selected}
              graph={workflow.graph}
              stack={stack}
              edges={level.edges}
              insideLoop={Boolean(level.parentId)}
              onChange={(next, removeEdges) =>
                void save({ nodes: [level.parentId ? { ...next, parent: level.parentId } : next], removeEdges })
              }
              onRemove={() => {
                setSelectedId('')
                void save({ removeNodes: [selected.id] })
              }}
              onEnter={() => {
                setStack((current) => [...current, selected.id])
                setSelectedId('')
              }}
              onAdd={(type, sourceHandle) => {
                const flowNode = nodes.find((item) => item.id === selected.id)
                const newId = nodeId()
                const created: WorkflowNode & { parent?: string } = {
                  id: newId,
                  position: { x: (flowNode?.position.x ?? 0) + 272, y: flowNode?.position.y ?? 0 },
                  data: defaultData(type),
                  parent: level.parentId
                }
                setSelectedId(newId)
                void save({
                  nodes: [created],
                  edges: [
                    {
                      id: `${selected.id}-${sourceHandle}-${created.id}-target`,
                      source: selected.id,
                      target: created.id,
                      sourceHandle,
                      targetHandle: 'target'
                    }
                  ]
                })
              }}
            />
          ) : trialOpen ? (
            <div className="grid gap-2.5 p-3">
              <div className="flex items-center justify-between px-0.5">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <Play className="size-3.5 fill-current text-bp-agent" />
                  <span>{i18n.t('workflow.run.trialRun')}</span>
                </div>
                <Button type="button" variant="ghost" size="icon-xs" onClick={() => setTrialOpen(false)}>
                  <X className="size-3.5" />
                </Button>
              </div>
              <WorkflowUse workflow={workflow} state={state} compact />
            </div>
          ) : (
            <div className="grid gap-4 p-3.5">
              <div className="rounded-xl border border-border/80 bg-bp-canvas/70 p-3">
                <div className="text-xs font-semibold text-foreground">{workflow.name}</div>
                <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{i18n.t('workflow.hint.canvas')}</p>
                <p className="mt-1.5 text-[11px] text-muted-foreground">{i18n.t('workflow.hint.panel')}</p>
              </div>
              <WorkflowScopeCard workflow={workflow} state={state} onSave={(patch) => save(patch)} />
              <div className="grid gap-2">
                <div className="text-xs font-semibold text-foreground">{i18n.t('workflow.add.step')}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {addable.map((kind) => {
                    const { accent, Icon } = visualFor(kind)
                    return (
                      <button
                        key={kind}
                        type="button"
                        onClick={() => appendQuickNode(kind)}
                        className="flex items-center gap-2 rounded-lg border border-border/80 bg-bp-canvas/60 px-2.5 py-1.5 text-left text-xs font-medium text-foreground transition-colors hover:border-bp-agent/50 hover:bg-bp-surface-hover"
                      >
                        <span
                          className="grid size-5 shrink-0 place-items-center rounded-md"
                          style={{ backgroundColor: `${accent}1c`, color: accent }}
                        >
                          <Icon className="size-3" />
                        </span>
                        <span className="truncate">{getKindText(kind)}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            </div>
          )}
        </aside>
      </div>
    </section>
  )
}

export function WorkflowEditor({
  workflow,
  state,
  onBack
}: {
  workflow: WorkflowInfo
  state?: UiState
  onBack: () => void
}) {
  return (
    <ReactFlowProvider>
      <EditorCanvas workflow={workflow} state={state} onBack={onBack} />
    </ReactFlowProvider>
  )
}
