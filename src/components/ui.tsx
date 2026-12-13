import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type ReactNode
} from 'react'
import { IconAlert, IconCheck, IconClose } from './icons'
import { rub } from '../lib/format'

export function cx(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ')
}

export function Card({
  children,
  className,
  onClick
}: {
  children: ReactNode
  className?: string
  onClick?: () => void
}) {
  return (
    <section
      onClick={onClick}
      className={cx('rounded-card border border-line bg-surface shadow-card', className)}
    >
      {children}
    </section>
  )
}

export function Money({ value, className }: { value: number; className?: string }) {
  return <span className={cx('tnum', className)}>{rub(value)}</span>
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger'
type Size = 'sm' | 'md' | 'lg'

const variantClass: Record<Variant, string> = {
  primary: 'bg-accent text-accent-on hover:bg-accent-strong border border-transparent',
  secondary: 'bg-surface text-ink border border-line hover:bg-surface2',
  ghost: 'bg-transparent text-ink-soft border border-transparent hover:bg-surface2',
  danger: 'bg-bad-soft text-bad border border-transparent hover:opacity-90'
}

const sizeClass: Record<Size, string> = {
  sm: 'h-8 px-3 text-[13px] rounded-lg',
  md: 'h-10 px-4 text-sm rounded-xl',
  lg: 'h-12 px-5 text-[15px] rounded-xl'
}

export function Button({
  variant = 'secondary',
  size = 'md',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: Size }) {
  return (
    <button
      type="button"
      className={cx(
        'inline-flex items-center justify-center gap-1.5 font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-45',
        variantClass[variant],
        sizeClass[size],
        className
      )}
      {...rest}
    >
      {children}
    </button>
  )
}

type Tone = 'ok' | 'warn' | 'bad' | 'accent' | 'neutral'

const toneClass: Record<Tone, string> = {
  ok: 'bg-ok-soft text-ok',
  warn: 'bg-warn-soft text-warn',
  bad: 'bg-bad-soft text-bad',
  accent: 'bg-accent-soft text-accent',
  neutral: 'bg-surface2 text-ink-soft'
}

export function Badge({
  tone = 'neutral',
  children,
  className
}: {
  tone?: Tone
  children: ReactNode
  className?: string
}) {
  return (
    <span
      className={cx(
        'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-medium leading-5',
        toneClass[tone],
        className
      )}
    >
      {children}
    </span>
  )
}

export function ProgressBar({
  value,
  tone = 'accent',
  className
}: {
  value: number
  tone?: 'accent' | 'ok' | 'warn' | 'bad'
  className?: string
}) {
  const v = Math.min(100, Math.max(0, value))
  const color =
    tone === 'ok' ? 'bg-ok' : tone === 'warn' ? 'bg-warn' : tone === 'bad' ? 'bg-bad' : 'bg-accent'
  return (
    <div className={cx('h-2 w-full overflow-hidden rounded-full bg-surface2', className)}>
      <div className={cx('h-full rounded-full transition-all', color)} style={{ width: `${v}%` }} />
    </div>
  )
}

export function SectionTitle({
  title,
  action,
  subtitle
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <div className="mb-2 flex items-end justify-between gap-3 px-1">
      <div>
        <h2 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h2>
        {subtitle && <p className="mt-0.5 text-xs text-ink-faint">{subtitle}</p>}
      </div>
      {action}
    </div>
  )
}

export function Segmented<T extends string>({
  value,
  options,
  onChange,
  className
}: {
  value: T
  options: { value: T; label: string }[]
  onChange: (v: T) => void
  className?: string
}) {
  return (
    <div
      role="tablist"
      className={cx('grid gap-1 rounded-xl bg-surface2 p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((o) => {
        const active = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange(o.value)}
            className={cx(
              'h-8 rounded-lg px-2 text-[12.5px] font-medium transition-colors',
              active ? 'bg-surface text-ink shadow-card' : 'text-ink-faint hover:text-ink-soft'
            )}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

export function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-card border border-dashed border-line px-4 py-8 text-center text-sm text-ink-faint">
      {text}
    </div>
  )
}

// ---------- Bottom sheet ----------

export function Sheet({
  open,
  onClose,
  title,
  children,
  footer
}: {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  footer?: ReactNode
}) {
  const panelRef = useRef<HTMLDivElement>(null)
  const previousFocus = useRef<HTMLElement | null>(null)
  const onCloseRef = useRef(onClose)

  useEffect(() => {
    onCloseRef.current = onClose
  }, [onClose])

  useEffect(() => {
    if (!open) return

    previousFocus.current =
      document.activeElement instanceof HTMLElement ? document.activeElement : null

    const focusables = () =>
      Array.from(
        panelRef.current?.querySelectorAll<HTMLElement>(
          'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []
      ).filter((el) => el.offsetParent !== null)

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab') return
      const items = focusables()
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    const t = window.setTimeout(() => {
      const el = panelRef.current?.querySelector<HTMLElement>(
        'input, select, textarea, button[data-autofocus]'
      )
      el?.focus()
    }, 60)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.body.style.overflow = ''
      window.clearTimeout(t)
      previousFocus.current?.focus()
    }
  }, [open])

  if (!open) return null

  return (
    <div className="fixed inset-0 z-50" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/40 fade-in" aria-hidden="true" />
      <div
        ref={panelRef}
        className="sheet-enter absolute inset-x-0 bottom-0 max-h-[92vh] overflow-y-auto rounded-t-3xl border-t border-line bg-surface px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-3 shadow-card sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:w-[440px] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-card sm:border"
      >
        <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line sm:hidden" />
        <div className="mb-3 flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-ink">{title}</h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="Закрыть"
            className="grid h-11 w-11 place-items-center rounded-full text-ink-faint hover:bg-surface2"
          >
            <IconClose size={18} />
          </button>
        </div>
        {children}
        {footer && <div className="mt-4">{footer}</div>}
      </div>
    </div>
  )
}

// ---------- Toast ----------

interface ToastAction {
  label: string
  onClick: () => void
}

interface ToastOptions {
  action?: ToastAction
}

const ToastCtx = createContext<(msg: string, options?: ToastOptions) => void>(() => {})

export function useToast() {
  return useContext(ToastCtx)
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [toast, setToast] = useState<{ message: string; action?: ToastAction } | null>(null)
  const timer = useRef<number | undefined>(undefined)

  const show = useCallback((msg: string, options?: ToastOptions) => {
    setToast({ message: msg, action: options?.action })
    window.clearTimeout(timer.current)
    timer.current = window.setTimeout(
      () => setToast(null),
      options?.action ? 5000 : 2200
    )
  }, [])

  useEffect(() => () => window.clearTimeout(timer.current), [])

  return (
    <ToastCtx.Provider value={show}>
      {children}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fade-in fixed bottom-[calc(88px+env(safe-area-inset-bottom))] left-1/2 z-[60] flex max-w-[calc(100vw-32px)] -translate-x-1/2 items-center gap-2 rounded-full bg-ink px-4 py-2 text-[13px] font-medium text-surface shadow-lg"
        >
          <IconCheck size={16} className="shrink-0" />
          <span className="min-w-0 truncate">{toast.message}</span>
          {toast.action && (
            <button
              type="button"
              onClick={() => {
                toast.action?.onClick()
                setToast(null)
                window.clearTimeout(timer.current)
              }}
              className="ml-1 shrink-0 rounded-full border border-current px-2.5 py-0.5 text-[12px] font-semibold"
            >
              {toast.action.label}
            </button>
          )}
        </div>
      )}
    </ToastCtx.Provider>
  )
}

export function AlertRow({
  tone = 'warn',
  title,
  detail,
  action
}: {
  tone?: Tone
  title: string
  detail?: string
  action?: ReactNode
}) {
  const iconTone = tone === 'bad' ? 'text-bad' : tone === 'ok' ? 'text-ok' : 'text-warn'
  return (
    <div className="flex items-start gap-2.5 py-2.5">
      <span className={cx('mt-0.5 shrink-0', iconTone)}>
        <IconAlert size={17} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="text-[13.5px] font-medium leading-snug text-ink">{title}</p>
        {detail && <p className="mt-0.5 text-xs leading-snug text-ink-faint">{detail}</p>}
      </div>
      {action}
    </div>
  )
}
