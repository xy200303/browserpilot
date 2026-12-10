import { nativeImage, type NativeImage, type WebContents } from 'electron'
import { pickLineColor } from './grid/color'

export type GridRenderOptions = {
  step: number
  labelStep?: number
  originX?: number
  originY?: number
  showOrigin?: boolean
  edgeOnly?: boolean
  spanWidth: number
  spanHeight: number
  jpeg?: boolean
}

const BLOCK = 32

function alphaFor(step: number): number {
  return step >= 50 ? 0.55 : step >= 20 ? 0.4 : 0.32
}

function pixelSize(image: NativeImage, data: Buffer): { width: number; height: number } {
  const size = image.getSize()
  const pixels = Math.floor(data.length / 4)
  if (data.length === size.width * size.height * 4) return { width: size.width, height: size.height }
  const scale = Math.sqrt(pixels / Math.max(1, size.width * size.height))
  const width = Math.max(1, Math.round(size.width * scale))
  return { width, height: Math.max(1, Math.floor(pixels / width)) }
}

type Rgb = { r: number; g: number; b: number }

function buildLineMap(
  data: Buffer,
  pixelsWide: number,
  pixelsHigh: number
): { width: number; height: number; tone: Uint16Array; palette: Rgb[] } {
  const width = Math.max(1, Math.ceil(pixelsWide / BLOCK))
  const height = Math.max(1, Math.ceil(pixelsHigh / BLOCK))
  const cells = width * height
  const red = new Float32Array(cells)
  const green = new Float32Array(cells)
  const blue = new Float32Array(cells)
  const counts = new Uint32Array(cells)
  const sample = pixelsWide * pixelsHigh > 1_500_000 ? 4 : 2
  for (let y = 0; y < pixelsHigh; y += sample) {
    const row = Math.floor(y / BLOCK) * width
    for (let x = 0; x < pixelsWide; x += sample) {
      const i = (y * pixelsWide + x) * 4
      if (i + 3 >= data.length) continue
      const cell = row + Math.floor(x / BLOCK)
      if (cell >= cells) continue
      blue[cell] += data[i]
      green[cell] += data[i + 1]
      red[cell] += data[i + 2]
      counts[cell] += 1
    }
  }

  const palette: Rgb[] = []
  const lookup = new Map<string, number>()
  const tone = new Uint16Array(cells)
  for (let i = 0; i < cells; i += 1) {
    const n = counts[i] > 0 ? counts[i] : 1
    const line = pickLineColor({ r: red[i] / n, g: green[i] / n, b: blue[i] / n })
    const key = `${line.r >> 2},${line.g >> 2},${line.b >> 2}`
    let index = lookup.get(key)
    if (index === undefined) {
      index = palette.length
      lookup.set(key, index)
      palette.push(line)
    }
    tone[i] = index
  }
  return { width, height, tone, palette }
}

// 5x7 crisp bitmap glyphs for 0-9, -, ',', '(', ')', ' '
const GLYPHS: Record<string, number[]> = {
  '0': [0b01110, 0b10001, 0b10011, 0b10101, 0b11001, 0b10001, 0b01110],
  '1': [0b00100, 0b01100, 0b00100, 0b00100, 0b00100, 0b00100, 0b01110],
  '2': [0b01110, 0b10001, 0b00001, 0b00110, 0b01000, 0b10000, 0b11111],
  '3': [0b11110, 0b00001, 0b00001, 0b01110, 0b00001, 0b00001, 0b11110],
  '4': [0b00010, 0b00110, 0b01010, 0b10010, 0b11111, 0b00010, 0b00010],
  '5': [0b11111, 0b10000, 0b11110, 0b00001, 0b00001, 0b10001, 0b01110],
  '6': [0b00110, 0b01000, 0b10000, 0b11110, 0b10001, 0b10001, 0b01110],
  '7': [0b11111, 0b00001, 0b00010, 0b00100, 0b01000, 0b01000, 0b01000],
  '8': [0b01110, 0b10001, 0b10001, 0b01110, 0b10001, 0b10001, 0b01110],
  '9': [0b01110, 0b10001, 0b10001, 0b01111, 0b00001, 0b00010, 0b01100],
  '-': [0b00000, 0b00000, 0b00000, 0b11111, 0b00000, 0b00000, 0b00000],
  ',': [0b00000, 0b00000, 0b00000, 0b00000, 0b00110, 0b00100, 0b01000],
  '(': [0b00010, 0b00100, 0b01000, 0b01000, 0b01000, 0b00100, 0b00010],
  ')': [0b01000, 0b00100, 0b00010, 0b00010, 0b00010, 0b00100, 0b01000],
  ' ': [0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000, 0b00000]
}

function blendPixel(buf: Buffer, w: number, h: number, x: number, y: number, r: number, g: number, b: number, alpha: number): void {
  if (x < 0 || y < 0 || x >= w || y >= h) return
  const idx = (y * w + x) * 4
  const inv = 1 - alpha
  buf[idx] = Math.round(buf[idx] * inv + b * alpha)
  buf[idx + 1] = Math.round(buf[idx + 1] * inv + g * alpha)
  buf[idx + 2] = Math.round(buf[idx + 2] * inv + r * alpha)
  buf[idx + 3] = 255
}

