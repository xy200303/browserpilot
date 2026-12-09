import { app } from 'electron'
import { createHash } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  unlinkSync,
  utimesSync,
  writeFileSync
} from 'fs'
import { join } from 'path'
import type { WorkflowApp, WorkflowScript } from '@shared/types'
import { readJsonOr } from './json-file'
import { parseWorkflowScript } from './workflow-parser'
import { transpileLegacyWorkflowToJs } from './workflow-transpile'
import { mt } from '../i18n'

/**
 * Workflow 2.0 single-file storage: `<userData>/workflows/<slug>.js`.
 * Legacy `<slug>.json` files are automatically transpiled to `<slug>.js` and backed up as `<slug>.legacy.json`.
 */
const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const MAX_SLUG = 64

export function workflowsDir(): string {
  return join(app.getPath('userData'), 'workflows')
}

export function isWorkflowSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value)
}

export function slugFromName(name: string): string {
  if (/^[\x20-\x7e]+$/.test(name)) {
    const ascii = name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SLUG)
    if (SLUG_PATTERN.test(ascii)) return ascii
  }
  return `wf-${createHash('sha1').update(name).digest('hex').slice(0, 8)}`
}

function writeTextAtomic(filePath: string, content: string): void {
  const dir = workflowsDir()
  mkdirSync(dir, { recursive: true })
  const tmp = `${filePath}.${process.pid}.${Date.now()}.tmp`
  writeFileSync(tmp, content, 'utf8')
  renameSync(tmp, filePath)
}

type Entry = { doc: WorkflowScript; mtime: number }

let cache: Map<string, Entry> | null = null
let sortedListCache: WorkflowScript[] | null = null
let cacheStamp = -1
let lastStampCheckAt = 0

function dirStamp(): number {
  const now = Date.now()
  if (cache && now - lastStampCheckAt < 2_000) return cacheStamp
  lastStampCheckAt = now
  try {
    return statSync(workflowsDir()).mtimeMs
  } catch {
    return 0
  }
}

function migrateJsonFilesInDir(dir: string): number {
  if (!existsSync(dir)) return 0
  let count = 0
  for (const entry of readdirSync(dir)) {
    if (!entry.endsWith('.json') || entry.endsWith('.legacy.json')) continue
    const slug = entry.slice(0, -'.json'.length)
    if (!isWorkflowSlug(slug)) continue
    const jsonPath = join(dir, entry)
    const jsPath = join(dir, `${slug}.js`)
    const backupPath = join(dir, `${slug}.legacy.json`)
    try {
      const st = statSync(jsonPath)
      const parsed = readJsonOr<WorkflowApp | null>(jsonPath, null)
      if (parsed && typeof parsed === 'object' && parsed.workflow?.graph && !existsSync(jsPath)) {
        const transpiled = transpileLegacyWorkflowToJs({ ...parsed, slug })
        writeTextAtomic(jsPath, transpiled.code)
        try {
          const mtimeSec = st.mtimeMs / 1000
          utimesSync(jsPath, mtimeSec, mtimeSec)
        } catch {
          /* ignore utimes failure */
        }
        count += 1
      }
      if (existsSync(jsPath)) {
        try {
          if (existsSync(backupPath)) unlinkSync(backupPath)
          renameSync(jsonPath, backupPath)
        } catch {
          /* ignore backup rename failure */
        }
      }
    } catch (err) {
      console.warn('[workflow] failed to transpile legacy json:', entry, err)
    }
  }
  return count
}

function loadAll(): Map<string, Entry> {
  const dir = workflowsDir()
  migrateJsonFilesInDir(dir)
  const stamp = dirStamp()
  if (cache && stamp === cacheStamp) return cache

  const next = new Map<string, Entry>()
  if (existsSync(dir)) {
    for (const entry of readdirSync(dir)) {
      if (!entry.endsWith('.js')) continue
      const slug = entry.slice(0, -'.js'.length)
      if (!isWorkflowSlug(slug)) continue
      const full = join(dir, entry)
      let mtime = 0
      try {
        mtime = statSync(full).mtimeMs
      } catch {
        continue
      }
      try {
        const rawCode = readFileSync(full, 'utf8')
        const doc = parseWorkflowScript(rawCode, { slug })
        next.set(slug, { doc, mtime })
      } catch (err) {
        console.warn('[workflow] skipping invalid workflow script:', entry, err)
      }
    }
  }
  cache = next
  sortedListCache = null
  cacheStamp = stamp
  return cache
}

