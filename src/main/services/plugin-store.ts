import { app } from 'electron'
import { createHash } from 'crypto'
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
  writeFileSync
} from 'fs'
import { join, resolve, sep } from 'path'
import type {
  InstalledPlugin,
  InstalledPluginTask,
  PluginManifest,
  WorkflowParam,
  WorkflowParamType,
  WorkflowTargetMode
} from '@shared/types'
import { normalizeMatchPattern } from '@shared/workflow-match'
import { createId } from '../ids'
import { mt } from '../i18n'
import { extractZipEntriesToDir, packDirToZipBuffer, readZipBuffer } from './zip-archive'

const SLUG_PATTERN = /^[a-z0-9][a-z0-9-]{0,63}$/
const TASK_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/
const MAX_SLUG = 64
const VALID_PARAM_TYPES = new Set<WorkflowParamType>([
  'text',
  'number',
  'time',
  'time-range',
  'select',
  'checkbox'
])
const VALID_TARGET_MODES = new Set<WorkflowTargetMode>(['auto', 'new-tab', 'active-page', 'pure'])

export function pluginsDir(): string {
  return join(app.getPath('userData'), 'plugins')
}

export function pluginDataRootDir(): string {
  return join(app.getPath('userData'), 'plugin-data')
}

export function pluginDataDir(slug: string): string {
  if (!isPluginSlug(slug)) throw new Error(mt('main.wf.slugInvalid', { slug }))
  return join(pluginDataRootDir(), slug)
}

export function isPluginSlug(value: unknown): value is string {
  return typeof value === 'string' && SLUG_PATTERN.test(value)
}

export function isTaskId(value: unknown): value is string {
  return typeof value === 'string' && TASK_ID_PATTERN.test(value)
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
  return `plg-${createHash('sha1').update(name).digest('hex').slice(0, 8)}`
}

function taskIdFromName(name: string, index: number): string {
  if (/^[\x20-\x7e]+$/.test(name)) {
    const ascii = name
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, MAX_SLUG)
    if (TASK_ID_PATTERN.test(ascii)) return ascii
  }
  return `task-${index + 1}`
}

export function normalizePluginParams(raw: unknown): WorkflowParam[] {
  if (!Array.isArray(raw)) return []
  const out: WorkflowParam[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue
    const rec = item as Record<string, unknown>
    const name = typeof rec.name === 'string' ? rec.name.trim() : typeof rec.variable === 'string' ? rec.variable.trim() : ''
    if (!name || seen.has(name)) continue
    seen.add(name)
    const rawType = typeof rec.type === 'string' ? (rec.type.trim() as WorkflowParamType) : 'text'
    const type: WorkflowParamType = VALID_PARAM_TYPES.has(rawType) ? rawType : 'text'
    const options = Array.isArray(rec.options)
      ? rec.options.map((v) => String(v ?? '').trim()).filter(Boolean)
      : []
    const label = typeof rec.label === 'string' && rec.label.trim() ? rec.label.trim() : undefined
    const description =
      typeof rec.description === 'string' && rec.description.trim()
        ? rec.description.trim()
        : label
    const defaultValue =
      rec.defaultValue !== undefined && rec.defaultValue !== null
        ? String(rec.defaultValue)
        : rec.default !== undefined && rec.default !== null
          ? String(rec.default)
          : undefined
    out.push({
      name,
      ...(label ? { label } : {}),
      ...(description ? { description } : {}),
      type,
      ...(defaultValue !== undefined ? { defaultValue } : {}),
      required: rec.required !== false,
      options
    })
  }
  return out
}

