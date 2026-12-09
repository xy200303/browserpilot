import { useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { cn } from 'cn'

export type SegmentedOption<K extends string> = {
  value: K
  label: ReactNode
  activeClassName?: string
}

export function SegmentedControl<K extends string>({
  value,
  options,
  onValueChange,
  size = 'md',
  surface = 'canvas',
  className
}: {
  value: K
  options: readonly SegmentedOption<K>[]
  onValueChange: (next: K) => void
  size?: 'xs' | 'sm' | 'md'
  surface?: 'canvas' | 'surface'
  className?: string
}) {
  const rootRef = useRef<HTMLDivElement>(null)
  const btnRefs = useRef<Map<K, HTMLButtonElement>>(new Map())
  const mountedRef = useRef(false)
  const [pill, setPill] = useState<{ left: number; width: number; ready: boolean; animated: boolean }>({
    left: 0,
    width: 0,
    ready: false,
    animated: false
  })

  useLayoutEffect(() => {
    const measure = (animate: boolean): void => {
      const root = rootRef.current
      const btn = btnRefs.current.get(value)
      if (!root || !btn) return
      const left = btn.offsetLeft
      const width = btn.offsetWidth
      setPill((prev) =>
        prev.left === left && prev.width === width && prev.ready && prev.animated === animate
          ? prev
          : { left, width, ready: width > 0, animated: animate }
      )
    }

    measure(mountedRef.current)
    mountedRef.current = true

    const root = rootRef.current
    if (!root) return
    const observer = new ResizeObserver(() => measure(false))
    observer.observe(root)
    for (const el of btnRefs.current.values()) observer.observe(el)
    return () => observer.disconnect()
  }, [value, options.length])

  const activeOpt = options.find((opt) => opt.value === value)
  const padClass = size === 'xs' ? 'p-0.5 text-[11px] rounded-lg' : size === 'sm' ? 'p-1 text-xs rounded-xl' : 'p-1 text-xs rounded-xl'
  const itemPadClass =
    size === 'xs' ? 'px-2 py-0.5 rounded-md' : size === 'sm' ? 'px-2.5 py-1 rounded-lg' : 'px-3 py-1.5 rounded-lg'
  const pillRadiusClass = size === 'xs' ? 'rounded-md' : 'rounded-lg'

  return (
    <div
      ref={rootRef}
      role="tablist"
      className={cn(
        'relative inline-flex items-center border border-border/80 select-none',
        surface === 'canvas' ? 'bg-bp-canvas' : 'bg-bp-surface',
        padClass,
        className
      )}
    >
      {pill.ready && (
        <span
          aria-hidden="true"
          className={cn(
            'pointer-events-none absolute inset-y-0 my-auto shadow-2xs',
            size === 'xs' ? 'h-[calc(100%-4px)]' : 'h-[calc(100%-8px)]',
            surface === 'canvas' ? 'bg-bp-surface' : 'bg-secondary',
            pillRadiusClass,
            pill.animated && 'transition-[transform,width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)] motion-reduce:transition-none'
          )}
          style={{
            width: `${pill.width}px`,
            transform: `translate3d(${pill.left}px, 0, 0)`,
            left: 0
          }}
        />
      )}
      {options.map((opt) => {
        const active = opt.value === value
        return (
          <button
            key={opt.value}
            ref={(el) => {
              if (el) btnRefs.current.set(opt.value, el)
              else btnRefs.current.delete(opt.value)
            }}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => {
              if (opt.value !== value) onValueChange(opt.value)
            }}
            className={cn(
              'relative z-10 inline-flex items-center justify-center gap-1.5 font-medium whitespace-nowrap transition-colors outline-none focus-visible:ring-2 focus-visible:ring-ring/50',
              itemPadClass,
              active ? opt.activeClassName || 'text-foreground' : 'text-muted-foreground hover:text-foreground'
            )}
          >
            {opt.label}
          </button>
        )
      })}
    </div>
  )
}
