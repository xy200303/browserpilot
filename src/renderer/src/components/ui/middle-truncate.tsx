import { cn } from 'cn'

function splitMiddle(text: string, tailChars: number): { head: string; tail: string } {
  if (text.length <= tailChars + 6) return { head: text, tail: '' }
  const dotIdx = text.lastIndexOf('.')
  if (dotIdx > 0 && text.length - dotIdx <= 10) {
    const keepBeforeDot = Math.max(3, tailChars - (text.length - dotIdx))
    const cut = Math.max(4, dotIdx - keepBeforeDot)
    return { head: text.slice(0, cut), tail: text.slice(cut) }
  }
  return { head: text.slice(0, -tailChars), tail: text.slice(-tailChars) }
}

/**
 * 双段响应式中间截断：前半段随容器宽度自适应省略，尾部（文件扩展名与末尾标识字符）始终完整保留。
 */
export function MiddleTruncate({
  text,
  tailChars = 10,
  title,
  className
}: {
  text: string
  tailChars?: number
  title?: string
  className?: string
}) {
  const { head, tail } = splitMiddle(text, tailChars)
  if (!tail) {
    return (
      <span className={cn('truncate', className)} title={title ?? text}>
        {text}
      </span>
    )
  }
  return (
    <span className={cn('inline-flex max-w-full min-w-0 items-baseline', className)} title={title ?? text}>
      <span className="min-w-0 truncate">{head}</span>
      <span className="shrink-0 whitespace-pre">{tail}</span>
    </span>
  )
}
