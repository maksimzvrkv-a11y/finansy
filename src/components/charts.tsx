import {
  Bar,
  BarChart as RBarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis
} from 'recharts'
import { CHART_COLORS } from '../lib/chart-colors'
import { num, rub } from '../lib/format'

export interface Slice {
  name: string
  value: number
  color?: string
}

const tooltipStyle = {
  background: 'var(--surface)',
  border: '1px solid var(--line)',
  borderRadius: 12,
  fontSize: 12,
  color: 'var(--text)',
  boxShadow: '0 4px 16px rgba(16,24,40,0.12)'
}

export function DonutChart({
  data,
  total,
  centerLabel,
  height = 180
}: {
  data: Slice[]
  total: number
  centerLabel: string
  height?: number
}) {
  const slices = data.filter((d) => d.value > 0)
  return (
    <div className="relative" style={{ height }}>
      <ResponsiveContainer width="100%" height="100%">
        <PieChart>
          <Pie
            data={slices.length ? slices : [{ name: 'Нет данных', value: 1, color: 'var(--line)' }]}
            dataKey="value"
            nameKey="name"
            innerRadius="62%"
            outerRadius="96%"
            paddingAngle={slices.length > 1 ? 1.5 : 0}
            stroke="none"
            isAnimationActive={false}
          >
            {(slices.length ? slices : [{ name: 'Нет данных', value: 1, color: 'var(--line)' }]).map(
              (s, i) => (
                <Cell key={s.name + i} fill={s.color ?? CHART_COLORS[i % CHART_COLORS.length]} />
              )
            )}
          </Pie>
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number) => [rub(Number(v)), '']}
            separator=""
          />
        </PieChart>
      </ResponsiveContainer>
      <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center">
        <span className="text-[11px] uppercase tracking-wide text-ink-faint">{centerLabel}</span>
        <span className="tnum text-[15px] font-semibold text-ink">{num(total)} ₽</span>
      </div>
    </div>
  )
}

export function DonutLegend({ data, total }: { data: Slice[]; total: number }) {
  const rows = data.filter((d) => d.value > 0)
  if (!rows.length) return <p className="text-xs text-ink-faint">Нет данных за период</p>
  return (
    <ul className="mt-2 space-y-1.5">
      {rows.map((d, i) => {
        const share = total > 0 ? (d.value / total) * 100 : 0
        return (
          <li key={d.name} className="flex items-center gap-2 text-[13px]">
            <span
              className="h-2.5 w-2.5 shrink-0 rounded-[3px]"
              style={{ background: d.color ?? CHART_COLORS[i % CHART_COLORS.length] }}
            />
            <span className="min-w-0 flex-1 truncate text-ink-soft">{d.name}</span>
            <span className="tnum shrink-0 font-medium text-ink">{num(d.value)} ₽</span>
            <span className="tnum w-10 shrink-0 text-right text-ink-faint">
              {share.toFixed(0)}%
            </span>
          </li>
        )
      })}
    </ul>
  )
}

export interface BarRow {
  name: string
  plan: number
  fact: number
}

export function PlanFactBars({ data }: { data: BarRow[] }) {
  return (
    <div className="flex flex-col">
      <div style={{ height: Math.max(200, data.length * 46) }}>
        <ResponsiveContainer width="100%" height="100%">
        <RBarChart data={data} layout="vertical" margin={{ top: 4, right: 12, bottom: 4, left: 0 }}>
          <CartesianGrid horizontal={false} stroke="var(--line)" />
          <XAxis
            type="number"
            tick={{ fontSize: 10, fill: 'var(--text-faint)' }}
            tickFormatter={(v) => num(Number(v))}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="name"
            width={104}
            tick={{ fontSize: 11, fill: 'var(--text-soft)' }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={tooltipStyle}
            formatter={(v: number, n: string) => [rub(Number(v)), n === 'plan' ? 'План' : 'Факт']}
            cursor={{ fill: 'var(--surface-2)' }}
          />
          <Bar dataKey="plan" name="plan" fill="#9fb3e6" radius={[4, 4, 4, 4]} barSize={9} />
          <Bar dataKey="fact" name="fact" fill="#2458d8" radius={[4, 4, 4, 4]} barSize={9} />
        </RBarChart>
        </ResponsiveContainer>
      </div>
      <div className="mt-2 flex items-center gap-4 px-1 text-[11px] text-ink-faint">
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[2px]" style={{ background: '#9fb3e6' }} /> План
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span className="h-2 w-3 rounded-[2px]" style={{ background: '#2458d8' }} /> Факт
        </span>
      </div>
    </div>
  )
}
