import type { ReactNode } from 'react'
import { cn } from 'cn'

export type StatefulOption<K extends string = string> = {
  key: K
  content: ReactNode
}

/**
 * 使用 CSS Grid 叠层锁定按钮内容宽度，切换状态文案（如「复制」↔「已复制」）时保持 0px 位移。
 */
export function StatefulLabel<K extends string>({
  active,
  items,
  className
}: {
  active: K
  items: readonly StatefulOption<K>[]
  className?: string
}) {
  return (
    <span className={cn('inline-grid items-center justify-items-center', className)}>
      {items.map((item) => {
        const isCurrent = item.key === active
        return (
          <span
            key={item.key}
            aria-hidden={isCurrent ? undefined : true}
            className={cn(
              'inline-flex items-center justify-center gap-1.5 [grid-area:1/1]',
              !isCurrent && 'invisible pointer-events-none select-none'
            )}
          >
            {item.content}
          </span>
        )
      })}
    </span>
  )
}
