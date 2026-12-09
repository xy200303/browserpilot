import { build } from 'esbuild'
import { existsSync, mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { join, relative, sep } from 'node:path'
import { deflateRawSync } from 'node:zlib'

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n += 1) {
    let c = n
    for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function walkDir(rootDir, curDir, out) {
  if (!existsSync(curDir)) return
  for (const name of readdirSync(curDir)) {
    if (name === '.DS_Store') continue
    const full = join(curDir, name)
    const st = statSync(full)
    if (st.isDirectory()) walkDir(rootDir, full, out)
    else if (st.isFile()) out.push({ path: relative(rootDir, full).split(sep).join('/'), data: readFileSync(full) })
  }
}

function packZip(entries) {
  const local = []
  const central = []
  let offset = 0
  for (const item of entries) {
    const nameBuf = Buffer.from(item.path, 'utf8')
    const raw = item.data
    const deflated = raw.length > 32 ? deflateRawSync(raw, { level: 6 }) : raw
    const useDeflate = deflated.length < raw.length
    const method = useDeflate ? 8 : 0
    const body = useDeflate ? deflated : raw
    const sum = crc32(raw)
    const loc = Buffer.alloc(30 + nameBuf.length)
    loc.writeUInt32LE(0x04034b50, 0)
    loc.writeUInt16LE(20, 4)
    loc.writeUInt16LE(0x0800, 6)
    loc.writeUInt16LE(method, 8)
    loc.writeUInt16LE(0, 10)
    loc.writeUInt16LE(0x5821, 12)
    loc.writeUInt32LE(sum, 14)
    loc.writeUInt32LE(body.length, 18)
    loc.writeUInt32LE(raw.length, 22)
    loc.writeUInt16LE(nameBuf.length, 26)
    nameBuf.copy(loc, 30)

    const cen = Buffer.alloc(46 + nameBuf.length)
    cen.writeUInt32LE(0x02014b50, 0)
    cen.writeUInt16LE(20, 4)
    cen.writeUInt16LE(20, 6)
    cen.writeUInt16LE(0x0800, 8)
    cen.writeUInt16LE(method, 10)
    cen.writeUInt16LE(0, 12)
    cen.writeUInt16LE(0x5821, 14)
    cen.writeUInt32LE(sum, 16)
    cen.writeUInt32LE(body.length, 20)
    cen.writeUInt32LE(raw.length, 24)
    cen.writeUInt16LE(nameBuf.length, 28)
    cen.writeUInt32LE(offset, 42)
    nameBuf.copy(cen, 46)

    local.push(loc, body)
    central.push(cen)
    offset += loc.length + body.length
  }
  const cd = Buffer.concat(central)
  const eocd = Buffer.alloc(22)
  eocd.writeUInt32LE(0x06054b50, 0)
  eocd.writeUInt16LE(central.length, 8)
  eocd.writeUInt16LE(central.length, 10)
  eocd.writeUInt32LE(cd.length, 12)
  eocd.writeUInt32LE(offset, 16)
  return Buffer.concat([...local, cd, eocd])
}

const manifest = JSON.parse(readFileSync('manifest.json', 'utf8'))
const slug = manifest.slug || 'plugin'
mkdirSync('dist', { recursive: true })
await build({
  entryPoints: ['src/index.ts'],
  bundle: true,
  platform: 'node',
  target: 'node20',
  format: 'cjs',
  outfile: 'dist/index.js'
})
const entries = [
  { path: 'manifest.json', data: readFileSync('manifest.json') },
  { path: 'dist/index.js', data: readFileSync('dist/index.js') }
]
const assetFiles = []
walkDir('.', 'assets', assetFiles)
entries.push(...assetFiles)
const outZip = join('dist', `${slug}.zip`)
writeFileSync(outZip, packZip(entries))
console.log('Packed plugin:', outZip)
