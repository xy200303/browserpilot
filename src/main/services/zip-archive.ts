import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'fs'
import { dirname, join, relative, resolve, sep } from 'path'
import { deflateRawSync, inflateRawSync } from 'zlib'

const EOCD_SIG = 0x06054b50
const CEN_SIG = 0x02014b50
const LOC_SIG = 0x04034b50
const UTF8_FLAG = 0x0800
const MAX_TOTAL_UNPACKED_BYTES = 256 * 1024 * 1024

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    }
    table[n] = c >>> 0
  }
  return table
})()

export function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  }
  return (c ^ 0xffffffff) >>> 0
}

function sanitizeZipEntryPath(rawName: string): string | null {
  const normalized = rawName.replace(/\\/g, '/').replace(/^\/+/, '').trim()
  if (!normalized || normalized.endsWith('/')) return null
  const parts = normalized.split('/')
  if (parts.some((seg) => !seg || seg === '.' || seg === '..' || seg.includes('\0'))) {
    throw new Error(`Unsafe zip entry path: ${rawName}`)
  }
  return parts.join('/')
}

function findEocdOffset(buf: Buffer): number {
  const minOffset = Math.max(0, buf.length - 65557)
  for (let pos = buf.length - 22; pos >= minOffset; pos -= 1) {
    if (buf.readUInt32LE(pos) === EOCD_SIG) {
      const commentLen = buf.readUInt16LE(pos + 20)
      if (pos + 22 + commentLen <= buf.length) return pos
    }
  }
  return -1
}

/**
 * Parse a `.zip` archive buffer into a normalized `relativePath -> fileBytes` map.
 * Automatically unwraps a single top-level directory if `manifest.json` was zipped inside a folder.
 */
export function readZipBuffer(buf: Buffer): Map<string, Buffer> {
  if (!Buffer.isBuffer(buf) || buf.length < 22) {
    throw new Error('Invalid zip archive: buffer too small')
  }
  const eocd = findEocdOffset(buf)
  if (eocd < 0) {
    throw new Error('Invalid zip archive: missing End of Central Directory')
  }

  const totalEntries = buf.readUInt16LE(eocd + 10)
  const cdSize = buf.readUInt32LE(eocd + 12)
  const cdOffset = buf.readUInt32LE(eocd + 16)
  if (cdOffset + cdSize > buf.length) {
    throw new Error('Invalid zip archive: corrupted Central Directory bounds')
  }

  const rawFiles = new Map<string, Buffer>()
  let cursor = cdOffset
  let unpackedTotal = 0

  for (let i = 0; i < totalEntries; i += 1) {
    if (cursor + 46 > buf.length || buf.readUInt32LE(cursor) !== CEN_SIG) {
      throw new Error('Invalid zip archive: corrupted Central Directory header')
    }
    const method = buf.readUInt16LE(cursor + 10)
    const expectedCrc = buf.readUInt32LE(cursor + 16)
    const compressedSize = buf.readUInt32LE(cursor + 20)
    const uncompressedSize = buf.readUInt32LE(cursor + 24)
    const nameLen = buf.readUInt16LE(cursor + 28)
    const extraLen = buf.readUInt16LE(cursor + 30)
    const commentLen = buf.readUInt16LE(cursor + 32)
    const localHeaderOffset = buf.readUInt32LE(cursor + 42)

    const rawName = buf.subarray(cursor + 46, cursor + 46 + nameLen).toString('utf8')
    cursor += 46 + nameLen + extraLen + commentLen

    // Ignore macOS Finder metadata files
    if (rawName.startsWith('__MACOSX/') || rawName.endsWith('/.DS_Store') || rawName === '.DS_Store') {
      continue
    }
    const cleanPath = sanitizeZipEntryPath(rawName)
    if (!cleanPath) continue

    unpackedTotal += uncompressedSize
    if (unpackedTotal > MAX_TOTAL_UNPACKED_BYTES) {
      throw new Error('Zip archive exceeds maximum unpacked size limit (256 MB)')
    }

    if (localHeaderOffset + 30 > buf.length || buf.readUInt32LE(localHeaderOffset) !== LOC_SIG) {
      throw new Error(`Invalid zip local file header for ${cleanPath}`)
    }
    const locNameLen = buf.readUInt16LE(localHeaderOffset + 26)
    const locExtraLen = buf.readUInt16LE(localHeaderOffset + 28)
    const dataStart = localHeaderOffset + 30 + locNameLen + locExtraLen
    const dataEnd = dataStart + compressedSize
    if (dataEnd > buf.length) {
      throw new Error(`Truncated zip entry data for ${cleanPath}`)
    }

    const slice = buf.subarray(dataStart, dataEnd)
    let out: Buffer
    if (method === 0) {
      out = Buffer.from(slice)
    } else if (method === 8) {
      out = inflateRawSync(slice)
    } else {
      throw new Error(`Unsupported zip compression method ${method} for ${cleanPath}`)
    }

    if (out.length !== uncompressedSize) {
      throw new Error(`Zip size mismatch for ${cleanPath}`)
    }
    if (crc32(out) !== expectedCrc) {
      throw new Error(`Zip CRC32 mismatch for ${cleanPath}`)
    }

    rawFiles.set(cleanPath, out)
  }

  if (!rawFiles.has('manifest.json')) {
    const prefixes = new Set<string>()
    for (const key of rawFiles.keys()) {
      const slash = key.indexOf('/')
      if (slash > 0) prefixes.add(key.slice(0, slash + 1))
      else prefixes.add('')
    }
    if (prefixes.size === 1) {
      const [onlyPrefix] = [...prefixes]
      if (onlyPrefix && rawFiles.has(`${onlyPrefix}manifest.json`)) {
        const unwrapped = new Map<string, Buffer>()
        for (const [key, val] of rawFiles.entries()) {
          unwrapped.set(key.slice(onlyPrefix.length), val)
        }
        return unwrapped
      }
    }
  }

  return rawFiles
}

