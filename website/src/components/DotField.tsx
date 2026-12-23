'use client'

import { useEffect, useRef } from 'react'

export function DotField({
  gap = 22,
  radius = 136,
  push = 30,
  alpha = 0.11,
}: {
  gap?: number
  radius?: number
  push?: number
  alpha?: number
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const el = canvasRef.current
    if (!el) return
    const ctx = el.getContext('2d')
    if (!ctx) return

    let w = 0
    let h = 0
    let cols = 0
    let rows = 0
    let field = new Float32Array(0)
    let off: HTMLCanvasElement | null = null
    let raf = 0
    const pointer = { x: -1e4, y: -1e4, active: false }
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let isDark = document.documentElement.classList.contains('dark')

    const staticColor = () =>
      isDark ? `rgba(226, 232, 240, ${(alpha * 1.15).toFixed(3)})` : `rgba(15, 23, 42, ${alpha})`
    const hotColor = () => (isDark ? 'rgba(96, 165, 250, 0.72)' : 'rgba(30, 90, 240, 0.58)')

    const buildStaticLayer = () => {
      off = document.createElement('canvas')
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      off.width = Math.max(1, Math.floor(w * dpr))
      off.height = Math.max(1, Math.floor(h * dpr))
      const octx = off.getContext('2d')
      if (!octx) return
      octx.setTransform(dpr, 0, 0, dpr, 0, 0)
      octx.fillStyle = staticColor()
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          octx.fillRect(c * gap - 0.75, r * gap - 0.75, 1.5, 1.5)
        }
      }
    }

    const draw = () => {
      if (off) {
        ctx.clearRect(0, 0, w, h)
        ctx.drawImage(off, 0, 0, w, h)
      }
      ctx.fillStyle = hotColor()
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = (r * cols + c) * 4
          const dx = field[i] ?? 0
          const dy = field[i + 1] ?? 0
          if (dx === 0 && dy === 0) continue
          const x = c * gap + dx
          const y = r * gap + dy
          const t = Math.min(1, Math.hypot(dx, dy) / push)
          if (t < 0.04) continue
          ctx.globalAlpha = t
          ctx.fillRect(x - 1.1, y - 1.1, 2.2, 2.2)
        }
      }
      ctx.globalAlpha = 1
    }

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      w = el.clientWidth
      h = el.clientHeight
      el.width = Math.max(1, Math.floor(w * dpr))
      el.height = Math.max(1, Math.floor(h * dpr))
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      cols = Math.ceil(w / gap) + 1
      rows = Math.ceil(h / gap) + 1
      field = new Float32Array(cols * rows * 4)
      buildStaticLayer()
      draw()
    }

    const step = () => {
      const r2 = radius * radius
      const k = 0.055
      const damp = 0.86
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const i = (r * cols + c) * 4
          let dx = field[i] ?? 0
          let dy = field[i + 1] ?? 0
          let vx = field[i + 2] ?? 0
          let vy = field[i + 3] ?? 0
          if (!pointer.active && dx === 0 && dy === 0 && vx === 0 && vy === 0) continue
          if (pointer.active) {
            const px = pointer.x - (c * gap + dx)
            const py = pointer.y - (r * gap + dy)
            const d2 = px * px + py * py
            if (d2 < r2) {
              const d = Math.sqrt(d2) || 0.001
              const fall = (1 - d / radius) ** 2
              const f = (fall * push) / Math.max(d, 14)
              vx -= px * f * 0.12
              vy -= py * f * 0.12
            }
          }
          vx += -dx * k
          vy += -dy * k
          vx *= damp
          vy *= damp
          dx += vx
          dy += vy
          if (Math.abs(dx) < 0.02 && Math.abs(dy) < 0.02 && Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) {
            dx = dy = vx = vy = 0
          }
          field[i] = dx
          field[i + 1] = dy
          field[i + 2] = vx
          field[i + 3] = vy
        }
      }
      draw()
      raf = requestAnimationFrame(step)
    }

    const onMove = (e: PointerEvent) => {
      const rect = el.getBoundingClientRect()
      pointer.x = e.clientX - rect.left
      pointer.y = e.clientY - rect.top
      pointer.active = pointer.x > -40 && pointer.x < w + 40 && pointer.y > -40 && pointer.y < h + 40
    }
    const onLeave = () => {
      pointer.active = false
    }

    const themeObserver = new MutationObserver(() => {
      const next = document.documentElement.classList.contains('dark')
      if (next === isDark) return
      isDark = next
      buildStaticLayer()
      draw()
    })
    themeObserver.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] })

    const ro = new ResizeObserver(resize)
    ro.observe(el)
    resize()

    if (!reduced) {
      window.addEventListener('pointermove', onMove, { passive: true })
      window.addEventListener('pointerleave', onLeave)
      raf = requestAnimationFrame(step)
    }

    return () => {
      cancelAnimationFrame(raf)
      ro.disconnect()
      themeObserver.disconnect()
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerleave', onLeave)
    }
  }, [alpha, gap, push, radius])

  return <canvas ref={canvasRef} className="bp-hero-field" aria-hidden="true" />
}
