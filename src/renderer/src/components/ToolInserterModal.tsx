import { useEffect, useMemo, useState } from 'react'
import { Code2, Plus, Search, Sparkles, Wrench, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { ToolSchemaMeta } from '../../../shared/types'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'

let cachedCatalog: ToolSchemaMeta[] | null = null

const FEATURED_TOOL_NAMES = [
  'page_navigate',
  'page_click',
  'page_type',
  'page_wait',
  'page_fetch',
  'page_extract_doc',
  'net_log',
  'download',
  'page_drag',
  'page_save_media',
  'captcha_solve',
  'page_handoff'
]

type JsonProp = {
  type?: string | string[]
  enum?: unknown[]
  description?: string
  default?: unknown
}

function primaryType(prop: JsonProp): string {
  if (Array.isArray(prop.enum) && prop.enum.length > 0) return 'enum'
  if (Array.isArray(prop.type)) {
    const nonNull = prop.type.find((t) => t !== 'null')
    return nonNull || 'string'
  }
  return prop.type || 'string'
}

export function ToolInserterModal({
  open,
  onClose,
  onInsert
}: {
  open: boolean
  onClose: () => void
  onInsert: (snippet: string) => void
}) {
  const { t } = useTranslation()
  const [tools, setTools] = useState<ToolSchemaMeta[]>(() => cachedCatalog ?? [])
  const [query, setQuery] = useState('')
  const [group, setGroup] = useState<string>('__featured__')
  const [selectedName, setSelectedName] = useState<string>('page_click')
  const [values, setValues] = useState<Record<string, unknown>>({})
  const [showAmbient, setShowAmbient] = useState(false)
  const [preview, setPreview] = useState('')

  useEffect(() => {
    if (!open) return
    if (cachedCatalog && cachedCatalog.length > 0) {
      setTools(cachedCatalog)
      return
    }
    void window.browser
      .listToolSchemas()
      .then((list) => {
        cachedCatalog = list
        setTools(list)
      })
      .catch(() => undefined)
  }, [open])

  const groups = useMemo(() => {
    const set = new Set<string>()
    for (const item of tools) set.add(item.group)
    return Array.from(set)
  }, [tools])

  const filteredTools = useMemo(() => {
    const q = query.trim().toLowerCase()
    let base = tools
    if (!q) {
      if (group === '__featured__') {
        const byName = new Map(tools.map((item) => [item.name, item]))
        base = FEATURED_TOOL_NAMES.map((n) => byName.get(n)).filter((x): x is ToolSchemaMeta => Boolean(x))
      } else if (group !== '__all__') {
        base = tools.filter((item) => item.group === group)
      }
    } else {
      base = tools.filter((item) =>
        `${item.name} ${item.group} ${item.description}`.toLowerCase().includes(q)
      )
    }
    return base
  }, [tools, query, group])

  const selectedTool = useMemo(
    () => tools.find((item) => item.name === selectedName) ?? filteredTools[0],
    [tools, selectedName, filteredTools]
  )

  useEffect(() => {
    if (!selectedTool) return
    const props = (selectedTool.inputSchema?.properties ?? {}) as Record<string, JsonProp>
    const defaults: Record<string, unknown> = {}
    for (const [key, prop] of Object.entries(props)) {
      if (prop.default !== undefined) defaults[key] = prop.default
    }
    setValues(defaults)
  }, [selectedTool?.name])

  const builtArgs = useMemo(() => {
    const out: Record<string, unknown> = {}
    if (!selectedTool) return out
    const props = (selectedTool.inputSchema?.properties ?? {}) as Record<string, JsonProp>
    for (const [key, rawVal] of Object.entries(values)) {
      if (rawVal === undefined || rawVal === '') continue
      const pType = primaryType(props[key] ?? {})
      if (pType === 'number' || pType === 'integer') {
        const num = Number(rawVal)
        if (Number.isFinite(num)) out[key] = num
      } else if (pType === 'boolean') {
        out[key] = Boolean(rawVal)
      } else if (pType === 'array' || pType === 'object') {
        if (typeof rawVal === 'string') {
          try {
            out[key] = JSON.parse(rawVal)
          } catch {
            /* wait until valid JSON */
          }
        } else {
          out[key] = rawVal
        }
      } else {
        out[key] = rawVal
      }
    }
    return out
  }, [selectedTool, values])

  useEffect(() => {
    if (!open || !selectedTool) return
    let alive = true
    void window.browser
      .buildToolSnippet({ tool: selectedTool.name, args: builtArgs })
      .then((res) => {
        if (alive) setPreview(res.code)
      })
      .catch(() => undefined)
    return () => {
      alive = false
    }
  }, [open, selectedTool?.name, builtArgs])

  if (!open) return null

  const schemaProps = ((selectedTool?.inputSchema?.properties ?? {}) as Record<string, JsonProp>)
  const requiredSet = new Set(
    Array.isArray(selectedTool?.inputSchema?.required)
      ? (selectedTool.inputSchema.required as string[])
      : []
  )
  const propEntries = Object.entries(schemaProps).filter(([key]) =>
    showAmbient ? true : key !== 'tabId' && key !== 'env'
  )

  return (
    <div
      className="fixed inset-0 z-40 grid place-items-center bg-black/40 p-4 dark:bg-black/60"
      onMouseDown={onClose}
    >
      <div
        className="bp-popup-shadow flex h-[min(40rem,86vh)] w-[min(56rem,95vw)] flex-col overflow-hidden rounded-2xl border border-border bg-bp-elevated text-foreground"
        onMouseDown={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-border/80 px-4 py-3">
          <div className="flex items-center gap-2">
            <Wrench className="size-4 text-bp-agent" />
            <span className="text-sm font-semibold">{t('workflow.studio.toolLibraryTitle')}</span>
            <span className="rounded-full bg-bp-agent/12 px-2 py-0.5 font-mono text-[10.5px] font-medium text-bp-agent">
              {tools.length}
            </span>
          </div>
          <Button type="button" variant="ghost" size="icon-xs" onClick={onClose}>
            <X className="size-4" />
          </Button>
        </div>

        <div className="flex min-h-0 flex-1 overflow-hidden">
          {/* Left: Search & Tool Catalog */}
          <div className="flex w-68 shrink-0 flex-col border-r border-border/80 bg-bp-surface">
            <div className="grid gap-2 border-b border-border/75 p-2.5">
              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t('workflow.studio.searchToolsPlaceholder', { count: tools.length || 106 })}
                  className="h-8 pl-8 text-xs"
                />
              </div>
              {!query.trim() && (
                <div className="flex flex-wrap gap-1">
                  <button
                    type="button"
                    onClick={() => setGroup('__featured__')}
                    className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                      group === '__featured__'
                        ? 'bg-bp-agent/15 text-bp-agent'
                        : 'bg-bp-canvas text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t('workflow.studio.featuredTools')}
                  </button>
                  <button
                    type="button"
                    onClick={() => setGroup('__all__')}
                    className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                      group === '__all__'
                        ? 'bg-bp-agent/15 text-bp-agent'
                        : 'bg-bp-canvas text-muted-foreground hover:text-foreground'
                    }`}
                  >
                    {t('marketPage.all')}
                  </button>
                  {groups.map((g) => (
                    <button
                      key={g}
                      type="button"
                      onClick={() => setGroup(g)}
                      className={`rounded-md px-2 py-0.5 text-[10.5px] font-medium transition-colors ${
                        group === g
                          ? 'bg-bp-agent/15 text-bp-agent'
                          : 'bg-bp-canvas text-muted-foreground hover:text-foreground'
                      }`}
                    >
                      {g}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid min-h-0 flex-1 content-start gap-1 overflow-y-auto p-2">
              {filteredTools.map((item) => {
                const active = item.name === selectedTool?.name
                return (
                  <button
                    key={item.name}
                    type="button"
                    onClick={() => setSelectedName(item.name)}
                    className={`grid gap-0.5 rounded-xl border px-2.5 py-2 text-left transition-colors ${
                      active
                        ? 'border-bp-agent bg-bp-agent/10 text-foreground'
                        : 'border-transparent hover:bg-bp-surface-hover text-foreground'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="truncate font-mono text-xs font-semibold">{item.name}</span>
                      <span className="shrink-0 rounded bg-secondary px-1.5 py-0 text-[9.5px] text-muted-foreground">
                        {item.group}
                      </span>
                    </div>
                    <span className="line-clamp-2 text-[11px] leading-snug text-muted-foreground">
                      {item.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Right: Schema-Driven Visual Form & Live Code Preview */}
          <div className="flex min-w-0 flex-1 flex-col bg-bp-canvas/60">
            {selectedTool ? (
              <>
                <div className="min-h-0 flex-1 overflow-y-auto p-4">
                  <div className="rounded-xl border border-border/80 bg-bp-surface p-3.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-mono text-sm font-semibold text-foreground">{selectedTool.name}</span>
                      <span className="rounded-md bg-bp-agent/12 px-2 py-0.5 text-[10.5px] font-medium text-bp-agent">
                        {selectedTool.group}
                      </span>
                    </div>
                    <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">{selectedTool.description}</p>
                  </div>

                  <div className="mt-3.5 grid gap-3">
                    {propEntries.length === 0 ? (
                      <p className="rounded-xl border border-border/70 bg-bp-surface px-3 py-3 text-xs text-muted-foreground">
                        {t('workflow.studio.noToolParams')}
                      </p>
                    ) : (
                      propEntries.map(([key, prop]) => {
                        const pType = primaryType(prop)
                        const req = requiredSet.has(key)
                        const val = values[key]
                        return (
                          <div key={key} className="grid gap-1.5 rounded-xl border border-border/75 bg-bp-surface p-3">
                            <div className="flex items-center justify-between gap-2">
                              <Label className="font-mono text-xs font-semibold text-foreground">
                                {key}
                                {req && <span className="ml-1 text-destructive">*</span>}
                              </Label>
                              <span className="font-mono text-[10px] text-muted-foreground">{pType}</span>
                            </div>
                            {prop.description && (
                              <span className="text-[11px] leading-snug text-muted-foreground">{prop.description}</span>
                            )}

                            {pType === 'enum' ? (
                              <Select
                                value={val === undefined ? '__unset__' : String(val)}
                                onValueChange={(next) =>
                                  setValues((cur) => ({ ...cur, [key]: next === '__unset__' ? undefined : next }))
                                }
                              >
                                <SelectTrigger className="h-8 text-xs">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="__unset__">—</SelectItem>
                                  {(prop.enum ?? []).map((opt) => (
                                    <SelectItem key={String(opt)} value={String(opt)}>
                                      {String(opt)}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                            ) : pType === 'boolean' ? (
                              <div className="flex items-center justify-between pt-0.5">
                                <span className="font-mono text-[11px] text-muted-foreground">
                                  {val === undefined ? 'default' : String(Boolean(val))}
                                </span>
                                <Switch
                                  checked={Boolean(val)}
                                  onCheckedChange={(checked) => setValues((cur) => ({ ...cur, [key]: checked }))}
                                />
                              </div>
                            ) : pType === 'number' || pType === 'integer' ? (
                              <Input
                                type="number"
                                value={val === undefined ? '' : String(val)}
                                onChange={(e) => setValues((cur) => ({ ...cur, [key]: e.target.value }))}
                                className="h-8 font-mono text-xs"
                              />
                            ) : pType === 'array' || pType === 'object' ? (
                              <Textarea
                                rows={2}
                                value={
                                  val === undefined
                                    ? ''
                                    : typeof val === 'string'
                                      ? val
                                      : JSON.stringify(val, null, 2)
                                }
                                placeholder={pType === 'array' ? '["item1", "item2"]' : '{"key": "value"}'}
                                onChange={(e) => setValues((cur) => ({ ...cur, [key]: e.target.value }))}
                                className="font-mono text-xs"
                              />
                            ) : (
                              <Input
                                value={val === undefined ? '' : String(val)}
                                onChange={(e) => setValues((cur) => ({ ...cur, [key]: e.target.value }))}
                                className="h-8 text-xs"
                              />
                            )}
                          </div>
                        )
                      })
                    )}

                    {('tabId' in schemaProps || 'env' in schemaProps) && (
                      <button
                        type="button"
                        onClick={() => setShowAmbient((cur) => !cur)}
                        className="w-fit text-[11px] text-muted-foreground hover:text-foreground"
                      >
                        {showAmbient ? t('workflow.studio.hideAmbientParams') : t('workflow.studio.showAmbientParams')}
                      </button>
                    )}
                  </div>
                </div>

                <div className="border-t border-border/80 bg-bp-surface p-3.5">
                  <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-medium text-muted-foreground">
                    <Code2 className="size-3.5 text-bp-agent" />
                    <span>{t('workflow.studio.generatedCodePreview')}</span>
                  </div>
                  <pre className="max-h-20 overflow-x-auto rounded-lg border border-border/80 bg-bp-canvas px-3 py-2 font-mono text-[11.5px] text-foreground">
                    {preview}
                  </pre>
                  <div className="mt-3 flex items-center justify-end gap-2">
                    <Button type="button" variant="outline" size="sm" onClick={onClose}>
                      {t('shell.common.cancel')}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      className="gap-1.5"
                      disabled={!preview}
                      onClick={() => {
                        onInsert(preview)
                        onClose()
                      }}
                    >
                      <Plus className="size-3.5" />
                      {t('workflow.studio.insertAction')}
                    </Button>
                  </div>
                </div>
              </>
            ) : (
              <div className="grid flex-1 place-items-center text-xs text-muted-foreground">
                <Sparkles className="size-5 text-muted-foreground/50" />
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
