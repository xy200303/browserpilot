const TAU = Math.PI * 2

export function SignalStrip({
  period = 1200,
  height = 68,
  lines = 3,
  amplitude = 9.5,
}: {
  period?: number
  height?: number
  lines?: number
  amplitude?: number
}) {
  const cy = height / 2
  const waves = Array.from({ length: lines }, (_, i) => {
    const n1 = [3, 5, 2][i % 3]!
    const n2 = [7, 11, 13][i % 3]!
    const a1 = amplitude * (1 - i * 0.22)
    const a2 = a1 * 0.42
    const ph = i * 0.9
    let d = ''
    for (let x = 0; x <= period * 2; x += 8) {
      const y = cy + a1 * Math.sin((TAU * n1 * x) / period + ph) + a2 * Math.sin((TAU * n2 * x) / period + ph * 1.7)
      d += (x === 0 ? 'M' : 'L') + x + ' ' + y.toFixed(2)
    }
    const isTop = i === 0
    return {
      d,
      stroke: isTop ? 'var(--bp-blue)' : 'currentColor',
      width: isTop ? 1.45 : 1,
      duration: 28 + i * 9,
      alpha: 1 - i * 0.28,
    }
  })

  return (
    <div className="bp-strip" style={{ height: `${height}px` }}>
      <svg viewBox={`0 0 ${period} ${height}`} preserveAspectRatio="none" role="presentation" aria-hidden="true">
        {waves.map((w, idx) => (
          <g
            key={idx}
            className="bp-wave"
            style={{
              animationDuration: `${w.duration}s`,
              ['--bp-shift' as string]: `-${period}px`,
            }}
          >
            <path
              className="bp-wave-line"
              d={w.d}
              stroke={w.stroke}
              strokeWidth={w.width}
              style={{ opacity: w.alpha }}
            />
          </g>
        ))}
      </svg>
    </div>
  )
}
