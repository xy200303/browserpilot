export function popoverPosition(
  x: number,
  y: number,
  width: number,
  minTop = 8,
  reserve = 320,
  align: 'start' | 'end' = 'start'
): { left: number; top: number } {
  const rawLeft = align === 'end' ? x - width : x
  const left = Math.round(Math.min(Math.max(8, rawLeft), Math.max(8, window.innerWidth - width - 8)))
  const top = Math.round(Math.min(Math.max(y + 6, minTop), Math.max(8, window.innerHeight - reserve)))
  return { left, top }
}
