import { IconChevronLeft, IconChevronRight } from './icons'
import { monthLabel, nextMonth, prevMonth } from '../lib/dates'

export function MonthSwitcher({
  month,
  onChange,
  compact = false
}: {
  month: string
  onChange: (m: string) => void
  compact?: boolean
}) {
  const label = monthLabel(month)
  return (
    <div
      className={
        compact
          ? 'inline-flex items-center gap-0.5 rounded-full border border-line bg-surface p-0.5'
          : 'flex items-center justify-between gap-2 rounded-xl border border-line bg-surface p-1'
      }
    >
      <button
        type="button"
        aria-label="Предыдущий месяц"
        onClick={() => onChange(prevMonth(month))}
        className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
      >
        <IconChevronLeft size={17} />
      </button>
      <span className="min-w-0 flex-1 truncate px-1 text-center text-[13.5px] font-semibold capitalize text-ink">
        {label}
      </span>
      <button
        type="button"
        aria-label="Следующий месяц"
        onClick={() => onChange(nextMonth(month))}
        className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
      >
        <IconChevronRight size={17} />
      </button>
    </div>
  )
}
