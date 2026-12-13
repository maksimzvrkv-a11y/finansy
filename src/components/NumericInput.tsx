import { useLayoutEffect, useRef, useState } from 'react'
import { num, parseMoney } from '../lib/format'
import { cx } from './ui'

interface Props {
  value: number
  onChange: (n: number) => void
  max?: number
  quick?: boolean
  placeholder?: string
  ariaLabel?: string
  autoFocus?: boolean
  className?: string
}

export function NumericInput({
  value,
  onChange,
  max,
  quick = false,
  placeholder = '0',
  ariaLabel,
  autoFocus,
  className
}: Props) {
  const [focused, setFocused] = useState(false)
  const [revision, setRevision] = useState(0)
  const inputRef = useRef<HTMLInputElement>(null)
  const caretDigits = useRef<number | null>(null)
  const display = value > 0 ? num(value) : ''

  useLayoutEffect(() => {
    const input = inputRef.current
    const digits = caretDigits.current
    caretDigits.current = null
    if (!input || digits === null) return

    let position = 0
    let seen = 0
    while (position < input.value.length && seen < digits) {
      if (/\d/.test(input.value[position])) seen += 1
      position += 1
    }
    input.setSelectionRange(position, position)
  }, [display, revision])

  return (
    <div className={className}>
      <div className="relative">
        <input
          ref={inputRef}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          enterKeyHint="done"
          aria-label={ariaLabel}
          autoFocus={autoFocus}
          placeholder={placeholder}
          value={display}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onChange={(e) => {
            const raw = e.target.value
            const caret = e.target.selectionStart ?? raw.length
            caretDigits.current = raw.slice(0, caret).replace(/\D/g, '').length
            let n = parseMoney(raw)
            if (n < 0) n = 0
            if (max !== undefined && n > max) n = max
            setRevision((current) => current + 1)
            onChange(n)
          }}
          className={cx(
            'tnum h-12 w-full rounded-xl border bg-surface2 px-3.5 pr-9 text-[17px] font-semibold text-ink outline-none transition-colors placeholder:font-normal placeholder:text-ink-faint',
            focused ? 'border-accent' : 'border-line'
          )}
        />
        <span className="pointer-events-none absolute right-3.5 top-1/2 -translate-y-1/2 text-sm text-ink-faint">
          ₽
        </span>
      </div>
      {quick && (
        <div className="mt-2 flex flex-wrap gap-2">
          {[100, 500, 1000].map((d) => (
            <button
              key={d}
              type="button"
              onClick={() => {
                const next = value + d
                onChange(max !== undefined ? Math.min(next, max) : next)
              }}
              className="tnum h-8 rounded-lg border border-line bg-surface px-3 text-[13px] font-medium text-ink-soft hover:bg-surface2"
            >
              +{num(d)}
            </button>
          ))}
          {value > 0 && (
            <button
              type="button"
              onClick={() => onChange(0)}
              className="h-8 rounded-lg px-2.5 text-[13px] font-medium text-ink-faint hover:bg-surface2"
            >
              Сбросить
            </button>
          )}
        </div>
      )}
    </div>
  )
}
