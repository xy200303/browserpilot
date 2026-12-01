import { clipboard } from 'electron'
import { mkdirSync, writeFileSync } from 'fs'
import { dirname, isAbsolute } from 'path'
import type { TabRuntime } from '../runtime'
import { evalInFrame, evalSource } from '../page'
import { mt } from '../i18n'

export type DocExtractOptions = {
  selector?: string
  frame?: string
  maxSteps?: number
  settleMs?: number
  includeLinks?: boolean
  restoreScroll?: boolean
  clipboardFallback?: boolean
  savePath?: string
  maxChars?: number
}

export type DocExtractResult = {
  tabId: string
  title: string
  url: string
  strategy: 'virtual_scroll' | 'canvas_clipboard' | 'hybrid'
  steps: number
  blocks: number
  markdown: string
  tables: string[][][]
  links?: Array<{ text: string; url: string }>
  truncated?: boolean
  savedPath?: string
  bytes?: number
}

function tsvToTableAndMarkdown(tsv: string): { rows: string[][]; markdown: string } {
  const lines = tsv
    .replace(/\r\n/g, '\n')
    .split('\n')
    .filter((line) => line.trim().length > 0)
  if (!lines.length) return { rows: [], markdown: '' }
  const rows = lines.map((line) => line.split('\t').map((cell) => cell.trim()))
  const maxCols = Math.max(1, ...rows.map((r) => r.length))
  if (maxCols === 1) {
    return { rows: [], markdown: lines.join('\n\n') }
  }
  const normalized = rows.map((r) => {
    const padded = r.slice(0, maxCols)
    while (padded.length < maxCols) padded.push('')
    return padded
  })
  const escapeCell = (c: string): string => c.replace(/\|/g, '\\|').replace(/\n+/g, ' ')
  const header = `| ${normalized[0].map(escapeCell).join(' | ')} |`
  const sep = `| ${normalized[0].map(() => '---').join(' | ')} |`
  const body = normalized.slice(1).map((r) => `| ${r.map(escapeCell).join(' | ')} |`)
  return { rows: normalized, markdown: [header, sep, ...body].join('\n') }
}

/**
 * 面向腾讯文档、飞书文档、Notion、语雀等虚拟滚动页面与在线表格的一键全文提取器：
 * 1. 自动识别主滚动容器并从顶部逐屏步进滚动，按块 ID 或虚拟纵坐标窗口去重拼接标题、段落、代码块、表格与分享夹链接；
 * 2. 若页面以 Canvas 渲染为主（如腾讯在线表格）且 DOM 文本极少，自动尝试无焦点全选复制回退并还原剪贴板；
 * 3. 提取完成后默认恢复原滚动位置，可选直接保存完整 Markdown 到本地路径。
 */
