import { createHash, randomBytes } from 'crypto'
import { closeSync, existsSync, mkdirSync, openSync, readSync, statSync, writeFileSync } from 'fs'
import { basename, dirname, extname, isAbsolute } from 'path'
import type { TabRuntime } from '../runtime'
import { mt } from '../i18n'
import { redactHeaders } from './NetService'

export type MultipartFileInput = {
  field: string
  localPath: string
  filename?: string
  mimeType?: string
}

export type PageFetchOptions = {
  url: string
  method?: string
  headers?: Record<string, string>
  json?: unknown
  body?: string
  form?: Record<string, string | number | boolean>
  multipartFiles?: MultipartFileInput[]
  credentials?: 'include' | 'same-origin' | 'omit'
  saveTo?: string
  maxBytes?: number
  timeoutSeconds?: number
}

export type PageFetchResult = {
  tabId: string
  status: number
  httpStatus: number
  statusText: string
  httpOk: boolean
  url: string
  contentType: string
  headers: Record<string, string>
  text?: string
  json?: unknown
  truncated?: boolean
  savedPath?: string
  bytes?: number
  sha256?: string
}

const MAX_UPLOAD_TOTAL_BYTES = 200 * 1024 * 1024
const CHUNK_BYTES = 2 * 1024 * 1024
const DEFAULT_MAX_TEXT_BYTES = 256 * 1024

const MIME_BY_EXT: Record<string, string> = {
  '.zip': 'application/zip',
  '.gz': 'application/gzip',
  '.tgz': 'application/gzip',
  '.tar': 'application/x-tar',
  '.7z': 'application/x-7z-compressed',
  '.json': 'application/json',
  '.txt': 'text/plain',
  '.md': 'text/markdown',
  '.csv': 'text/csv',
  '.pdf': 'application/pdf',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.xls': 'application/vnd.ms-excel',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
}

function guessMimeType(filePath: string): string {
  return MIME_BY_EXT[extname(filePath).toLowerCase()] ?? 'application/octet-stream'
}

/**
 * 在真实页面环境中代发请求：
 * - 天然复用当前浏览器环境的 Cookie、Origin、Referer、TLS 与同站策略；
 * - 本地磁盘上的 multipartFiles 由主进程直接分块注入页面内存构造 FormData，文件内容与 Cookie 均不进模型上下文。
 */
