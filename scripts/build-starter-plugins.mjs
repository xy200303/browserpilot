import { build } from 'esbuild'
import { mkdirSync, rmSync, writeFileSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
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

const starters = [
  {
    slug: 'open-page',
    manifest: {
      slug: 'open-page',
      name: '打开网页',
      version: '1.1.0',
      description: '在新标签页打开输入的目标网址并等待加载完成。',
      author: 'BrowserPilot',
      category: '效率工具',
      main: 'dist/index.js',
      targetMode: 'new-tab',
      defaultTask: 'open',
      tasks: [
        {
          id: 'open',
          name: '打开目标网址',
          description: '在新标签页打开输入的目标网址并返回标题与最终地址。',
          targetMode: 'new-tab',
          params: [
            {
              name: 'url',
              label: '目标网址',
              description: '要打开的网页地址（如 https://example.com）',
              type: 'text',
              defaultValue: 'https://example.com',
              required: true,
              options: []
            }
          ]
        }
      ]
    },
    sourceTs: `export default {
  async onInstall({ storage, manifest }: any) {
    storage.set('installedVersion', manifest.version)
  },
  tasks: {
    async open({ page, inputs, step, console }: any) {
      const raw = String(inputs.url || 'https://example.com').trim()
      const url = /^https?:\\/\\//i.test(raw) ? raw : \`https://\${raw}\`
      await step(\`打开 \${url}\`, async () => {
        await page.goto(url)
      })
      const title = await page.title()
      console.log(\`已加载: \${title} (\${url})\`)
      return { url: await page.url(), title }
    }
  }
}
`
  },
  {
    slug: 'page-title',
    manifest: {
      slug: 'page-title',
      name: '读取页面标题',
      version: '1.1.0',
      description: '在当前网页原地读取标题与元信息摘要，或提取页面超链接清单。',
      author: 'BrowserPilot',
      category: '效率工具',
      main: 'dist/index.js',
      matches: ['<all_urls>'],
      targetMode: 'active-page',
      defaultTask: 'metadata',
      tasks: [
        {
          id: 'metadata',
          name: '读取标题与元信息',
          description: '读取当前网页标题、网址、主标题与超链接总数。',
          matches: ['<all_urls>'],
          targetMode: 'active-page',
          params: []
        },
        {
          id: 'extract-links',
          name: '提取页面链接清单',
          description: '提取当前网页有效超链接并导出 CSV 清单。',
          matches: ['<all_urls>'],
          targetMode: 'active-page',
          params: [
            {
              name: 'keyword',
              label: '关键词过滤',
              description: '可选，仅保留包含该词的链接',
              type: 'text',
              defaultValue: '',
              required: false,
              options: []
            }
          ]
        }
      ]
    },
    sourceTs: `export default {
  async onInstall({ storage, manifest }: any) {
    storage.set('installedVersion', manifest.version)
    if (storage.get('runCount') === undefined) storage.set('runCount', 0)
  },
  async afterTask({ storage, error }: any) {
    if (!error) storage.set('runCount', Number(storage.get('runCount', 0) || 0) + 1)
  },
  tasks: {
    async metadata({ page, step, console }: any) {
      const summary = await step('读取当前网页元信息', async () => {
        const title = await page.title()
        const url = await page.url()
        const meta = await page.evaluate(() => ({
          heading: document.querySelector('h1')?.textContent?.trim() || '',
          links: document.querySelectorAll('a[href]').length
        }))
        return { title, url, ...meta }
      })
      console.log(\`标题: \${summary.title} (\${summary.links} 条链接)\`)
      return summary
    },
    async 'extract-links'({ page, inputs, step, output, console }: any) {
      const keyword = String(inputs.keyword || '').trim().toLowerCase()
      const items = await step('提取页面超链接', async () => {
        const raw = await page.evaluate(() =>
          Array.from(document.querySelectorAll('a[href]'))
            .map((a) => ({
              text: (a.textContent || '').trim().slice(0, 80),
              href: (a as HTMLAnchorElement).href
            }))
            .filter((item) => /^https?:\\/\\//i.test(item.href))
        )
        return keyword
          ? raw.filter((r: any) => r.text.toLowerCase().includes(keyword) || r.href.toLowerCase().includes(keyword))
          : raw
      })
      if (items.length > 0) {
        await output.csv('links.csv', ['文字', '地址'], items.slice(0, 200).map((r: any) => [r.text || '(无文字)', r.href]))
      }
      console.log(\`提取 \${items.length} 条链接\`)
      return { total: items.length, links: items.slice(0, 50) }
    }
  }
}
`
  }
]

const tmpRoot = resolve('.tmp_plugin_build')
mkdirSync(tmpRoot, { recursive: true })
mkdirSync(resolve('market'), { recursive: true })

try {
  for (const item of starters) {
    const srcFile = join(tmpRoot, `${item.slug}.ts`)
    const outFile = join(tmpRoot, `${item.slug}.js`)
    writeFileSync(srcFile, item.sourceTs, 'utf8')
    await build({
      entryPoints: [srcFile],
      bundle: true,
      platform: 'node',
      target: 'node20',
      format: 'cjs',
      outfile: outFile
    })
    const zipBytes = packZip([
      { path: 'manifest.json', data: Buffer.from(`${JSON.stringify(item.manifest, null, 2)}\n`, 'utf8') },
      { path: 'dist/index.js', data: readFileSync(outFile) }
    ])
    const dest = resolve('market', `${item.slug}.zip`)
    writeFileSync(dest, zipBytes)
    console.log(`Built ${dest} (${zipBytes.length} bytes)`)
  }
} finally {
  rmSync(tmpRoot, { recursive: true, force: true })
}