export function extractZipEntriesToDir(entries: Map<string, Buffer>, destDir: string): string[] {
  const root = resolve(destDir)
  mkdirSync(root, { recursive: true })
  const written: string[] = []
  for (const [relPath, content] of entries.entries()) {
    const absTarget = resolve(root, ...relPath.split('/'))
    if (absTarget !== root && !absTarget.startsWith(`${root}${sep}`)) {
      throw new Error(`Refusing to extract outside target directory: ${relPath}`)
    }
    mkdirSync(dirname(absTarget), { recursive: true })
    writeFileSync(absTarget, content)
    written.push(relPath)
  }
  return written
}

function collectFilesRecursive(rootDir: string, currentDir: string, out: Array<{ relPath: string; absPath: string }>): void {
  if (!existsSync(currentDir)) return
  for (const item of readdirSync(currentDir)) {
    if (item === '.DS_Store' || item.endsWith('.tmp')) continue
    const absPath = join(currentDir, item)
    const st = statSync(absPath)
    if (st.isDirectory()) {
      collectFilesRecursive(rootDir, absPath, out)
    } else if (st.isFile()) {
      const relPath = relative(rootDir, absPath).split(sep).join('/')
      out.push({ relPath, absPath })
    }
  }
}

export function packEntriesToZipBuffer(entries: Array<{ path: string; data: Buffer }>): Buffer {
  const localChunks: Buffer[] = []
  const centralChunks: Buffer[] = []
  let offset = 0

  for (const entry of entries) {
    const clean = sanitizeZipEntryPath(entry.path)
    if (!clean) continue
    const nameBuf = Buffer.from(clean, 'utf8')
    const raw = entry.data
    const deflated = raw.length > 32 ? deflateRawSync(raw, { level: 6 }) : raw
    const useDeflate = deflated.length < raw.length
    const method = useDeflate ? 8 : 0
    const body = useDeflate ? deflated : raw
    const checksum = crc32(raw)

    const loc = Buffer.alloc(30 + nameBuf.length)
    loc.writeUInt32LE(LOC_SIG, 0)
    loc.writeUInt16LE(20, 4) // version needed
    loc.writeUInt16LE(UTF8_FLAG, 6)
    loc.writeUInt16LE(method, 8)
    loc.writeUInt16LE(0, 10) // mod time
    loc.writeUInt16LE(0x5821, 12) // mod date
    loc.writeUInt32LE(checksum, 14)
    loc.writeUInt32LE(body.length, 18)
    loc.writeUInt32LE(raw.length, 22)
    loc.writeUInt16LE(nameBuf.length, 26)
    loc.writeUInt16LE(0, 28)
    nameBuf.copy(loc, 30)

    const cen = Buffer.alloc(46 + nameBuf.length)
    cen.writeUInt32LE(CEN_SIG, 0)
    cen.writeUInt16LE(20, 4) // version made by
    cen.writeUInt16LE(20, 6) // version needed
    cen.writeUInt16LE(UTF8_FLAG, 8)
    cen.writeUInt16LE(method, 10)
    cen.writeUInt16LE(0, 12)
    cen.writeUInt16LE(0x5821, 14)
    cen.writeUInt32LE(checksum, 16)
    cen.writeUInt32LE(body.length, 20)
    cen.writeUInt32LE(raw.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28)
    cen.writeUInt16LE(0, 30)
    cen.writeUInt16LE(0, 32)
    cen.writeUInt16LE(0, 34)
    cen.writeUInt16LE(0, 36)
    cen.writeUInt32LE(0, 38)
    cen.writeUInt32LE(offset, 42)
    nameBuf.copy(cen, 46)

    localChunks.push(loc, body)
    centralChunks.push(cen)
    offset += loc.length + body.length
  }

  const cdBuffer = Buffer.concat(centralChunks)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(EOCD_SIG, 0)
  eocd.writeUInt16LE(0, 4)
  eocd.writeUInt16LE(0, 6)
  eocd.writeUInt16LE(centralChunks.length, 8)
  eocd.writeUInt16LE(centralChunks.length, 10)
  eocd.writeUInt32LE(cdBuffer.length, 12)
  eocd.writeUInt32LE(offset, 16)
  eocd.writeUInt16LE(0, 20)

  return Buffer.concat([...localChunks, cdBuffer, eocd])
}

export function packDirToZipBuffer(srcDir: string): Buffer {
  const files: Array<{ relPath: string; absPath: string }> = []
  collectFilesRecursive(srcDir, srcDir, files)
  files.sort((a, b) => a.relPath.localeCompare(b.relPath))
  return packEntriesToZipBuffer(
    files.map((item) => ({
      path: item.relPath,
      data: readFileSync(item.absPath)
    }))
  )
}
