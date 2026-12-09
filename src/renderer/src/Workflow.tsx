import { useCallback, useEffect, useMemo, useRef, useState, type ComponentType, type KeyboardEvent } from 'react'
import {
  Activity,
  ArrowLeft,
  Check,
  Clock3,
  Code2,
  Download,
  FileOutput,
  FileText,
  GitBranch,
  Globe,
  Hand,
  Keyboard,
  Layers,
  MousePointerClick,
  PenTool,
  Play,
  Save,
  Send,
  ShieldCheck,
  Sparkles,
  Square,
  TextCursorInput,
  Upload,
  Wrench,
  X
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import type { UiState, WorkflowInfo, WorkflowTargetMode } from '../../shared/types'
import { formatMatchSummary, isHttpWebUrl, normalizeMatchPattern } from '../../shared/workflow-match'
import { extractScriptOutline } from '../../shared/workflow-outline'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { WorkflowUse } from './Market'
import { ToolInserterModal } from './components/ToolInserterModal'

const STEP_ICONS: Record<string, { accent: string; Icon: ComponentType<{ className?: string }> }> = {
  step: { accent: '#2563eb', Icon: Sparkles },
  goto: { accent: '#2563eb', Icon: Globe },
  click: { accent: '#0d9488', Icon: MousePointerClick },
  fill: { accent: '#0d9488', Icon: TextCursorInput },
  select: { accent: '#0d9488', Icon: Layers },
  press: { accent: '#0d9488', Icon: Keyboard },
  scroll: { accent: '#2563eb', Icon: Clock3 },
  wait: { accent: '#2563eb', Icon: Clock3 },
  fetch: { accent: '#4f46e5', Icon: Send },
  extractDoc: { accent: '#4f46e5', Icon: FileText },
  export: { accent: '#059669', Icon: FileOutput },
  download: { accent: '#059669', Icon: Download },
  upload: { accent: '#0d9488', Icon: Upload },
  handoff: { accent: '#d97706', Icon: Hand },
  captcha: { accent: '#d97706', Icon: ShieldCheck },
  drag: { accent: '#0d9488', Icon: PenTool },
  draw: { accent: '#0d9488', Icon: PenTool },
  subflow: { accent: '#7c3aed', Icon: GitBranch },
  script: { accent: '#4f46e5', Icon: Code2 },
  tool: { accent: '#4f46e5', Icon: Wrench }
}

function cleanExplain(reason: unknown, fallback: string): string {
  const raw = reason instanceof Error ? reason.message : fallback
  return raw.replace(/^Error invoking remote method '[^']+': Error: /, '') || fallback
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
  const { t } = useTranslation()
  const [code, setCode] = useState(workflow.code || '')
  const [lastSyncedCode, setLastSyncedCode] = useState(workflow.code || '')
  const [leftTab, setLeftTab] = useState<'steps' | 'rules'>('steps')
  const [trialOpen, setTrialOpen] = useState(true)
  const [toolModalOpen, setToolModalOpen] = useState(false)
  const [activeLine, setActiveLine] = useState<number>(1)
  const [saving, setSaving] = useState(false)
  const [savedBadge, setSavedBadge] = useState(false)
  const [error, setError] = useState('')

  const editorRef = useRef<HTMLTextAreaElement>(null)
  const gutterRef = useRef<HTMLDivElement>(null)

  const dirty = code !== lastSyncedCode
  const activeRun = state?.activeRuns?.find((r) => r.workflowId === workflow.id)

  useEffect(() => {
    if (workflow.code && (workflow.code !== lastSyncedCode && !dirty)) {
      setCode(workflow.code)
      setLastSyncedCode(workflow.code)
    }
  }, [workflow.id, workflow.code, lastSyncedCode, dirty])

  useEffect(() => {
    setCode(workflow.code || '')
    setLastSyncedCode(workflow.code || '')
    setError('')
  }, [workflow.id])

  const steps = useMemo(() => extractScriptOutline(code), [code])
  const lineCount = useMemo(() => Math.max(1, code.split('\n').length), [code])
  const matchSummary = formatMatchSummary(workflow.matches)

  const saveCode = useCallback(
    async (nextCode?: string) => {
      const payloadCode = nextCode ?? code
      setSaving(true)
      setError('')
      try {
        await window.browser.updateWorkflow({ workflow: workflow.id, code: payloadCode })
        setLastSyncedCode(payloadCode)
        setSavedBadge(true)
        window.setTimeout(() => setSavedBadge(false), 1600)
      } catch (caught) {
        setError(cleanExplain(caught, t('workflow.err.saveFailed')))
      } finally {
        setSaving(false)
      }
    },
    [code, workflow.id, t]
  )

  const jumpToLine = (line: number): void => {
    setActiveLine(line)
    const el = editorRef.current
    if (!el) return
    const lines = code.split('\n')
    const targetIdx = Math.max(0, Math.min(lines.length - 1, line - 1))
    let startPos = 0
    for (let i = 0; i < targetIdx; i += 1) startPos += lines[i].length + 1
    const endPos = startPos + lines[targetIdx].length
    el.focus()
    el.setSelectionRange(startPos, endPos)
    const lineHeight = 22
    const targetScroll = Math.max(0, targetIdx * lineHeight - el.clientHeight / 3)
    el.scrollTop = targetScroll
    if (gutterRef.current) gutterRef.current.scrollTop = targetScroll
  }

  const insertSnippetIntoRun = (snippet: string): void => {
    const trimmed = snippet.trim()
    if (!trimmed) return
    const indented = trimmed
      .split('\n')
      .map((line) => (line.startsWith('  ') ? line : `  ${line}`))
      .join('\n')

    const el = editorRef.current
    const runIdx = code.search(/function\s+run\s*\(|export\s+default\s+async\s+function/)
    if (el && el.selectionStart > 0 && (runIdx < 0 || el.selectionStart > runIdx)) {
      const pos = el.selectionStart
      const before = code.slice(0, pos)
      const after = code.slice(el.selectionEnd)
      const needLeadingNl = before.length > 0 && !before.endsWith('\n')
      const next = `${before}${needLeadingNl ? '\n' : ''}${indented}\n${after}`
      setCode(next)
      return
    }

    const lastBrace = code.lastIndexOf('}')
    if (lastBrace > 0) {
      const before = code.slice(0, lastBrace).replace(/\s*$/, '')
      const after = code.slice(lastBrace)
      setCode(`${before}\n${indented}\n${after}`)
    } else {
      setCode(`${code}\n${indented}\n`)
    }
  }

  const handleEditorKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>): void => {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
      event.preventDefault()
      void saveCode()
      return
    }
    if (event.key === 'Tab') {
      event.preventDefault()
      const el = event.currentTarget
      const start = el.selectionStart
      const end = el.selectionEnd
      const next = `${code.slice(0, start)}  ${code.slice(end)}`
      setCode(next)
      window.requestAnimationFrame(() => {
        el.selectionStart = start + 2
        el.selectionEnd = start + 2
      })
    }
  }

  const updateCursorLine = (): void => {
    const el = editorRef.current
    if (!el) return
    const pos = el.selectionStart
    const line = code.slice(0, pos).split('\n').length
    setActiveLine(line)
  }

  const quickSnippets: Array<{ label: string; code: string }> = [
    {
      label: t('workflow.studio.snipStep'),
      code: `await step('New step', async () => {\n  // page.click / page.fill / page.evaluate\n})`
    },
    {
      label: t('workflow.studio.snipGoto'),
      code: `await step('Open target webpage', async () => {\n  await page.goto('https://example.com')\n})`
    },
    {
      label: t('workflow.studio.snipCsv'),
      code: `const rows = await step('Collect table rows', async () => {\n  return await page.evaluate(() => [['Sample', location.hostname]])\n})\nconst csvPath = await output.csv('report.csv', ['Title', 'Domain'], rows)`
    },
    {
      label: t('workflow.studio.snipFetch'),
      code: `const apiRes = await step('In-browser fetch', () => page.fetch('/api/data', { method: 'GET' }))\nconsole.log('Status:', apiRes.status)`
    },
    {
      label: t('workflow.studio.snipDoc'),
      code: `const doc = await step('Extract online doc', () => page.extractDoc())\nconsole.log('Extracted chars:', String(doc.markdown || '').length)`
    },
    {
      label: t('workflow.studio.snipSubflow'),
      code: `await step('Call sub-workflow', () => bp.run('极验滑块验证码'))`
    },
    {
      label: t('workflow.studio.snipHandoff'),
      code: `await step('Human handoff', () => page.handoff('Please finish verification and continue'))`
    }
  ]

  return (
    <section className="flex h-full min-h-0 flex-col gap-2.5">
      {/* Top Studio Header */}
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-border bg-bp-surface px-3 py-2">
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" onClick={onBack}>
          <ArrowLeft className="size-3.5" />
          {t('workflow.btn.close')}
        </Button>
        <span className="h-4 w-px bg-border" />

        <span className="max-w-52 truncate text-xs font-semibold text-foreground">{workflow.name}</span>
        <span className="rounded-md bg-bp-canvas px-1.5 py-0.5 font-mono text-[10.5px] text-muted-foreground">
          {workflow.slug}.js
        </span>
        {matchSummary && (
          <span className="hidden items-center gap-1 rounded-md border border-border/75 bg-bp-canvas px-2 py-0.5 font-mono text-[10.5px] text-muted-foreground md:inline-flex">
            <Globe className="size-3 text-bp-agent" />
            {matchSummary === '<all_urls>' ? t('workflow.target.allUrls') : matchSummary}
          </span>
        )}

        {dirty ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/14 px-2 py-0.5 text-[10.5px] font-medium text-amber-600 dark:text-amber-400">
            <span className="size-1.5 rounded-full bg-amber-500" />
            {t('workflow.studio.unsaved')}
          </span>
        ) : savedBadge ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-bp-success/14 px-2 py-0.5 text-[10.5px] font-medium text-bp-success">
            <Check className="size-3" />
            {t('workflow.target.savedRules')}
          </span>
        ) : null}

        <div className="ml-auto flex flex-wrap items-center gap-1.5">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1.5 border-bp-agent/35 bg-bp-agent/8 px-2.5 text-xs text-bp-agent hover:bg-bp-agent/15"
            onClick={() => setToolModalOpen(true)}
          >
            <Wrench className="size-3.5" />
            {t('workflow.studio.insertToolBtn')}
          </Button>

          <Button
            type="button"
            variant={dirty ? 'default' : 'outline'}
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            disabled={saving}
            onClick={() => void saveCode()}
          >
            <Save className="size-3.5" />
            {t('workflow.studio.saveBtn')}
          </Button>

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
                {t('workflow.run.stop')} ({activeRun.stepIndex}/{activeRun.totalSteps})
              </span>
            </Button>
          ) : (
            <Button
              type="button"
              variant={trialOpen ? 'secondary' : 'outline'}
              size="sm"
              className="h-7 gap-1 px-2.5 text-xs"
              onClick={() => setTrialOpen((cur) => !cur)}
            >
              <Play className="size-3 fill-current text-bp-agent" />
              {t('workflow.run.trialRun')}
            </Button>
          )}

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            onClick={() => void window.browser.openWorkflowRuns(workflow.id)}
          >
            <Activity className="size-3.5" />
            {t('market.runs')}
          </Button>

          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-7 gap-1 px-2.5 text-xs"
            onClick={() => {
              void window.browser.exportWorkflow(workflow.id).catch((caught: unknown) => {
                setError(cleanExplain(caught, t('workflow.err.exportFailed')))
              })
            }}
          >
            <Download className="size-3.5" />
            {t('workflow.btn.export')}
          </Button>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-destructive/30 bg-destructive/10 px-3.5 py-2 font-mono text-xs text-destructive">
          {error}
        </div>
      )}

      {/* Three-Column Precision Studio */}
      <div className="flex min-h-0 flex-1 overflow-hidden rounded-2xl border border-border bg-bp-surface">
        {/* Left Column: Live Step Timeline & Chrome-Extension Matches Config */}
        <aside className="flex w-64 shrink-0 flex-col border-r border-border bg-bp-canvas/50">
          <div className="flex border-b border-border/80 p-1.5">
            <button
              type="button"
              onClick={() => setLeftTab('steps')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                leftTab === 'steps'
                  ? 'bg-bp-surface text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('workflow.studio.timelineTab')} ({steps.length})
            </button>
            <button
              type="button"
              onClick={() => setLeftTab('rules')}
              className={`flex-1 rounded-lg py-1.5 text-xs font-medium transition-colors ${
                leftTab === 'rules'
                  ? 'bg-bp-surface text-foreground shadow-2xs'
                  : 'text-muted-foreground hover:text-foreground'
              }`}
            >
              {t('workflow.studio.rulesTab')}
            </button>
          </div>

          {leftTab === 'steps' ? (
            <div className="grid min-h-0 flex-1 content-start gap-1.5 overflow-y-auto p-2.5">
              {steps.length === 0 ? (
                <div className="rounded-xl border border-dashed border-border bg-bp-surface/70 px-3 py-6 text-center text-xs text-muted-foreground">
                  {t('workflow.studio.emptyStepsHint')}
                </div>
              ) : (
                steps.map((step) => {
                  const visual = STEP_ICONS[step.kind] ?? STEP_ICONS.step
                  const Icon = visual.Icon
                  const isRunningThis =
                    Boolean(activeRun) &&
                    (activeRun?.stepIndex === step.index || activeRun?.nodeTitle === step.title)
                  const isCursorNear = activeLine === step.line
                  return (
                    <button
                      key={`${step.index}-${step.line}`}
                      type="button"
                      onClick={() => jumpToLine(step.line)}
                      className={`group flex items-center gap-2 rounded-xl border px-2.5 py-2 text-left transition-all ${
                        isRunningThis
                          ? 'border-bp-agent bg-bp-agent/12 ring-2 ring-bp-agent/25'
                          : isCursorNear
                            ? 'border-bp-agent/55 bg-bp-surface'
                            : 'border-border/75 bg-bp-surface hover:border-bp-agent/40'
                      }`}
                    >
                      <span
                        className="grid size-6 shrink-0 place-items-center rounded-lg"
                        style={{ backgroundColor: `${visual.accent}1a`, color: visual.accent }}
                      >
                        <Icon className="size-3.5" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-xs font-medium text-foreground" title={step.title}>
                          {step.title}
                        </div>
                        <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[10px] text-muted-foreground">
                          <span>#{String(step.index).padStart(2, '0')}</span>
                          <span>·</span>
                          <span>L{step.line}</span>
                          {isRunningThis && (
                            <span className="inline-flex items-center gap-1 text-bp-agent">
                              <span className="bp-pulse size-1.5 rounded-full bg-bp-agent" />
                              {t('workflow.run.runningBadge')}
                            </span>
                          )}
                        </div>
                      </div>
                    </button>
                  )
                })
              )}
            </div>
          ) : (
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              <ScopeRulesPanel
                workflow={workflow}
                state={state}
                dirty={dirty}
                currentCode={code}
                onSavedCode={() => {
                  setLastSyncedCode(code)
                }}
                onError={setError}
              />
            </div>
          )}
        </aside>

        {/* Center Column: Line-Numbered JS Code Workbench */}
        <div className="flex min-w-0 flex-1 flex-col bg-bp-surface">
          {/* Quick Snippet Bar */}
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-border/80 bg-bp-canvas/40 px-3 py-1.5">
            <span className="shrink-0 text-[10.5px] font-medium text-muted-foreground">
              {t('workflow.studio.quickInsert')}:
            </span>
            {quickSnippets.map((snip) => (
              <button
                key={snip.label}
                type="button"
                onClick={() => insertSnippetIntoRun(snip.code)}
                className="shrink-0 rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 text-[11px] font-medium text-foreground transition-colors hover:border-bp-agent/45 hover:text-bp-agent"
              >
                + {snip.label}
              </button>
            ))}
          </div>

          {/* Editor Area with Synced Line Gutter */}
          <div className="relative flex min-h-0 flex-1 overflow-hidden">
            <div
              ref={gutterRef}
              aria-hidden="true"
              className="w-12 shrink-0 overflow-hidden border-r border-border/70 bg-bp-canvas/55 py-3 text-right font-mono text-[12px] leading-[22px] text-muted-foreground/75 select-none"
            >
              {Array.from({ length: lineCount }, (_, idx) => {
                const ln = idx + 1
                const active = ln === activeLine
                return (
                  <div
                    key={ln}
                    className={`pr-2.5 ${active ? 'bg-bp-agent/12 font-semibold text-bp-agent' : ''}`}
                  >
                    {ln}
                  </div>
                )
              })}
            </div>

            <textarea
              ref={editorRef}
              value={code}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              onChange={(e) => {
                setCode(e.target.value)
                updateCursorLine()
              }}
              onClick={updateCursorLine}
              onKeyUp={updateCursorLine}
              onKeyDown={handleEditorKeyDown}
              onScroll={(e) => {
                if (gutterRef.current) {
                  gutterRef.current.scrollTop = e.currentTarget.scrollTop
                }
              }}
              className="min-h-0 min-w-0 flex-1 resize-none overflow-auto bg-transparent p-3 font-mono text-[12.5px] leading-[22px] whitespace-pre text-foreground outline-none"
            />
          </div>

          {/* Bottom Editor Status Bar */}
          <div className="flex items-center justify-between border-t border-border/75 bg-bp-canvas/50 px-3 py-1 font-mono text-[10.5px] text-muted-foreground">
            <span>
              Ln {activeLine} / {lineCount} · {steps.length} {t('workflow.studio.stepsUnit')}
            </span>
            <span>JavaScript (Page SDK + 106 MCP Tools) · Ctrl+S</span>
          </div>
        </div>

        {/* Right Column: Live Trial Run & 4-Channel ResultWorkbench */}
        {trialOpen && (
          <aside className="flex w-84 shrink-0 flex-col border-l border-border bg-bp-canvas/45">
            <div className="flex items-center justify-between border-b border-border/80 px-3.5 py-2.5">
              <div className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Play className="size-3.5 fill-current text-bp-agent" />
                <span>{t('workflow.run.trialRun')}</span>
              </div>
              <Button type="button" variant="ghost" size="icon-xs" onClick={() => setTrialOpen(false)}>
                <X className="size-3.5" />
              </Button>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-3">
              {dirty && (
                <div className="mb-2.5 flex items-center justify-between gap-2 rounded-xl border border-amber-500/25 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-700 dark:text-amber-300">
                  <span>{t('workflow.studio.saveBeforeRunHint')}</span>
                  <Button type="button" size="xs" variant="outline" onClick={() => void saveCode()}>
                    {t('workflow.studio.saveBtn')}
                  </Button>
                </div>
              )}
              <WorkflowUse workflow={workflow} state={state} compact />
            </div>
          </aside>
        )}
      </div>

      <ToolInserterModal
        open={toolModalOpen}
        onClose={() => setToolModalOpen(false)}
        onInsert={(snippet) => insertSnippetIntoRun(snippet)}
      />
    </section>
  )
}

