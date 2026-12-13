import { CHART_COLORS } from '../lib/chart-colors'
import { num } from '../lib/format'

export function MiniDonut({
  data,
  total,
  centerLabel
}: {
  data: { name: string; value: number }[]
  total: number
  centerLabel: string
}) {
  const radius = 38
  const stroke = 16
  const circumference = 2 * Math.PI * radius
  const slices = data.filter((slice) => slice.value > 0)
  let offset = 0

  return (
    <div className="relative" style={{ height: 118 }}>
      <svg viewBox="0 0 100 100" width="100%" height="100%" role="img" aria-label={centerLabel}>
        <circle
          cx="50"
          cy="50"
          r={radius}
          fill="none"
          stroke="var(--surface-2)"
          strokeWidth={stroke}
        />
        {slices.map((slice, index) => {
          const length = total > 0 ? (slice.value / total) * circumference : 0
          const drawn = Math.min(circumference, length + 0.6)
          const circle = (
            <circle
              key={slice.name}
              cx="50"
              cy="50"
              r={radius}
              fill="none"
              stroke={CHART_COLORS[index % CHART_COLORS.length]}
              strokeWidth={stroke}
              strokeDasharray={`${drawn} ${circumference}`}
              strokeDashoffset={-offset}
              transform="rotate(-90 50 50)"
            />
          )
          offset += length
          return circle
        })}
      </svg>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[11px] uppercase tracking-wide text-ink-faint">{centerLabel}</span>
        <span className="tnum text-[13px] font-semibold text-ink">{num(total)} ₽</span>
      </div>
    </div>
  )
}