function invalidate(): void {
  cache = null
  sortedListCache = null
  cacheStamp = -1
  lastStampCheckAt = 0
}

export function listWorkflows(): WorkflowScript[] {
  const all = loadAll()
  if (sortedListCache) return sortedListCache
  sortedListCache = [...all.entries()]
    .sort((a, b) => b[1].mtime - a[1].mtime || a[0].localeCompare(b[0]))
    .map(([, entry]) => entry.doc)
  return sortedListCache
}

export function findWorkflow(key: string): WorkflowScript | undefined {
  const all = loadAll()
  const direct = all.get(key)
  if (direct) return direct.doc
  for (const entry of all.values()) {
    if (entry.doc.id === key || entry.doc.meta.name === key) return entry.doc
  }
  return undefined
}

export type SaveWorkflowOptions = {
  slug?: string
  fallbackName?: string
  existingId?: string
  onConflict?: 'error' | 'overwrite'
}

export function saveWorkflowCode(code: string, options: SaveWorkflowOptions = {}): WorkflowScript {
  const tempSlug = options.slug && isWorkflowSlug(options.slug) ? options.slug : 'temp-parse'
  const preview = parseWorkflowScript(code, {
    slug: tempSlug,
    fallbackName: options.fallbackName,
    existingId: options.existingId
  })

  const byName = listWorkflows().find((item) => item.meta.name === preview.meta.name)
  const slug = options.slug ?? byName?.slug ?? slugFromName(preview.meta.name)
  if (!isWorkflowSlug(slug)) throw new Error(mt('main.wf.slugInvalid', { slug }))

  const existing = loadAll().get(slug)
  if (
    existing &&
    existing.doc.meta.name !== preview.meta.name &&
    (options.onConflict ?? 'error') === 'error'
  ) {
    throw new Error(mt('main.wf.slugConflict', { slug, name: existing.doc.meta.name }))
  }

  const finalDoc = parseWorkflowScript(code, {
    slug,
    fallbackName: preview.meta.name,
    existingId: options.existingId ?? existing?.doc.id ?? byName?.id
  })

  writeTextAtomic(join(workflowsDir(), `${slug}.js`), finalDoc.code)
  invalidate()
  return finalDoc
}

export function removeWorkflow(key: string): WorkflowScript {
  const found = findWorkflow(key)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: key }))
  const slug = found.slug
  if (!isWorkflowSlug(slug)) throw new Error(mt('main.wf.slugInvalid', { slug }))
  try {
    unlinkSync(join(workflowsDir(), `${slug}.js`))
  } catch {
    /* already removed */
  }
  invalidate()
  return found
}

export function migrateLegacyWorkflows(): { moved: number; renamed: string[] } {
  const dir = workflowsDir()
  let moved = migrateJsonFilesInDir(dir)
  const renamed: string[] = []

  const legacy = join(app.getPath('userData'), 'workflows.json')
  if (!existsSync(legacy)) return { moved, renamed }
  const list = readJsonOr<WorkflowApp[]>(legacy, [])
  if (!Array.isArray(list) || list.length === 0) {
    try {
      renameSync(legacy, `${legacy}.migrated`)
    } catch {
      /* ignore */
    }
    return { moved, renamed }
  }

  const taken = new Set<string>(
    existsSync(dir)
      ? readdirSync(dir)
          .filter((name) => name.endsWith('.js'))
          .map((name) => name.slice(0, -'.js'.length))
      : []
  )

  for (let i = list.length - 1; i >= 0; i -= 1) {
    const item = list[i]
    if (!item || typeof item !== 'object' || !item.app?.name || !item.workflow?.graph) continue
    const base = isWorkflowSlug(item.slug) ? item.slug : slugFromName(item.app.name)
    let slug = base
    let n = 2
    while (taken.has(slug)) {
      const suffix = `-${n}`
      slug = `${base.slice(0, MAX_SLUG - suffix.length)}${suffix}`
      n += 1
    }
    if (slug !== base) renamed.push(`${item.app.name} -> ${slug}`)
    const transpiled = transpileLegacyWorkflowToJs({ ...item, slug })
    saveWorkflowCode(transpiled.code, { slug, existingId: item.id, onConflict: 'overwrite' })
    taken.add(slug)
    moved += 1
  }
  try {
    renameSync(legacy, `${legacy}.migrated`)
  } catch {
    /* ignore */
  }
  return { moved, renamed }
}