function ScopeRulesPanel({
  workflow,
  state,
  dirty,
  currentCode,
  onSavedCode,
  onError
}: {
  workflow: WorkflowInfo
  state?: UiState
  dirty: boolean
  currentCode: string
  onSavedCode: (freshCode?: string) => void
  onError: (msg: string) => void
}) {
  const { t } = useTranslation()
  const sourceMatches = (workflow.declaredMatches ?? workflow.matches).join('\n')
  const sourceMode: WorkflowTargetMode = workflow.declaredTargetMode || 'auto'
  const [name, setName] = useState(workflow.name)
  const [description, setDescription] = useState(workflow.remark || '')
  const [mode, setMode] = useState<WorkflowTargetMode>(sourceMode)
  const [text, setText] = useState(sourceMatches)
  const [savedFlag, setSavedFlag] = useState(false)

  useEffect(() => {
    setName(workflow.name)
    setDescription(workflow.remark || '')
    setMode(sourceMode)
    setText(sourceMatches)
  }, [workflow.id, workflow.name, workflow.remark, sourceMode, sourceMatches])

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
        /* ignore */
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
    <div className="grid gap-3">
      <Label className="grid gap-1 text-xs text-muted-foreground">
        {t('workflow.field.name')}
        <Input value={name} onChange={(e) => setName(e.target.value)} className="h-8 text-xs" />
      </Label>

      <Label className="grid gap-1 text-xs text-muted-foreground">
        {t('workflow.studio.descLabel')}
        <Textarea rows={2} value={description} onChange={(e) => setDescription(e.target.value)} className="text-xs" />
      </Label>

      <Label className="grid gap-1 text-xs text-muted-foreground">
        {t('workflow.target.modeLabel')}
        <Select value={mode} onValueChange={(next) => setMode(next as WorkflowTargetMode)}>
          <SelectTrigger className="h-8 text-xs">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="auto">{t('workflow.target.modeAuto')}</SelectItem>
            <SelectItem value="active-page">{t('workflow.target.modeActive')}</SelectItem>
            <SelectItem value="new-tab">{t('workflow.target.modeNewTab')}</SelectItem>
            <SelectItem value="pure">{t('workflow.target.modePure')}</SelectItem>
          </SelectContent>
        </Select>
      </Label>

      {mode !== 'pure' && (
        <div className="grid gap-1.5">
          <span className="text-[11px] leading-snug text-muted-foreground">{t('workflow.target.matchesHint')}</span>
          <Textarea
            rows={3}
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="<all_urls>&#10;*://*.example.com/*"
            className="font-mono text-[11px]"
          />
          <div className="flex flex-wrap gap-1">
            <button
              type="button"
              onClick={() => appendPattern('<all_urls>')}
              className="rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-bp-agent/40 hover:text-foreground"
            >
              {t('workflow.target.addAllUrls')}
            </button>
            {openHostPatterns.map((pat) => (
              <button
                key={pat}
                type="button"
                onClick={() => appendPattern(pat)}
                className="max-w-44 truncate rounded-md border border-border/80 bg-bp-surface px-2 py-0.5 font-mono text-[10px] text-muted-foreground hover:border-bp-agent/40 hover:text-foreground"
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
        className="h-8 text-xs"
        onClick={() => {
          onError('')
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
          void window.browser
            .updateWorkflow({
              workflow: workflow.id,
              ...(dirty ? { code: currentCode } : {}),
              rename: name.trim() || workflow.name,
              description,
              matches: parsed,
              targetMode: mode
            })
            .then(() => {
              onSavedCode()
              setSavedFlag(true)
              window.setTimeout(() => setSavedFlag(false), 1600)
            })
            .catch((err: unknown) => {
              onError(cleanExplain(err, t('workflow.err.saveFailed')))
            })
        }}
      >
        {savedFlag ? t('workflow.target.savedRules') : t('workflow.target.saveRules')}
      </Button>
    </div>
  )
}