export function normalizePluginTasks(
  rawTasks: unknown,
  fallback: {
    name: string
    description: string
    matches?: string[]
    targetMode?: WorkflowTargetMode
    params: WorkflowParam[]
  }
): InstalledPluginTask[] {
  const out: InstalledPluginTask[] = []
  const seen = new Set<string>()
  if (Array.isArray(rawTasks)) {
    rawTasks.forEach((entry, idx) => {
      if (!entry || typeof entry !== 'object') return
      const rec = entry as Record<string, unknown>
      const rawName = typeof rec.name === 'string' && rec.name.trim() ? rec.name.trim() : ''
      const rawId = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : ''
      const id = isTaskId(rawId) ? rawId : taskIdFromName(rawName || rawId || `task-${idx + 1}`, idx)
      if (seen.has(id)) return
      seen.add(id)
      const name = rawName || id
      const description = typeof rec.description === 'string' ? rec.description.trim() : ''
      const matches = Array.isArray(rec.matches)
        ? rec.matches.map((m) => normalizeMatchPattern(String(m ?? ''))).filter(Boolean)
        : undefined
      const rawMode = typeof rec.targetMode === 'string' ? (rec.targetMode.trim() as WorkflowTargetMode) : undefined
      const targetMode = rawMode && VALID_TARGET_MODES.has(rawMode) ? rawMode : undefined
      const params = normalizePluginParams(rec.params)
      out.push({
        id,
        name,
        description,
        ...(matches && matches.length > 0 ? { matches } : {}),
        ...(targetMode ? { targetMode } : {}),
        params
      })
    })
  }
  if (out.length === 0) {
    out.push({
      id: 'default',
      name: fallback.name,
      description: fallback.description,
      ...(fallback.matches && fallback.matches.length > 0 ? { matches: fallback.matches } : {}),
      ...(fallback.targetMode ? { targetMode: fallback.targetMode } : {}),
      params: fallback.params
    })
  }
  return out
}

export function splitPluginTaskRef(rawKey: string, explicitTask?: string): { pluginKey: string; taskKey?: string } {
  const cleanExplicit = typeof explicitTask === 'string' && explicitTask.trim() ? explicitTask.trim() : undefined
  const trimmed = String(rawKey || '').trim()
  if (cleanExplicit) return { pluginKey: trimmed, taskKey: cleanExplicit }
  const sepIndex = trimmed.search(/[/:]/)
  if (sepIndex > 0 && sepIndex < trimmed.length - 1) {
    return {
      pluginKey: trimmed.slice(0, sepIndex).trim(),
      taskKey: trimmed.slice(sepIndex + 1).trim()
    }
  }
  return { pluginKey: trimmed }
}

export function resolvePluginTask(doc: InstalledPlugin, requestedTask?: string): InstalledPluginTask {
  const tasks = doc.manifest.tasks
  const cleanTask = typeof requestedTask === 'string' && requestedTask.trim() ? requestedTask.trim() : ''
  const formatAvailable = (): string => tasks.map((t) => `${t.id}（${t.name}）`).join('、')

  if (cleanTask) {
    const found = tasks.find((t) => t.id === cleanTask || t.name === cleanTask)
    if (!found) {
      throw new Error(mt('main.wf.noTask', { name: doc.manifest.name, task: cleanTask, list: formatAvailable() }))
    }
    return found
  }

  if (tasks.length === 1) {
    return tasks[0]
  }

  if (doc.manifest.defaultTask) {
    const def = tasks.find((t) => t.id === doc.manifest.defaultTask)
    if (def) return def
  }

  throw new Error(mt('main.wf.taskRequired', { name: doc.manifest.name, list: formatAvailable() }))
}

function countFilesInDir(dir: string): number {
  if (!existsSync(dir)) return 0
  let total = 0
  for (const entry of readdirSync(dir)) {
    if (entry === '.DS_Store') continue
    const full = join(dir, entry)
    try {
      const st = statSync(full)
      if (st.isDirectory()) total += countFilesInDir(full)
      else if (st.isFile()) total += 1
    } catch {
      /* ignore */
    }
  }
  return total
}

