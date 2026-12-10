import { app } from 'electron'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, mkdirSync, readFileSync, renameSync } from 'fs'
import { dirname, join } from 'path'
import type { WorkflowArtifact, WorkflowLogEntry } from '@shared/types'
import { collectArtifacts } from './ArtifactService'

/**
 * 运行记录：全局一个 SQLite（`<userData>/runs.db`）。
 */
export type StoredRun = {
  id: string
  workflowId: string
  taskId?: string
  taskName?: string
  at: number
  ok: boolean
  cancelled?: boolean
  durationMs?: number
  targetUrl?: string
  node?: string
  title?: string
  error?: string
  screenshot?: string
  outputs?: Record<string, unknown>
  files?: string[]
  artifacts?: WorkflowArtifact[]
  logs?: WorkflowLogEntry[]
}

type RunRow = {
  id: string
  workflow_id: string
  task_id?: string | null
  task_name?: string | null
  workflow_name: string | null
  node: string | null
  ok: number
  cancelled?: number | null
  duration_ms?: number | null
  target_url?: string | null
  error: string | null
  screenshot: string | null
  started_at: number
  outputs: string | null
  files: string | null
  artifacts?: string | null
  logs?: string | null
}

const MAX_RUNS = 200

let db: DatabaseSync | undefined

function ensureColumns(handle: DatabaseSync): void {
  const rows = handle.prepare('PRAGMA table_info(runs)').all() as Array<{ name?: string }>
  const existing = new Set(rows.map((r) => String(r.name || '')))
  const extras: Array<[string, string]> = [
    ['task_id', 'TEXT'],
    ['task_name', 'TEXT'],
    ['cancelled', 'INTEGER NOT NULL DEFAULT 0'],
    ['duration_ms', 'INTEGER'],
    ['target_url', 'TEXT'],
    ['artifacts', 'TEXT'],
    ['logs', 'TEXT']
  ]
  for (const [col, ddl] of extras) {
    if (!existing.has(col)) {
      handle.exec(`ALTER TABLE runs ADD COLUMN ${col} ${ddl}`)
    }
  }
}

function open(): DatabaseSync {
  if (db) return db
  const target = join(app.getPath('userData'), 'runs.db')
  mkdirSync(dirname(target), { recursive: true })
  const handle = new DatabaseSync(target)
  handle.exec('PRAGMA journal_mode = WAL')
  handle.exec('PRAGMA synchronous = NORMAL')
  handle.exec(`
    CREATE TABLE IF NOT EXISTS runs (
      id TEXT PRIMARY KEY,
      workflow_id TEXT NOT NULL,
      task_id TEXT,
      task_name TEXT,
      workflow_name TEXT,
      node TEXT,
      ok INTEGER NOT NULL,
      cancelled INTEGER NOT NULL DEFAULT 0,
      duration_ms INTEGER,
      target_url TEXT,
      error TEXT,
      screenshot TEXT,
      started_at INTEGER NOT NULL,
      outputs TEXT,
      files TEXT,
      artifacts TEXT,
      logs TEXT
    )
  `)
  ensureColumns(handle)
  handle.exec('CREATE INDEX IF NOT EXISTS runs_started ON runs (started_at DESC)')
  handle.exec('CREATE INDEX IF NOT EXISTS runs_workflow ON runs (workflow_id, started_at DESC)')
  db = handle
  return handle
}