function drawBadgeLabel(buf: Buffer, w: number, h: number, left: number, top: number, text: string): void {
  if (!text) return
  const padX = 3
  const padY = 2
  const charAdvance = 6
  const boxW = text.length * charAdvance - 1 + padX * 2
  const boxH = 7 + padY * 2
  const bx = Math.max(1, Math.min(w - boxW - 1, Math.round(left)))
  const by = Math.max(1, Math.min(h - boxH - 1, Math.round(top)))

  for (let dy = 0; dy < boxH; dy += 1) {
    for (let dx = 0; dx < boxW; dx += 1) {
      // Slightly rounded 1px corner clip
      if ((dx === 0 || dx === boxW - 1) && (dy === 0 || dy === boxH - 1)) continue
      blendPixel(buf, w, h, bx + dx, by + dy, 15, 23, 42, 0.74)
    }
  }

  let cursorX = bx + padX
  const glyphTop = by + padY
  for (const ch of text) {
    const rows = GLYPHS[ch] ?? GLYPHS[' ']
    for (let ry = 0; ry < 7; ry += 1) {
      const mask = rows[ry]
      for (let rx = 0; rx < 5; rx += 1) {
        if ((mask & (1 << (4 - rx))) !== 0) {
          blendPixel(buf, w, h, cursorX + rx, glyphTop + ry, 255, 255, 255, 0.96)
        }
      }
    }
    cursorX += charAdvance
  }
}

/**
 * 纯主进程 BGRA 位图原地绘制 APCA 自适应对比度坐标网格与刻度数字。
 * 彻底省去主窗口 IPC 往返与两次 PNG 编解码，在有头与无头窗口下均可在 ~3ms 内完成。
 */
export async function renderGrid(_wc: WebContents | null, image: NativeImage, options: GridRenderOptions): Promise<NativeImage> {
  const step = Math.round(Number(options.step) || 0)
  const size = image.getSize()
  if (step < 5 || size.width < 2 || size.height < 2) return image

  const src = image.toBitmap()
  if (src.length < 4) return image
  const { width: w, height: h } = pixelSize(image, src)
  const buf = Buffer.from(src)

  const lineMap = buildLineMap(buf, w, h)
  const alpha = alphaFor(step)
  const originX = Number(options.originX) || 0
  const originY = Number(options.originY) || 0
  const spanWidth = Math.max(1, Number(options.spanWidth) || w)
  const spanHeight = Math.max(1, Number(options.spanHeight) || h)
  const scaleX = w / spanWidth
  const scaleY = h / spanHeight
  const labelStep = Math.max(step, Math.round(Number(options.labelStep) || 0) || 100)
  const edgeOnly = Boolean(options.edgeOnly)
  const tickLen = Math.min(12, Math.max(6, Math.round(Math.min(w, h) * 0.03)))

  const colorAt = (px: number, py: number): Rgb => {
    const cx = Math.min(lineMap.width - 1, Math.max(0, Math.floor(px / BLOCK)))
    const cy = Math.min(lineMap.height - 1, Math.max(0, Math.floor(py / BLOCK)))
    return lineMap.palette[lineMap.tone[cy * lineMap.width + cx]] ?? { r: 185, g: 28, b: 28 }
  }

  // Vertical grid lines & top X labels
  const firstCssX = Math.ceil(originX / step) * step
  const endCssX = originX + spanWidth
  for (let cssX = firstCssX; cssX < endCssX; cssX += step) {
    const px = Math.round((cssX - originX) * scaleX)
    if (px <= 0 || px >= w - 1) continue
    if (edgeOnly) {
      for (let py = 0; py < Math.min(h, tickLen); py += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha + 0.15)
      }
      for (let py = Math.max(0, h - tickLen); py < h; py += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha + 0.15)
      }
    } else {
      for (let py = 0; py < h; py += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha)
      }
    }
    if (cssX > originX && cssX % labelStep === 0) {
      drawBadgeLabel(buf, w, h, px + 3, 3, String(cssX))
    }
  }

  // Horizontal grid lines & left Y labels
  const firstCssY = Math.ceil(originY / step) * step
  const endCssY = originY + spanHeight
  for (let cssY = firstCssY; cssY < endCssY; cssY += step) {
    const py = Math.round((cssY - originY) * scaleY)
    if (py <= 0 || py >= h - 1) continue
    if (edgeOnly) {
      for (let px = 0; px < Math.min(w, tickLen); px += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha + 0.15)
      }
      for (let px = Math.max(0, w - tickLen); px < w; px += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha + 0.15)
      }
    } else {
      for (let px = 0; px < w; px += 1) {
        const c = colorAt(px, py)
        blendPixel(buf, w, h, px, py, c.r, c.g, c.b, alpha)
      }
    }
    if (cssY > originY && cssY % labelStep === 0) {
      drawBadgeLabel(buf, w, h, 3, py + 3, String(cssY))
    }
  }

  if (options.showOrigin) {
    drawBadgeLabel(buf, w, h, 3, 3, `(${Math.round(originX)}, ${Math.round(originY)})`)
  }

  const output = nativeImage.createFromBitmap(buf, { width: w, height: h, scaleFactor: 1 })
  return output.isEmpty() ? image : output
}
