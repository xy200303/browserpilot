import type { WebContents } from 'electron'
import { closeSync, mkdirSync, openSync, readSync, renameSync, statSync, unlinkSync, writeFileSync } from 'fs'
import { dirname, join } from 'path'
import { createId } from '../ids'
import type { TabRuntime } from '../runtime'
import { downloadToFile, fetchToFile } from '../page'
import type { MediaProgress, MediaSaved } from './types'
import { mt } from '../i18n'

export function wcOf(tab: TabRuntime): WebContents {
  if (!tab.view) throw new Error(mt('main.media.noPage'))
  return tab.view.webContents
}

export function sniffExt(buf: Buffer): string {
  if (buf.length < 12) return ''
  const head = buf.subarray(0, 12).toString('latin1')
  if (buf[0] === 0xff && buf[1] === 0xd8) return 'jpg'
  if (buf[0] === 0x89 && buf[1] === 0x50) return 'png'
  if (head.startsWith('GIF8')) return 'gif'
  if (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') return 'webp'
  if (head.slice(4, 8) === 'ftyp') return 'mp4'
  if (head.startsWith('OggS')) return 'ogg'
  return ''
}

export function extOf(url: string, contentType: string): string {
  const byType: Record<string, string> = {
    'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp', 'image/gif': 'gif', 'image/svg+xml': 'svg',
    'video/mp4': 'mp4', 'video/webm': 'webm', 'audio/mpeg': 'mp3'
  }
  for (const [type, ext] of Object.entries(byType)) {
    if (contentType.includes(type)) return ext
  }
  try {
    const ext = new URL(url).pathname.split('.').pop() || ''
    if (/^[a-z0-9]{2,5}$/i.test(ext)) return ext.toLowerCase()
  } catch {
    /* 不是合法 URL */
  }
  return 'bin'
}

/**
 * 直链下载：blob 走页面内 fetch，data 直接解码，http 先走会话（带 Cookie/Referer/UA），
 * 跨域被拒再退回页面内 fetch 流式落盘。流媒体清单不是单文件，直接说明。
 */
export async function downloadDirect(tab: TabRuntime, src: string, kind: string, dir: string, savePath: string | undefined, onProgress: MediaProgress): Promise<MediaSaved> {
  const targetDir = savePath ? dirname(savePath) : dir
  mkdirSync(targetDir, { recursive: true })
  const temp = join(targetDir, `${createId('dl')}.part`)
  let contentType = ''
  try {
    if (src.startsWith('blob:') || /^https?:/.test(src)) {
      if (/\.(m3u8|mpd)(\?|$)/i.test(src)) throw new Error(mt('main.media.manifest'))
      try {
        contentType = (await downloadToFile(wcOf(tab), src, temp, undefined, onProgress)).contentType
      } catch {
        try {
          unlinkSync(temp)
        } catch {
          /* 下载失败可能还没创建文件 */
        }
        await fetchToFile(tab, src, temp, onProgress)
      }
    } else if (src.startsWith('data:')) {
      const comma = src.indexOf(',')
      const meta = src.slice(5, comma)
      contentType = meta.split(';')[0]
      const payload = src.slice(comma + 1)
      const buf = /;base64/i.test(meta) ? Buffer.from(payload, 'base64') : Buffer.from(decodeURIComponent(payload), 'utf8')
      writeFileSync(temp, buf)
    } else {
      throw new Error(mt('main.media.unknownUrl', { url: src.slice(0, 60) }))
    }
    // 只读文件头判断容器格式，不再把整个文件读回内存
    const head = Buffer.alloc(12)
    const fd = openSync(temp, 'r')
    let size = 0
    try {
      size = readSync(fd, head, 0, head.length, 0)
    } finally {
      closeSync(fd)
    }
    const ext = sniffExt(head.subarray(0, size)) || extOf(src, contentType)
    const path = savePath || join(dir, `${kind}-${Date.now()}.${ext}`)
    renameSync(temp, path)
    return { path, kind, bytes: statSync(path).size }
  } catch (error) {
    try {
      unlinkSync(temp)
    } catch {
      /* 临时文件可能已经移走 */
    }
    throw error
  }
}
