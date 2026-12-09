import { shell } from 'electron'
import { closeSync, existsSync, openSync, readFileSync, readSync, statSync } from 'fs'
import { basename, extname, isAbsolute } from 'path'
import type { ArtifactPreview, WorkflowArtifact, WorkflowArtifactKind } from '@shared/types'

function kindFromExt(ext: string): WorkflowArtifactKind {
  const clean = ext.toLowerCase()
  if (clean === '.csv' || clean === '.tsv') return 'csv'
  if (clean === '.json' || clean === '.jsonl') return 'json'
  if (clean === '.md' || clean === '.txt' || clean === '.log') return 'markdown'
  if (clean === '.mp4' || clean === '.webm' || clean === '.mov' || clean === '.mkv') return 'video'
  if (clean === '.png' || clean === '.jpg' || clean === '.jpeg' || clean === '.webp' || clean === '.gif' || clean === '.svg') return 'image'
  if (clean === '.mp3' || clean === '.m4a' || clean === '.wav' || clean === '.ogg') return 'audio'
  if (clean === '.zip' || clean === '.gz' || clean === '.tar' || clean === '.7z') return 'archive'
  return 'file'
}

export function buildArtifact(filePath: string): WorkflowArtifact | null {
  if (!filePath || typeof filePath !== 'string') return null
  const trimmed = filePath.trim()
  if (!trimmed || !isAbsolute(trimmed)) return null
  try {
    if (!existsSync(trimmed)) return null
    const st = statSync(trimmed)
    if (!st.isFile()) return null
    const ext = extname(trimmed).toLowerCase()
    return {
      path: trimmed,
      name: basename(trimmed),
      ext: ext ? ext.slice(1).toUpperCase() : 'FILE',
      kind: kindFromExt(ext),
      bytes: st.size
    }
  } catch {
    return null
  }
}

function harvestPaths(value: unknown, bucket: Set<string>, depth = 0): void {
  if (depth > 3 || value == null) return
  if (typeof value === 'string') {
    if (value.length > 2 && value.length < 512 && isAbsolute(value.trim())) {
      bucket.add(value.trim())
    }
    return
  }
  if (Array.isArray(value)) {
    for (const item of value.slice(0, 30)) harvestPaths(item, bucket, depth + 1)
    return
  }
  if (typeof value === 'object') {
    for (const item of Object.values(value as Record<string, unknown>).slice(0, 30)) {
      harvestPaths(item, bucket, depth + 1)
    }
  }
}

export function collectArtifacts(explicitFiles: readonly string[], outputs?: Record<string, unknown>): WorkflowArtifact[] {
  const candidates = new Set<string>()
  for (const file of explicitFiles) {
    if (typeof file === 'string' && file.trim()) candidates.add(file.trim())
  }
  if (outputs) harvestPaths(outputs, candidates)
  const out: WorkflowArtifact[] = []
  for (const candidate of candidates) {
    const built = buildArtifact(candidate)
    if (built) out.push(built)
  }
  return out
}

function readHeadUtf8(filePath: string, maxBytes: number): { text: string; truncated: boolean } {
  const st = statSync(filePath)
  const size = st.size
  const toRead = Math.min(size, maxBytes)
  const buf = Buffer.alloc(toRead)
  const fd = openSync(filePath, 'r')
  try {
    const bytesRead = readSync(fd, buf, 0, toRead, 0)
    const text = buf.subarray(0, bytesRead).toString('utf8').replace(/^\uFEFF/, '')
    return { text, truncated: size > bytesRead }
  } finally {
    closeSync(fd)
  }
}

function parseDelimited(text: string, delimiter: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i += 1
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
      continue
    }
    if (ch === '"') {
      inQuotes = true
    } else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\r') {
      if (text[i + 1] === '\n') i += 1
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else {
      cell += ch
    }
  }
  if (cell.length > 0 || row.length > 0) {
    row.push(cell)
    rows.push(row)
  }
  return rows.filter((r) => r.some((c) => c !== ''))
}

function imageMime(ext: string): string {
  const clean = ext.toLowerCase()
  if (clean === '.jpg' || clean === '.jpeg') return 'image/jpeg'
  if (clean === '.webp') return 'image/webp'
  if (clean === '.gif') return 'image/gif'
  if (clean === '.svg') return 'image/svg+xml'
  return 'image/png'
}

export function previewArtifact(filePath: string): ArtifactPreview {
  if (!filePath || !isAbsolute(filePath) || !existsSync(filePath)) return { kind: 'unsupported' }
  try {
    const st = statSync(filePath)
    if (!st.isFile()) return { kind: 'unsupported' }
    const ext = extname(filePath).toLowerCase()
    const kind = kindFromExt(ext)
    if (kind === 'csv') {
      const { text, truncated: byteTruncated } = readHeadUtf8(filePath, 128 * 1024)
      const parsed = parseDelimited(text, ext === '.tsv' ? '\t' : ',')
      if (!parsed.length) return { kind: 'csv', headers: [], rows: [], totalRows: 0, truncated: false }
      const headers = parsed[0]
      const dataRows = parsed.slice(1)
      // 若因 128KB 截断导致最后一行残缺，丢弃末尾半行
      const safeRows = byteTruncated && dataRows.length > 1 ? dataRows.slice(0, -1) : dataRows
      const previewRows = safeRows.slice(0, 12)
      return {
        kind: 'csv',
        headers,
        rows: previewRows,
        totalRows: safeRows.length,
        truncated: byteTruncated || safeRows.length > previewRows.length
      }
    }
    if (kind === 'image' && st.size <= 12 * 1024 * 1024) {
      const buf = readFileSync(filePath)
      return { kind: 'image', dataUrl: `data:${imageMime(ext)};base64,${buf.toString('base64')}` }
    }
    if (kind === 'json' || kind === 'markdown') {
      const { text, truncated } = readHeadUtf8(filePath, 16 * 1024)
      return { kind: 'text', text, truncated }
    }
    return { kind: 'unsupported' }
  } catch {
    return { kind: 'unsupported' }
  }
}

export async function openArtifactFile(filePath: string): Promise<{ ok: boolean; error?: string }> {
  if (!filePath || !isAbsolute(filePath) || !existsSync(filePath)) {
    return { ok: false, error: 'File not found' }
  }
  const err = await shell.openPath(filePath)
  return err ? { ok: false, error: err } : { ok: true }
}

export function revealArtifactFile(filePath: string): { ok: boolean } {
  if (!filePath || !isAbsolute(filePath) || !existsSync(filePath)) return { ok: false }
  shell.showItemInFolder(filePath)
  return { ok: true }
}