function toRun(row: RunRow): StoredRun {
  const run: StoredRun = {
    id: row.id,
    workflowId: row.workflow_id,
    at: row.started_at,
    ok: row.ok === 1
  }
  if (row.task_id) run.taskId = row.task_id
  if (row.task_name) run.taskName = row.task_name
  if (row.cancelled) run.cancelled = row.cancelled === 1
  if (typeof row.duration_ms === 'number') run.durationMs = row.duration_ms
  if (row.target_url) run.targetUrl = row.target_url
  if (row.workflow_name) run.title = row.workflow_name
  if (row.node) run.node = row.node
  if (row.error) run.error = row.error
  if (row.screenshot) run.screenshot = row.screenshot
  if (row.outputs) {
    try {
      run.outputs = JSON.parse(row.outputs) as Record<string, unknown>
    } catch {
      /* 坏行就当没有 outputs */
    }
  }
  if (row.files) {
    try {
      const files = JSON.parse(row.files) as unknown
      if (Array.isArray(files)) run.files = files.map(String)
    } catch {
      /* 同上 */
    }
  }
  if (row.artifacts) {
    try {
      const parsed = JSON.parse(row.artifacts) as unknown
      if (Array.isArray(parsed)) run.artifacts = parsed as WorkflowArtifact[]
    } catch {
      /* 同上 */
    }
  } else if ((run.files && run.files.length > 0) || run.outputs) {
    const derived = collectArtifacts(run.files ?? [], run.outputs)
    if (derived.length > 0) run.artifacts = derived
  }
  if (row.logs) {
    try {
      const parsed = JSON.parse(row.logs) as unknown
      if (Array.isArray(parsed)) run.logs = parsed as WorkflowLogEntry[]
    } catch {
      /* 同上 */
    }
  }
  return run
}

export function listRuns(limit = MAX_RUNS): StoredRun[] {
  const rows = open().prepare('SELECT * FROM runs ORDER BY started_at DESC LIMIT ?').all(limit) as unknown as RunRow[]
  return rows.map(toRun)
}

export function insertRun(run: StoredRun): void {
  open()
    .prepare(
      `INSERT OR REPLACE INTO runs
         (id, workflow_id, task_id, task_name, workflow_name, node, ok, cancelled, duration_ms, target_url, error, screenshot, started_at, outputs, files, artifacts, logs)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      run.id,
      run.workflowId,
      run.taskId ?? null,
      run.taskName ?? null,
      run.title ?? null,
      run.node ?? null,
      run.ok ? 1 : 0,
      run.cancelled ? 1 : 0,
      run.durationMs ?? null,
      run.targetUrl ?? null,
      run.error ?? null,
      run.screenshot ?? null,
      run.at,
      run.outputs === undefined ? null : JSON.stringify(run.outputs),
      run.files === undefined ? null : JSON.stringify(run.files),
      run.artifacts === undefined ? null : JSON.stringify(run.artifacts),
      run.logs === undefined ? null : JSON.stringify(run.logs)
    )
}

/** 只保留最新的 N 条；返回删掉的行数。 */
export function trimRuns(keep = MAX_RUNS): number {
  const handle = open()
  const result = handle
    .prepare('DELETE FROM runs WHERE id NOT IN (SELECT id FROM runs ORDER BY started_at DESC LIMIT ?)')
    .run(keep)
  return Number(result.changes ?? 0)
}

export function clearRuns(): void {
  open().exec('DELETE FROM runs')
}

export function countRuns(): number {
  const row = open().prepare('SELECT COUNT(*) AS total FROM runs').get() as { total: number } | undefined
  return Number(row?.total ?? 0)
}

export function migrateRunsJson(file: string): { moved: number; skipped: boolean } {
  if (!existsSync(file)) return { moved: 0, skipped: false }
  let raw: unknown
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'))
  } catch (error) {
    const quarantine = `${file}.corrupt-${Date.now()}`
    try {
      renameSync(file, quarantine)
    } catch {
      /* 改不了名就原地留着 */
    }
    console.error(`[runs] ${file} is not valid JSON, quarantined as ${quarantine}`, error)
    return { moved: 0, skipped: true }
  }
  if (!Array.isArray(raw)) {
    console.error(`[runs] ${file} is not an array, left untouched`)
    return { moved: 0, skipped: true }
  }
  let moved = 0
  for (const item of raw as StoredRun[]) {
    if (!item || typeof item.id !== 'string' || typeof item.workflowId !== 'string' || typeof item.at !== 'number') continue
    insertRun(item)
    moved += 1
  }
  trimRuns()
  try {
    renameSync(file, `${file}.migrated`)
  } catch (error) {
    console.error('[runs] renamed failed after import', error)
  }
  return { moved, skipped: false }
}