function resolveMainEntryRelative(manifestMain: unknown, hasFile: (relPath: string) => boolean): string {
  if (typeof manifestMain === 'string' && manifestMain.trim()) {
    const clean = manifestMain.replace(/\\/g, '/').replace(/^\.?\//, '').trim()
    if (clean && !clean.includes('..') && hasFile(clean)) return clean
  }
  for (const candidate of ['dist/index.js', 'dist/index.cjs', 'index.js', 'index.cjs']) {
    if (hasFile(candidate)) return candidate
  }
  throw new Error(mt('main.wf.entryMissing'))
}

function parseManifestObject(raw: unknown, fallbackSlug: string, existingId?: string): {
  id: string
  manifest: InstalledPlugin['manifest']
} {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new Error(mt('main.wf.badManifest'))
  }
  const rec = raw as Record<string, unknown>
  const name = typeof rec.name === 'string' ? rec.name.trim() : ''
  if (!name) throw new Error(mt('main.wf.nameRequired'))

  const version = typeof rec.version === 'string' && rec.version.trim() ? rec.version.trim() : '1.0.0'
  const description = typeof rec.description === 'string' ? rec.description.trim() : ''
  const author = typeof rec.author === 'string' && rec.author.trim() ? rec.author.trim() : 'BrowserPilot'
  const category = typeof rec.category === 'string' ? rec.category.trim() : ''
  const site = typeof rec.site === 'string' && rec.site.trim() ? rec.site.trim() : undefined
  const icon = typeof rec.icon === 'string' ? rec.icon.trim() : ''
  const main = typeof rec.main === 'string' && rec.main.trim() ? rec.main.replace(/\\/g, '/').replace(/^\.?\//, '').trim() : 'dist/index.js'

  const matches = Array.isArray(rec.matches)
    ? rec.matches.map((m) => normalizeMatchPattern(String(m ?? ''))).filter(Boolean)
    : undefined
  const rawMode = typeof rec.targetMode === 'string' ? (rec.targetMode.trim() as WorkflowTargetMode) : undefined
  const targetMode = rawMode && VALID_TARGET_MODES.has(rawMode) ? rawMode : undefined
  const topParams = normalizePluginParams(rec.params)
  const tasks = normalizePluginTasks(rec.tasks, {
    name,
    description,
    matches,
    targetMode,
    params: topParams
  })
  const rawDefaultTask = typeof rec.defaultTask === 'string' ? rec.defaultTask.trim() : ''
  const defaultTask =
    rawDefaultTask && tasks.some((t) => t.id === rawDefaultTask)
      ? rawDefaultTask
      : tasks.length === 1
        ? tasks[0].id
        : undefined
  const primaryParams = tasks.length === 1 ? tasks[0].params : topParams

  const id =
    existingId ||
    (typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `plg-${createHash('sha1').update(fallbackSlug).digest('hex').slice(0, 10)}`)

  return {
    id,
    manifest: {
      name,
      version,
      description,
      author,
      category,
      ...(site ? { site } : {}),
      icon,
      main,
      ...(matches && matches.length > 0 ? { matches } : {}),
      ...(targetMode ? { targetMode } : {}),
      params: primaryParams,
      ...(defaultTask ? { defaultTask } : {}),
      tasks
    }
  }
}

type CacheEntry = { doc: InstalledPlugin; mtime: number }

let cache: Map<string, CacheEntry> | null = null
let sortedListCache: InstalledPlugin[] | null = null
let cacheStamp = -1
let lastStampCheckAt = 0
let seededChecked = false

function bundledMarketDir(): string | null {
  const candidates = [
    join(app.getAppPath(), 'market'),
    join(process.resourcesPath || '', 'market')
  ]
  for (const dir of candidates) {
    if (dir && existsSync(join(dir, 'index.json'))) return dir
  }
  return null
}

function seedBundledPluginsOnce(): void {
  if (seededChecked) return
  seededChecked = true
  const root = pluginsDir()
  const marker = join(root, '.seeded')
  if (existsSync(marker)) return
  mkdirSync(root, { recursive: true })
  const hasExisting = readdirSync(root).some((item) => !item.startsWith('.') && isPluginSlug(item))
  if (!hasExisting) {
    const marketDir = bundledMarketDir()
    if (marketDir) {
      for (const file of readdirSync(marketDir)) {
        if (!file.endsWith('.zip')) continue
        const slug = file.slice(0, -'.zip'.length)
        try {
          const buf = readFileSync(join(marketDir, file))
          installPluginZipBuffer(buf, { slug: isPluginSlug(slug) ? slug : undefined, onConflict: 'overwrite' })
        } catch (err) {
          console.warn('[plugin] failed to seed starter plugin:', file, err)
        }
      }
    }
  }
  try {
    writeFileSync(marker, `${Date.now()}\n`, 'utf8')
  } catch {
    /* ignore */
  }
}

function dirStamp(): number {
  const now = Date.now()
  if (cache && now - lastStampCheckAt < 2_000) return cacheStamp
  lastStampCheckAt = now
  try {
    return statSync(pluginsDir()).mtimeMs
  } catch {
    return 0
  }
}

function loadPluginFromDir(slug: string, dir: string): InstalledPlugin | null {
  const manifestPath = join(dir, 'manifest.json')
  if (!existsSync(manifestPath)) return null
  const raw = JSON.parse(readFileSync(manifestPath, 'utf8')) as PluginManifest
  const mainRel = resolveMainEntryRelative(raw.main, (rel) => existsSync(join(dir, ...rel.split('/'))))
  const parsed = parseManifestObject({ ...raw, main: mainRel }, slug)
  const rootResolved = resolve(dir)
  const entryPath = resolve(rootResolved, ...mainRel.split('/'))
  if (!entryPath.startsWith(`${rootResolved}${sep}`)) return null
  const assetCount = countFilesInDir(join(dir, 'assets'))
  return {
    id: parsed.id,
    slug,
    dir: rootResolved,
    entryPath,
    assetCount,
    manifest: parsed.manifest
  }
}

function loadAll(): Map<string, CacheEntry> {
  seedBundledPluginsOnce()
  const dir = pluginsDir()
  const stamp = dirStamp()
  if (cache && stamp === cacheStamp) return cache

  const next = new Map<string, CacheEntry>()
  if (existsSync(dir)) {
    for (const entry of readdirSync(dir)) {
      if (entry.startsWith('.') || entry.includes('.tmp-') || entry.includes('.bak-')) continue
      if (!isPluginSlug(entry)) continue
      const fullDir = join(dir, entry)
      let st
      try {
        st = statSync(fullDir)
      } catch {
        continue
      }
      if (!st.isDirectory()) continue
      try {
        const doc = loadPluginFromDir(entry, fullDir)
        if (doc) {
          const manifestMtime = statSync(join(fullDir, 'manifest.json')).mtimeMs
          next.set(entry, { doc, mtime: manifestMtime || st.mtimeMs })
        }
      } catch (err) {
        console.warn('[plugin] skipping invalid plugin directory:', entry, err)
      }
    }
  }
  cache = next
  sortedListCache = null
  cacheStamp = stamp
  return cache
}

export function invalidatePluginCache(): void {
  cache = null
  sortedListCache = null
  cacheStamp = -1
  lastStampCheckAt = 0
}

export function listPlugins(): InstalledPlugin[] {
  const all = loadAll()
  if (sortedListCache) return sortedListCache
  sortedListCache = [...all.entries()]
    .sort((a, b) => b[1].mtime - a[1].mtime || a[0].localeCompare(b[0]))
    .map(([, entry]) => entry.doc)
  return sortedListCache
}

export function findPlugin(key: string): InstalledPlugin | undefined {
  const { pluginKey } = splitPluginTaskRef(key)
  const trimmed = String(pluginKey || '').trim()
  if (!trimmed) return undefined
  const all = loadAll()
  const direct = all.get(trimmed)
  if (direct) return direct.doc
  for (const entry of all.values()) {
    if (entry.doc.id === trimmed || entry.doc.manifest.name === trimmed) return entry.doc
  }
  return undefined
}

export type StagedPluginInstall = {
  plugin: InstalledPlugin
  previous?: InstalledPlugin
  dataExistedBefore: boolean
  commit: () => void
  rollback: () => void
}

export function stagePluginZipBuffer(
  zipBytes: Buffer,
  options: { slug?: string; onConflict?: 'error' | 'overwrite' } = {}
): StagedPluginInstall {
  let entries: Map<string, Buffer>
  try {
    entries = readZipBuffer(zipBytes)
  } catch {
    throw new Error(mt('main.wf.invalidZip'))
  }

  const manifestBuf = entries.get('manifest.json')
  if (!manifestBuf) {
    throw new Error(mt('main.wf.manifestMissing'))
  }

  let rawManifest: PluginManifest
  try {
    rawManifest = JSON.parse(manifestBuf.toString('utf8').replace(/^\uFEFF/, '')) as PluginManifest
  } catch {
    throw new Error(mt('main.wf.badManifest'))
  }

  const mainRel = resolveMainEntryRelative(rawManifest.main, (rel) => entries.has(rel))
  const rawName = typeof rawManifest.name === 'string' ? rawManifest.name.trim() : ''
  if (!rawName) throw new Error(mt('main.wf.nameRequired'))

  const byName = listPlugins().find((item) => item.manifest.name === rawName)
  const declaredSlug =
    typeof rawManifest.slug === 'string' && isPluginSlug(rawManifest.slug.trim())
      ? rawManifest.slug.trim()
      : undefined
  const slug = options.slug ?? declaredSlug ?? byName?.slug ?? slugFromName(rawName)
  if (!isPluginSlug(slug)) throw new Error(mt('main.wf.slugInvalid', { slug }))

  const existingAtSlug = loadAll().get(slug)?.doc
  if (
    existingAtSlug &&
    existingAtSlug.manifest.name !== rawName &&
    (options.onConflict ?? 'overwrite') === 'error'
  ) {
    throw new Error(mt('main.wf.slugConflict', { slug, name: existingAtSlug.manifest.name }))
  }

  const preservedId = existingAtSlug?.id ?? byName?.id ?? createId('plg')
  const normalized = parseManifestObject({ ...rawManifest, main: mainRel }, slug, preservedId)

  const normalizedManifestJson: PluginManifest = {
    id: normalized.id,
    slug,
    name: normalized.manifest.name,
    version: normalized.manifest.version,
    description: normalized.manifest.description,
    author: normalized.manifest.author,
    ...(normalized.manifest.category ? { category: normalized.manifest.category } : {}),
    ...(normalized.manifest.site ? { site: normalized.manifest.site } : {}),
    ...(normalized.manifest.icon ? { icon: normalized.manifest.icon } : {}),
    main: normalized.manifest.main,
    ...(normalized.manifest.matches ? { matches: normalized.manifest.matches } : {}),
    ...(normalized.manifest.targetMode ? { targetMode: normalized.manifest.targetMode } : {}),
    ...(normalized.manifest.defaultTask ? { defaultTask: normalized.manifest.defaultTask } : {}),
    tasks: normalized.manifest.tasks,
    params: normalized.manifest.params
  }
  entries.set('manifest.json', Buffer.from(`${JSON.stringify(normalizedManifestJson, null, 2)}\n`, 'utf8'))

  const root = pluginsDir()
  mkdirSync(root, { recursive: true })
  const stamp = `${process.pid}-${Date.now()}`
  const stagingDir = join(root, `${slug}.tmp-${stamp}`)
  const backupDir = join(root, `${slug}.bak-${stamp}`)
  const targetDir = join(root, slug)
  const dataExistedBefore = existsSync(pluginDataDir(slug))

  try {
    extractZipEntriesToDir(entries, stagingDir)
    if (existsSync(targetDir)) {
      renameSync(targetDir, backupDir)
    }
    renameSync(stagingDir, targetDir)
  } catch (err) {
    try {
      if (existsSync(stagingDir)) rmSync(stagingDir, { recursive: true, force: true })
      if (!existsSync(targetDir) && existsSync(backupDir)) renameSync(backupDir, targetDir)
    } catch {
      /* ignore */
    }
    throw err
  }

  invalidatePluginCache()
  const loaded = findPlugin(slug)
  if (!loaded) {
    try {
      if (existsSync(targetDir)) rmSync(targetDir, { recursive: true, force: true })
      if (existsSync(backupDir)) renameSync(backupDir, targetDir)
    } catch {
      /* ignore */
    }
    invalidatePluginCache()
    throw new Error(mt('main.wf.badManifest'))
  }

  return {
    plugin: loaded,
    previous: existingAtSlug,
    dataExistedBefore,
    commit: () => {
      try {
        if (existsSync(backupDir)) rmSync(backupDir, { recursive: true, force: true })
      } catch {
        /* ignore */
      }
    },
    rollback: () => {
      try {
        if (existsSync(targetDir)) rmSync(targetDir, { recursive: true, force: true })
        if (existsSync(backupDir)) renameSync(backupDir, targetDir)
        if (!dataExistedBefore) {
          const dDir = pluginDataDir(slug)
          if (existsSync(dDir)) rmSync(dDir, { recursive: true, force: true })
        }
      } catch {
        /* ignore */
      }
      invalidatePluginCache()
    }
  }
}

export function installPluginZipBuffer(
  zipBytes: Buffer,
  options: { slug?: string; onConflict?: 'error' | 'overwrite' } = {}
): InstalledPlugin {
  const staged = stagePluginZipBuffer(zipBytes, options)
  staged.commit()
  return staged.plugin
}

export function installPluginZipFile(
  filePath: string,
  options: { slug?: string; onConflict?: 'error' | 'overwrite' } = {}
): InstalledPlugin {
  if (!existsSync(filePath)) throw new Error(mt('main.wf.emptyFile'))
  const buf = readFileSync(filePath)
  if (!buf.length) throw new Error(mt('main.wf.emptyFile'))
  return installPluginZipBuffer(buf, options)
}

export function exportPluginZip(key: string, destPath?: string): { path: string; plugin: InstalledPlugin } {
  const doc = findPlugin(key)
  if (!doc) throw new Error(mt('main.wf.noWorkflow', { id: key }))
  const safeName = doc.manifest.name.replace(/[\\/:*?"<>|]/g, '_')
  const finalDest =
    destPath ||
    join(app.getPath('userData'), 'exports', `${safeName.endsWith('.zip') ? safeName : `${safeName}.zip`}`)
  mkdirSync(resolve(finalDest, '..'), { recursive: true })
  const zipBuf = packDirToZipBuffer(doc.dir)
  writeFileSync(finalDest, zipBuf)
  return { path: finalDest, plugin: doc }
}

export function removePlugin(key: string, options: { keepData?: boolean } = {}): InstalledPlugin {
  const found = findPlugin(key)
  if (!found) throw new Error(mt('main.wf.noWorkflow', { id: key }))
  if (!isPluginSlug(found.slug)) throw new Error(mt('main.wf.slugInvalid', { slug: found.slug }))
  const targetDir = join(pluginsDir(), found.slug)
  if (existsSync(targetDir)) {
    rmSync(targetDir, { recursive: true, force: true })
  }
  if (!options.keepData) {
    const dataDir = pluginDataDir(found.slug)
    if (existsSync(dataDir)) {
      rmSync(dataDir, { recursive: true, force: true })
    }
  }
  invalidatePluginCache()
  return found
}