export async function extractPageDoc(tabRef: TabRuntime, options: DocExtractOptions = {}): Promise<DocExtractResult> {
  const wc = tabRef.view?.webContents
  if (!wc || wc.isDestroyed()) {
    throw new Error(mt('main.err.noTab', { id: tabRef.id }))
  }

  const savePath = options.savePath?.trim()
  if (savePath && !isAbsolute(savePath)) {
    throw new Error(mt('main.tc.absPath', { path: savePath }))
  }

  const maxSteps = Math.max(1, Math.min(300, Math.floor(options.maxSteps ?? 80)))
  const settleMs = Math.max(40, Math.min(2000, Math.floor(options.settleMs ?? 180)))
  const includeLinks = options.includeLinks !== false
  const restoreScroll = options.restoreScroll !== false
  const maxChars = Math.max(2000, Math.min(2_000_000, Math.floor(options.maxChars ?? 300_000)))

  const harvestScript = `(async () => {
    const cfg = ${JSON.stringify({
      selector: options.selector?.trim() || '',
      maxSteps,
      settleMs,
      includeLinks,
      restoreScroll
    })};

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
    const normSpace = (s) => String(s || '').replace(/\\u00a0/g, ' ').replace(/[ \\t]+\\n/g, '\\n').replace(/\\n{3,}/g, '\\n\\n').trim();

    const isVisible = (el) => {
      if (!el || !(el instanceof Element)) return false;
      const st = getComputedStyle(el);
      if (st.display === 'none' || st.visibility === 'hidden' || Number(st.opacity) === 0) return false;
      const r = el.getBoundingClientRect();
      return r.width > 2 && r.height > 2;
    };

    const pickScroller = () => {
      if (cfg.selector) {
        const explicit = document.querySelector(cfg.selector);
        if (explicit) return explicit;
      }
      const knownSelectors = [
        '.scrolly',
        '.etherpad-container-wrapper',
        '.dui-scrollbar-wrap',
        '.bear-web-x-container',
        '.docx-editor-container',
        '.bitable-grid-scroll',
        '.notion-scroller.vertical',
        '.ne-viewer-body',
        '[data-scroll-container="true"]'
      ];
      for (const sel of knownSelectors) {
        const el = document.querySelector(sel);
        if (el && el.scrollHeight > el.clientHeight + 40 && isVisible(el)) return el;
      }
      let best = null;
      let bestScore = 0;
      const all = document.querySelectorAll('main, article, section, div, [role="document"], [role="grid"], [role="treegrid"]');
      for (let i = 0; i < all.length && i < 2500; i++) {
        const el = all[i];
        if (el.scrollHeight <= el.clientHeight + 60 || el.clientWidth < 220 || el.clientHeight < 140) continue;
        const st = getComputedStyle(el);
        if (!/(auto|scroll|overlay)/.test(st.overflowY)) continue;
        const score = el.clientWidth * Math.min(el.clientHeight, 1200) + Math.min(el.scrollHeight - el.clientHeight, 20000) * 10;
        if (score > bestScore) {
          bestScore = score;
          best = el;
        }
      }
      return best || document.scrollingElement || document.documentElement || document.body;
    };

    const scroller = pickScroller();
    const isRootScroller =
      scroller === document.scrollingElement || scroller === document.documentElement || scroller === document.body;
    const getScrollTop = () => (isRootScroller ? window.scrollY || scroller.scrollTop || 0 : scroller.scrollTop || 0);
    const setScrollTop = (y) => {
      if (isRootScroller) window.scrollTo(0, y);
      else scroller.scrollTop = y;
    };
    const viewportHeight = () => (isRootScroller ? window.innerHeight || scroller.clientHeight || 800 : scroller.clientHeight || 800);

    const initialScrollTop = getScrollTop();
    const contentRoot = isRootScroller ? (document.querySelector('main, article, [role="main"], [role="document"]') || document.body) : scroller;

    const blocksByKey = new Map();
    const orderedKeys = [];
    const recentPositional = [];
    const tables = [];
    const seenTableKeys = new Set();
    const linksMap = new Map();

    const addBlock = (idKey, text, virtualY) => {
      const clean = normSpace(text);
      if (!clean) return;
      if (idKey) {
        const prev = blocksByKey.get(idKey);
        if (!prev) {
          blocksByKey.set(idKey, { text: clean, y: virtualY });
          orderedKeys.push(idKey);
        } else if (clean.length > prev.text.length) {
          prev.text = clean;
        }
        return;
      }
      const winSpan = Math.max(viewportHeight() * 1.15, 700);
      for (let i = recentPositional.length - 1; i >= 0 && i >= recentPositional.length - 160; i--) {
        const item = recentPositional[i];
        if (item.text === clean && Math.abs(item.y - virtualY) <= winSpan) {
          return;
        }
      }
      const autoKey = 'pos_' + orderedKeys.length + '_' + Math.round(virtualY);
      blocksByKey.set(autoKey, { text: clean, y: virtualY });
      orderedKeys.push(autoKey);
      recentPositional.push({ text: clean, y: virtualY });
    };

    const blockIdOf = (el) => {
      const attrs = ['data-block-id', 'data-record-id', 'data-node-id', 'data-line-id', 'data-line-index', 'data-row-id', 'aria-rowindex', 'data-id'];
      for (const a of attrs) {
        const v = el.getAttribute && el.getAttribute(a);
        if (v) return a + ':' + v;
      }
      if (el.id && el.id.length < 80) return 'id:' + el.id;
      return '';
    };

    const extractTableRows = (tableEl) => {
      const trs = tableEl.querySelectorAll('tr, [role="row"]');
      const rows = [];
      for (const tr of trs) {
        if (!isVisible(tr)) continue;
        const cells = tr.querySelectorAll('th, td, [role="columnheader"], [role="gridcell"], [role="cell"]');
        if (!cells.length) continue;
        const row = [];
        for (const c of cells) {
          row.push(normSpace(c.innerText || c.textContent || '').replace(/\\n+/g, ' '));
        }
        if (row.some((x) => x.length > 0)) rows.push(row);
      }
      return rows;
    };

    const rowsToMd = (rows) => {
      if (!rows.length) return '';
      const cols = Math.max(1, ...rows.map((r) => r.length));
      const pad = (r) => {
        const out = r.slice(0, cols);
        while (out.length < cols) out.push('');
        return out.map((c) => c.replace(/\\|/g, '\\\\|'));
      };
      const head = '| ' + pad(rows[0]).join(' | ') + ' |';
      const sep = '| ' + pad(rows[0]).map(() => '---').join(' | ') + ' |';
      const body = rows.slice(1).map((r) => '| ' + pad(r).join(' | ') + ' |');
      return [head, sep, ...body].join('\\n');
    };

    const harvestViewport = () => {
      const sRect = isRootScroller ? { top: 0 } : scroller.getBoundingClientRect();
      const scrollTop = getScrollTop();

      if (cfg.includeLinks) {
        const anchors = contentRoot.querySelectorAll('a[href]');
        for (const a of anchors) {
          if (!isVisible(a)) continue;
          const href = a.href;
          if (!href || href.startsWith('javascript:')) continue;
          const txt = normSpace(a.innerText || a.textContent || '');
          if (txt && !linksMap.has(href)) linksMap.set(href, txt.slice(0, 160));
        }
      }

      // 1. 抓取可见表格或 ARIA Grid
      const domTables = contentRoot.querySelectorAll('table, [role="table"], [role="grid"], [role="treegrid"]');
      const handledInside = new WeakSet();
      for (const tbl of domTables) {
        if (!isVisible(tbl)) continue;
        const rows = extractTableRows(tbl);
        if (!rows.length) continue;
        const r = tbl.getBoundingClientRect();
        const vy = r.top - sRect.top + scrollTop;
        const tblId = blockIdOf(tbl) || ('tbl:' + rows.map((row) => row.join('|')).join('||').slice(0, 240));
        if (!seenTableKeys.has(tblId)) {
          seenTableKeys.add(tblId);
          tables.push(rows);
        }
        addBlock(tblId, rowsToMd(rows), vy);
        tbl.querySelectorAll('*').forEach((child) => handledInside.add(child));
      }

      // 2. 抓取结构化文本块（标题、代码块、列表项、文档行块）
      const selector = [
        'h1, h2, h3, h4, h5, h6',
        '[role="heading"]',
        'pre',
        'blockquote',
        'li, [role="listitem"]',
        'p',
        '[data-block-id]',
        '[data-line-index]',
        '.ace-line',
        '.ne-p',
        '.heading-h1, .heading-h2, .heading-h3'
      ].join(', ');

      const candidates = Array.from(contentRoot.querySelectorAll(selector));
      if (candidates.length > 0) {
        for (const el of candidates) {
          if (handledInside.has(el) || !isVisible(el)) continue;
          // 跳过包含其他匹配子块的容器，避免父子块各取一遍导致重复
          let hasBlockChild = false;
          for (const child of el.children) {
            if (child.matches && child.matches(selector) && isVisible(child)) {
              hasBlockChild = true;
              break;
            }
          }
          if (hasBlockChild) continue;

          const rawText = normSpace(el.innerText || el.textContent || '');
          if (!rawText) continue;
          const r = el.getBoundingClientRect();
          const vy = r.top - sRect.top + scrollTop;
          const key = blockIdOf(el);
          const tag = el.tagName.toLowerCase();

          let formatted = rawText;
          if (/^h[1-6]$/.test(tag)) {
            const lvl = Number(tag[1]);
            formatted = '#'.repeat(lvl) + ' ' + rawText.replace(/\\n+/g, ' ');
          } else if (el.getAttribute('role') === 'heading') {
            const lvl = Math.max(1, Math.min(6, Number(el.getAttribute('aria-level') || 2)));
            formatted = '#'.repeat(lvl) + ' ' + rawText.replace(/\\n+/g, ' ');
          } else if (tag === 'pre') {
            formatted = '\`\`\`\\n' + rawText + '\\n\`\`\`';
          } else if (tag === 'blockquote') {
            formatted = rawText.split('\\n').map((l) => '> ' + l).join('\\n');
          } else if (tag === 'li' || el.getAttribute('role') === 'listitem') {
            const link = cfg.includeLinks ? el.querySelector('a[href]') : null;
            if (link && link.href && !link.href.startsWith('javascript:')) {
              formatted = '- [' + rawText.replace(/\\n+/g, ' ') + '](' + link.href + ')';
            } else {
              formatted = '- ' + rawText.replace(/\\n+/g, ' ');
            }
          }
          addBlock(key, formatted, vy);
        }
      } else {
        const fallbackText = normSpace(contentRoot.innerText || '');
        if (fallbackText) addBlock('body:root', fallbackText, scrollTop);
      }
    };

    // 先滚回顶部再逐屏步进
    if (getScrollTop() > 8) {
      setScrollTop(0);
      await sleep(cfg.settleMs);
    }

    let steps = 0;
    let stagnant = 0;
    while (steps < cfg.maxSteps) {
      steps += 1;
      harvestViewport();
      const cur = getScrollTop();
      const vh = viewportHeight();
      const maxScroll = Math.max(0, scroller.scrollHeight - vh);
      if (cur >= maxScroll - 4) break;
      const next = Math.min(maxScroll, cur + Math.max(160, Math.floor(vh * 0.72)));
      setScrollTop(next);
      await sleep(cfg.settleMs);
      const after = getScrollTop();
      if (Math.abs(after - cur) < 2) {
        stagnant += 1;
        if (stagnant >= 2) break;
      } else {
        stagnant = 0;
      }
    }

    if (cfg.restoreScroll) {
      setScrollTop(initialScrollTop);
    }

    // 检测是否存在大面积 Canvas（如腾讯在线表格 / 飞书表格画布）
    let canvasCenter = null;
    for (const c of document.querySelectorAll('canvas')) {
      if (!isVisible(c)) continue;
      const r = c.getBoundingClientRect();
      if (r.width >= 240 && r.height >= 160) {
        canvasCenter = { x: Math.round(r.left + r.width * 0.35), y: Math.round(r.top + r.height * 0.35) };
        break;
      }
    }

    const mdParts = orderedKeys.map((k) => blocksByKey.get(k).text);
    const links = Array.from(linksMap.entries()).map(([url, text]) => ({ text, url }));
    return {
      title: document.title || '',
      url: location.href,
      steps,
      blocks: mdParts.length,
      markdown: mdParts.join('\\n\\n'),
      tables,
      links,
      canvasCenter
    };
  })()`

  const raw = (options.frame
    ? await evalInFrame(tabRef, harvestScript, options.frame)
    : await evalSource(tabRef, harvestScript)) as {
    title: string
    url: string
    steps: number
    blocks: number
    markdown: string
    tables: string[][][]
    links: Array<{ text: string; url: string }>
    canvasCenter: { x: number; y: number } | null
  }

  let strategy: DocExtractResult['strategy'] = 'virtual_scroll'
  let fullMarkdown = raw.markdown ?? ''
  const tables = [...(raw.tables ?? [])]

  // Canvas 在线表格兜底：DOM 几乎没拿到正文且存在主画布时，通过无焦点全选复制读取表格单元格并还原系统剪贴板
  if (
    options.clipboardFallback !== false &&
    !options.frame &&
    fullMarkdown.trim().length < 80 &&
    raw.canvasCenter &&
    !wc.isDestroyed()
  ) {
    const previousClipboard = await Promise.resolve(clipboard.readText())
    const mod = process.platform === 'darwin' ? 'meta' : 'control'
    try {
      await Promise.resolve(clipboard.writeText(''))
      const { x, y } = raw.canvasCenter
      wc.sendInputEvent({ type: 'mouseDown', x, y, button: 'left', clickCount: 1 })
      wc.sendInputEvent({ type: 'mouseUp', x, y, button: 'left', clickCount: 1 })
      await new Promise((r) => setTimeout(r, 80))
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'a', modifiers: [mod] })
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'a', modifiers: [mod] })
      await new Promise((r) => setTimeout(r, 80))
      wc.sendInputEvent({ type: 'keyDown', keyCode: 'c', modifiers: [mod] })
      wc.sendInputEvent({ type: 'keyUp', keyCode: 'c', modifiers: [mod] })

      let copied = ''
      for (let i = 0; i < 8; i += 1) {
        await new Promise((r) => setTimeout(r, 90))
        copied = await Promise.resolve(clipboard.readText())
        if (copied.trim()) break
      }
      if (copied.trim()) {
        const parsed = tsvToTableAndMarkdown(copied)
        if (parsed.rows.length > 0) tables.push(parsed.rows)
        if (parsed.markdown) {
          strategy = fullMarkdown.trim() ? 'hybrid' : 'canvas_clipboard'
          fullMarkdown = fullMarkdown.trim() ? `${fullMarkdown}\n\n${parsed.markdown}` : parsed.markdown
        }
      }
    } finally {
      await Promise.resolve(clipboard.writeText(previousClipboard))
    }
  }

  let savedPath: string | undefined
  let savedBytes: number | undefined
  if (savePath) {
    mkdirSync(dirname(savePath), { recursive: true })
    const buf = Buffer.from(fullMarkdown, 'utf8')
    writeFileSync(savePath, buf)
    savedPath = savePath
    savedBytes = buf.byteLength
  }

  const truncated = fullMarkdown.length > maxChars
  const returnedMarkdown = truncated ? `${fullMarkdown.slice(0, maxChars)}\n\n...[truncated]` : fullMarkdown

  return {
    tabId: tabRef.id,
    title: raw.title || tabRef.title || '',
    url: raw.url || tabRef.url || '',
    strategy,
    steps: raw.steps ?? 1,
    blocks: raw.blocks ?? 0,
    markdown: returnedMarkdown,
    tables,
    ...(includeLinks && raw.links?.length ? { links: raw.links.slice(0, 500) } : {}),
    ...(truncated ? { truncated: true } : {}),
    ...(savedPath ? { savedPath, bytes: savedBytes } : {})
  }
}