export async function pageFetch(tabRef: TabRuntime, options: PageFetchOptions): Promise<PageFetchResult> {
  const wc = tabRef.view?.webContents
  if (!wc || wc.isDestroyed()) {
    throw new Error(mt('main.err.noTab', { id: tabRef.id }))
  }
  const pageUrl = wc.getURL() || ''
  if (!/^https?:/i.test(pageUrl)) {
    throw new Error(`page_fetch requires an active http/https page in tab ${tabRef.id} (current: ${pageUrl || 'blank'})`)
  }

  const saveTo = options.saveTo?.trim()
  if (saveTo && !isAbsolute(saveTo)) {
    throw new Error(mt('main.tc.absPath', { path: saveTo }))
  }

  const files = options.multipartFiles ?? []
  let totalUploadBytes = 0
  const validatedFiles = files.map((item) => {
    const localPath = item.localPath.trim()
    if (!isAbsolute(localPath)) {
      throw new Error(mt('main.tc.absPath', { path: localPath }))
    }
    if (!existsSync(localPath)) {
      throw new Error(`File not found: ${localPath}`)
    }
    const stat = statSync(localPath)
    if (!stat.isFile()) {
      throw new Error(`Not a regular file: ${localPath}`)
    }
    totalUploadBytes += stat.size
    if (totalUploadBytes > MAX_UPLOAD_TOTAL_BYTES) {
      throw new Error(`Total multipart upload exceeds 200MB limit (${totalUploadBytes} bytes)`)
    }
    return {
      field: item.field,
      localPath,
      size: stat.size,
      filename: item.filename?.trim() || basename(localPath),
      mimeType: item.mimeType?.trim() || guessMimeType(localPath)
    }
  })

  const hasBodyInput =
    validatedFiles.length > 0 ||
    options.json !== undefined ||
    options.body !== undefined ||
    (options.form !== undefined && Object.keys(options.form).length > 0)

  const method = (options.method?.trim() || (hasBodyInput ? 'POST' : 'GET')).toUpperCase()
  const credentials = options.credentials ?? 'include'
  const timeoutMs = Math.max(1, Math.min(300, options.timeoutSeconds ?? 60)) * 1000
  const maxBytes = Math.max(1024, Math.min(8 * 1024 * 1024, options.maxBytes ?? DEFAULT_MAX_TEXT_BYTES))
  const slotId = `bp_${randomBytes(8).toString('hex')}`

  try {
    // 1. 初始化页面侧临时槽位（用 Symbol.for 避免污染站点全局变量）
    await wc.executeJavaScript(
      `(() => {
        const key = Symbol.for('__browserpilot_fetch_slots__');
        if (!window[key]) window[key] = Object.create(null);
        window[key][${JSON.stringify(slotId)}] = { files: [] };
      })()`,
      true
    )

    // 2. 分块读取本地磁盘文件并注入页面侧 Uint8Array 列表，避免一次性拼超大源码字符串
    for (let fileIdx = 0; fileIdx < validatedFiles.length; fileIdx += 1) {
      const meta = validatedFiles[fileIdx]
      await wc.executeJavaScript(
        `(() => {
          const slot = window[Symbol.for('__browserpilot_fetch_slots__')][${JSON.stringify(slotId)}];
          slot.files.push({
            field: ${JSON.stringify(meta.field)},
            filename: ${JSON.stringify(meta.filename)},
            mimeType: ${JSON.stringify(meta.mimeType)},
            chunks: []
          });
        })()`,
        true
      )

      if (meta.size > 0) {
        const fd = openSync(meta.localPath, 'r')
        try {
          const buf = Buffer.allocUnsafe(Math.min(CHUNK_BYTES, meta.size))
          let offset = 0
          while (offset < meta.size) {
            const toRead = Math.min(buf.length, meta.size - offset)
            const bytesRead = readSync(fd, buf, 0, toRead, offset)
            if (bytesRead <= 0) break
            offset += bytesRead
            const b64 = buf.subarray(0, bytesRead).toString('base64')
            await wc.executeJavaScript(
              `(() => {
                const slot = window[Symbol.for('__browserpilot_fetch_slots__')][${JSON.stringify(slotId)}];
                const bin = atob(${JSON.stringify(b64)});
                const arr = new Uint8Array(bin.length);
                for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
                slot.files[${fileIdx}].chunks.push(arr);
              })()`,
              true
            )
          }
        } finally {
          closeSync(fd)
        }
      }
    }

    // 3. 在真实页面上下文里构造 Request / FormData 并执行 window.fetch
    const reqSpec = {
      slotId,
      url: options.url,
      method,
      headers: options.headers ?? {},
      hasJson: options.json !== undefined,
      jsonBody: options.json !== undefined ? JSON.stringify(options.json) : undefined,
      rawBody: options.body,
      formFields: options.form ?? undefined,
      hasMultipart: validatedFiles.length > 0,
      credentials,
      timeoutMs,
      maxBytes,
      binaryMode: Boolean(saveTo)
    }

    const rawRes = (await wc.executeJavaScript(
      `(async () => {
        const spec = ${JSON.stringify(reqSpec)};
        const store = window[Symbol.for('__browserpilot_fetch_slots__')];
        const slot = store ? store[spec.slotId] : null;
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), spec.timeoutMs);
        try {
          const targetUrl = new URL(spec.url, window.location.href).href;
          const headers = new Headers();
          for (const [k, v] of Object.entries(spec.headers || {})) {
            if (v !== undefined && v !== null) headers.set(k, String(v));
          }

          let body = undefined;
          if (spec.hasMultipart) {
            const fd = new FormData();
            if (spec.formFields) {
              for (const [k, v] of Object.entries(spec.formFields)) {
                fd.append(k, String(v));
              }
            }
            for (const f of (slot ? slot.files : [])) {
              const blob = new Blob(f.chunks, { type: f.mimeType || 'application/octet-stream' });
              fd.append(f.field, blob, f.filename);
              f.chunks.length = 0;
            }
            // 使用浏览器原生生成的 multipart boundary，不要手写覆盖 Content-Type
            headers.delete('content-type');
            body = fd;
          } else if (spec.hasJson) {
            if (!headers.has('content-type')) headers.set('content-type', 'application/json');
            body = spec.jsonBody;
          } else if (spec.formFields && Object.keys(spec.formFields).length > 0) {
            const params = new URLSearchParams();
            for (const [k, v] of Object.entries(spec.formFields)) params.append(k, String(v));
            if (!headers.has('content-type')) headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8');
            body = params.toString();
          } else if (typeof spec.rawBody === 'string') {
            body = spec.rawBody;
          }

          const res = await window.fetch(targetUrl, {
            method: spec.method,
            headers,
            body,
            credentials: spec.credentials,
            signal: controller.signal
          });

          const resHeaders = {};
          res.headers.forEach((val, key) => {
            resHeaders[key] = val;
          });
          const contentType = res.headers.get('content-type') || '';

          if (spec.binaryMode) {
            const ab = await res.arrayBuffer();
            if (ab.byteLength > 100 * 1024 * 1024) {
              return { error: 'Response body exceeds 100MB saveTo limit (' + ab.byteLength + ' bytes)' };
            }
            const u8 = new Uint8Array(ab);
            const parts = [];
            const step = 32768;
            for (let i = 0; i < u8.length; i += step) {
              parts.push(String.fromCharCode.apply(null, u8.subarray(i, i + step)));
            }
            return {
              status: res.status,
              statusText: res.statusText || '',
              httpOk: res.ok,
              url: res.url || targetUrl,
              contentType,
              headers: resHeaders,
              binaryB64: btoa(parts.join(''))
            };
          }

          const ab = await res.arrayBuffer();
          const totalBytes = ab.byteLength;
          const truncated = totalBytes > spec.maxBytes;
          const slice = truncated ? ab.slice(0, spec.maxBytes) : ab;
          const text = new TextDecoder('utf-8', { fatal: false }).decode(slice);
          return {
            status: res.status,
            statusText: res.statusText || '',
            httpOk: res.ok,
            url: res.url || targetUrl,
            contentType,
            headers: resHeaders,
            text,
            bytes: totalBytes,
            truncated
          };
        } catch (err) {
          return {
            error: err && err.name === 'AbortError'
              ? 'page_fetch timed out after ' + Math.round(spec.timeoutMs / 1000) + 's'
              : (err && err.message ? err.message : String(err))
          };
        } finally {
          clearTimeout(timer);
          if (store) delete store[spec.slotId];
        }
      })()`,
      true
    )) as {
      error?: string
      status?: number
      statusText?: string
      httpOk?: boolean
      url?: string
      contentType?: string
      headers?: Record<string, string>
      text?: string
      bytes?: number
      truncated?: boolean
      binaryB64?: string
    }

    if (rawRes.error) {
      throw new Error(rawRes.error)
    }

    const safeHeaders = redactHeaders(rawRes.headers)
    const contentType = rawRes.contentType ?? ''

    if (saveTo && typeof rawRes.binaryB64 === 'string') {
      const buf = Buffer.from(rawRes.binaryB64, 'base64')
      mkdirSync(dirname(saveTo), { recursive: true })
      writeFileSync(saveTo, buf)
      const sha256 = createHash('sha256').update(buf).digest('hex')
      return {
        tabId: tabRef.id,
        status: rawRes.status ?? 0,
        httpStatus: rawRes.status ?? 0,
        statusText: rawRes.statusText ?? '',
        httpOk: Boolean(rawRes.httpOk),
        url: rawRes.url ?? options.url,
        contentType,
        headers: safeHeaders,
        savedPath: saveTo,
        bytes: buf.byteLength,
        sha256
      }
    }

    let parsedJson: unknown
    if (rawRes.text && !rawRes.truncated && (contentType.includes('json') || /^[\s]*[{[]/.test(rawRes.text))) {
      try {
        parsedJson = JSON.parse(rawRes.text)
      } catch {
        /* 非 JSON 保持纯文本 */
      }
    }

    return {
      tabId: tabRef.id,
      status: rawRes.status ?? 0,
      httpStatus: rawRes.status ?? 0,
      statusText: rawRes.statusText ?? '',
      httpOk: Boolean(rawRes.httpOk),
      url: rawRes.url ?? options.url,
      contentType,
      headers: safeHeaders,
      text: rawRes.text ?? '',
      ...(parsedJson !== undefined ? { json: parsedJson } : {}),
      ...(rawRes.bytes !== undefined ? { bytes: rawRes.bytes } : {}),
      ...(rawRes.truncated ? { truncated: true } : {})
    }
  } finally {
    if (!wc.isDestroyed()) {
      void wc
        .executeJavaScript(
          `(() => {
            const store = window[Symbol.for('__browserpilot_fetch_slots__')];
            if (store) delete store[${JSON.stringify(slotId)}];
          })()`,
          true
        )
        .catch(() => undefined)
    }
  }
}
