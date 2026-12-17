import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { useStore } from '../store/useStore'
import {
  accountBalances,
  accountFullLabel,
  accountShortfall,
  computePlan,
  defaultSourceAccountId,
  expenseFactsByCategory,
  freeExpenses,
  freeLimitsUsage,
  goalSaved,
  goalTarget,
  incomeReconciliation,
  operationsForMonth,
  operationsOfKind,
  plannedExpenseSuggestions,
  receiptAllocations,
  reconcileAccounts,
  transfers,
  unexpectedExpenses
} from '../lib/engine'
import { formatDate, monthKey, monthLabel, nextMonth, todayISO } from '../lib/dates'
import { operationsToCSV, csvFileName } from '../lib/csv'
import { downloadFile } from '../lib/download'
import { num, plural, rub } from '../lib/format'
import type { Expense, Goal, Income, Operation } from '../types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Money,
  ProgressBar,
  SectionTitle,
  Sheet,
  cx,
  useToast
} from '../components/ui'
import { NumericInput } from '../components/NumericInput'
import { CopyButton } from '../components/CopyButton'
import {
  IconChevronRight,
  IconDownload,
  IconPencil,
  IconPlus,
  IconTrash
} from '../components/icons'
import { MonthSwitcher } from '../components/MonthSwitcher'

type Tab = 'income' | 'mandatory' | 'free' | 'transfers' | 'history'

const inputCls =
  'h-11 w-full rounded-xl border border-line bg-surface2 px-3 text-[16px] text-ink outline-none focus:border-accent'

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-soft">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-faint">{hint}</span>}
    </label>
  )
}

export function Finances() {
  const s = useStore()
  const toast = useToast()
  const plan = computePlan(s, s.settings.month)
  const month = s.settings.month

  const [tab, setTab] = useState<Tab>('income')
  const [sheet, setSheet] = useState<null | 'receipt' | 'expense' | 'free' | 'distribute' | 'unexpected'>(null)
  const [incomeEditing, setIncomeEditing] = useState<Income | 'new' | null>(null)
  const [editingOp, setEditingOp] = useState<Operation | null>(null)
  const [factCategory, setFactCategory] = useState<{ category: string; plan: number } | null>(null)
  const [quick, setQuick] = useState(0)
  const [quickCategory, setQuickCategory] = useState('Свободные траты')
  const [transferFrom, setTransferFrom] = useState<Record<string, string>>({})

  const opDate = month === monthKey() ? todayISO() : `${month}-28`

  const monthSources = useMemo(
    () =>
      s.incomes.filter(
        (i) =>
          i.recurring ||
          (i.month ? i.month === month : false) ||
          (i.date ? i.date.slice(0, 7) === month : false)
      ),
    [s.incomes, month]
  )

  const incomeOps = operationsOfKind(s, month, ['income'])
  const allocations = receiptAllocations(s, plan)

  const factMap = expenseFactsByCategory(s, month)
  const planByCategory = new Map<string, number>()
  s.expenses
    .filter((e) => e.mandatory)
    .forEach((e) => planByCategory.set(e.category, (planByCategory.get(e.category) ?? 0) + e.plan))
  const categories = [
    ...new Set([
      ...s.expenses.filter((e) => e.mandatory).map((e) => e.category),
      ...factMap.keys()
    ])
  ]

  const freeOps = freeExpenses(s, month)
  const freeSpent = freeOps.reduce((a, o) => a + o.amount, 0)
  const freeLeft = plan.freeLeft
  const unexpectedOps = unexpectedExpenses(s, month)
  const unexpectedTotal = unexpectedOps.reduce((a, o) => a + o.amount, 0)

  const incomeRecon = incomeReconciliation(s, month)
  const suggestions = plannedExpenseSuggestions(s, month)
  const limits = freeLimitsUsage(s, month)
  const balances = accountBalances(s, month)
  const recon = reconcileAccounts(s, month)
  const balanceById = new Map(balances.map((b) => [b.account.id, b.balance]))

  const history = useMemo(() => [...operationsForMonth(s, month)].reverse(), [s.operations, month])
  const historyIncome = history.filter((o) => o.kind === 'income').reduce((a, o) => a + o.amount, 0)
  const historyExpense = history.filter((o) => o.kind === 'expense').reduce((a, o) => a + o.amount, 0)
  const historySavings = history
    .filter((o) => o.kind === 'contribution' || o.kind === 'transfer')
    .reduce((a, o) => a + o.amount, 0)

  const rows = transfers(s, plan)

  const postWithUndo = (entries: { category: string; amount: number }[]) => {
    const before = new Set(useStore.getState().operations.map((o) => o.id))
    const added = s.postPlannedExpenses(entries)
    const created = useStore
      .getState()
      .operations.filter((o) => !before.has(o.id))
      .map((o) => o.id)
    return { added, created }
  }

  const opAccountNote = (op: Operation): string => {
    if (op.kind === 'correction') return ''
    if (op.kind === 'income' || op.kind === 'interest')
      return op.toAccountId ? accountFullLabel(s, op.toAccountId) : ''
    if (op.kind === 'expense') return op.fromAccountId ? accountFullLabel(s, op.fromAccountId) : ''
    const goal = op.goalId ? s.goals.find((g) => g.id === op.goalId) : undefined
    const to = op.toAccountId ?? goal?.accountId
    if (!op.fromAccountId && !to) return ''
    return `${op.fromAccountId ? accountFullLabel(s, op.fromAccountId) : '—'} → ${
      to ? accountFullLabel(s, to) : '—'
    }`
  }

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-ink-faint">Месяц</p>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Финансы</h1>
        </div>
        <MonthSwitcher month={month} onChange={s.setMonth} compact />
      </header>

      <Button
        variant="secondary"
        className="h-11 w-full"
        onClick={() => {
          const next = nextMonth(month)
          const confirmed = window.confirm(
            `Перейти на ${monthLabel(next)}? Повторяющиеся доходы и обязательные расходы будут добавлены операциями в новый месяц. Текущий месяц не изменится.`
          )
          if (!confirmed) return
          const res = s.rolloverMonth()
          const parts: string[] = []
          if (res.addedIncomes.length) parts.push(`доходы: ${res.addedIncomes.join(', ')}`)
          if (res.addedExpenses.length) parts.push(`расходы: ${res.addedExpenses.join(', ')}`)
          toast(
            res.month
              ? parts.length
                ? `Перенос: ${parts.join(' · ')}`
                : 'В целевом месяце уже есть все операции'
              : 'Перенос не выполнен'
          )
        }}
      >
        Перейти на следующий месяц
      </Button>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['income', 'Доходы'],
            ['mandatory', 'Обязательные'],
            ['free', 'Свободные'],
            ['transfers', 'Переводы'],
            ['history', 'История']
          ] as [Tab, string][]
        ).map(([value, label]) => (
          <button
            key={value}
            type="button"
            aria-pressed={tab === value}
            onClick={() => setTab(value)}
            className={cx(
              'h-9 shrink-0 rounded-full px-3.5 text-[13px] font-medium transition-colors',
              tab === value
                ? 'bg-accent text-accent-on'
                : 'border border-line bg-surface text-ink-soft hover:bg-surface2'
            )}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'income' && (
        <div className="space-y-4">
          <Card className="p-4">
            <p className="text-xs text-ink-faint">Доход за месяц</p>
            <p className="tnum mt-1 text-[26px] font-semibold leading-none text-ink">
              {rub(plan.income)}
            </p>
            <div className="mt-3 flex items-center justify-between text-[11.5px]">
              <span className="text-ink-faint">
                Поступило: <span className="tnum font-medium text-ink">{rub(plan.incomeActual)}</span>
              </span>
              <span className="text-ink-faint">
                {incomeOps.length}{' '}
                {plural(incomeOps.length, 'поступление', 'поступления', 'поступлений')}
              </span>
            </div>
          </Card>

          <Card className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-ink">План против поступлений</p>
                <p className="mt-0.5 text-[11px] text-ink-faint">Разница по фактическим операциям месяца</p>
              </div>
              <Badge tone={incomeRecon.diff === 0 ? 'ok' : incomeRecon.diff > 0 ? 'accent' : 'warn'}>
                {incomeRecon.diff === 0
                  ? 'совпадает'
                  : `${incomeRecon.diff > 0 ? '+' : '−'}${num(Math.abs(incomeRecon.diff))} ₽`}
              </Badge>
            </div>
            <div className="mt-3 space-y-1.5">
              {incomeRecon.rows.length === 0 && (
                <p className="text-[11.5px] text-ink-faint">Источников и поступлений нет.</p>
              )}
              {incomeRecon.rows.map((row) => (
                <div
                  key={row.sourceId ?? row.title}
                  className="flex items-center justify-between gap-3 text-[12px]"
                >
                  <span className="truncate text-ink-soft">{row.title}</span>
                  <span className="tnum shrink-0 text-ink">
                    {row.actual > 0 ? rub(row.actual) : '—'}
                    <span className="text-ink-faint"> / {rub(row.plan)}</span>
                  </span>
                </div>
              ))}
            </div>
            {incomeRecon.needsAdjustment && (
              <div className="mt-3 rounded-xl bg-warn-soft px-3 py-2">
                <p className="text-[11.5px] leading-snug text-warn">
                  Поступило меньше плана на {rub(Math.abs(incomeRecon.diff))}. План можно пересчитать
                  по фактическим поступлениям.
                </p>
                <Button
                  size="sm"
                  variant="secondary"
                  className="mt-2 w-full"
                  onClick={() => {
                    if (
                      !window.confirm(
                        'Пересчитать план доходов по фактическим поступлениям? Повторяющиеся источники изменятся во всех месяцах.'
                      )
                    )
                      return
                    const changed = s.applyActualIncome(month)
                    toast(changed ? 'План доходов пересчитан' : 'План уже совпадает с фактом')
                  }}
                >
                  Пересчитать план по факту
                </Button>
              </div>
            )}
          </Card>

          <div>
            <SectionTitle
              title="План доходов"
              subtitle="Повторяющиеся и разовые источники"
              action={
                <Button size="sm" variant="primary" onClick={() => setIncomeEditing('new')}>
                  <IconPlus size={15} /> Источник
                </Button>
              }
            />
            <Card className="divide-y divide-line">
              {monthSources.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Пока нет источников дохода." />
                </div>
              )}
              {monthSources.map((i) => (
                <div key={i.id} className="flex items-center gap-2 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <p className="truncate text-[14px] font-medium text-ink">{i.title}</p>
                      {i.recurring && <Badge tone="accent">повтор</Badge>}
                    </div>
                    <p className="mt-0.5 text-[11.5px] text-ink-faint">
                      {i.recurring ? `${i.day}-го числа` : formatDate(i.date)}
                    </p>
                  </div>
                  <span className="tnum text-[15px] font-semibold text-ink">{rub(i.amount)}</span>
                  <button
                    type="button"
                    aria-label={`Изменить доход ${i.title}`}
                    onClick={() => setIncomeEditing(i)}
                    className="grid h-10 w-10 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
                  >
                    <IconPencil size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label={`Удалить доход ${i.title}`}
                    onClick={() => {
                      const removed = { ...i }
                      s.deleteIncome(i.id)
                      toast('Источник удалён', {
                        action: { label: 'Отменить', onClick: () => s.restoreIncome(removed) }
                      })
                    }}
                    className="grid h-10 w-10 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              ))}
            </Card>
          </div>

          <div>
            <SectionTitle
              title="Поступления месяца"
              subtitle="Фактические деньги на счёте"
              action={
                <Button size="sm" variant="primary" onClick={() => setSheet('receipt')}>
                  <IconPlus size={15} /> Поступление
                </Button>
              }
            />
            <Card className="divide-y divide-line">
              {incomeOps.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Поступлений пока нет. План считается по источникам." />
                </div>
              )}
              {incomeOps.map((o) => (
                <div key={o.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">{o.title}</p>
                    <p className="mt-0.5 text-[11.5px] text-ink-faint">
                      {formatDate(o.date)}
                      {o.comment ? ` · ${o.comment}` : ''}
                    </p>
                  </div>
                  <span className="tnum text-[15px] font-semibold text-ok">+{rub(o.amount)}</span>
                  <button
                    type="button"
                    aria-label="Удалить поступление"
                    onClick={() => {
                      const operation = o
                      s.deleteOperation(o.id)
                      toast('Поступление удалено', {
                        action: {
                          label: 'Отменить',
                          onClick: () => s.restoreOperation(operation)
                        }
                      })
                    }}
                    className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              ))}
            </Card>
          </div>

          <div>
            <SectionTitle
              title="Распределение по поступлениям"
              subtitle="Каждая сумма раскладывается по плану"
            />
            <Card className="divide-y divide-line">
              {allocations.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Нет данных для распределения." />
                </div>
              )}
              {allocations.map((a) => (
                <details key={a.id} className="group px-4 py-3">
                  <summary className="flex cursor-pointer list-none items-center justify-between gap-3 [&::-webkit-details-marker]:hidden">
                    <div className="min-w-0">
                      <p className="truncate text-[13.5px] font-medium text-ink">{a.title}</p>
                      <p className="mt-0.5 text-[11px] text-ink-faint">{formatDate(a.date)}</p>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      <span className="tnum text-[14px] font-semibold text-ink">{rub(a.amount)}</span>
                      <IconChevronRight
                        size={15}
                        className="text-ink-faint transition-transform group-open:rotate-90"
                      />
                    </div>
                  </summary>
                  <div className="mt-2 space-y-1 border-t border-line pt-2">
                    {a.rows.map((r) => (
                      <div key={r.title} className="flex items-center justify-between gap-3 text-[12px]">
                        <span className="truncate text-ink-soft">{r.title}</span>
                        <span className="tnum shrink-0 font-medium text-ink">{rub(r.amount)}</span>
                      </div>
                    ))}
                  </div>
                </details>
              ))}
            </Card>
          </div>
        </div>
      )}

      {tab === 'mandatory' && (
        <div className="space-y-4">
          <Card className="p-4">
            <div className="grid grid-cols-3 gap-2">
              <div>
                <p className="text-[11px] text-ink-faint">План</p>
                <p className="tnum mt-1 text-[15px] font-semibold text-ink">{rub(plan.mandatoryPlan)}</p>
              </div>
              <div>
                <p className="text-[11px] text-ink-faint">Факт</p>
                <p className="tnum mt-1 text-[15px] font-semibold text-ink">{rub(plan.mandatoryFact)}</p>
              </div>
              <div>
                <p className="text-[11px] text-ink-faint">Разница</p>
                <p
                  className={cx(
                    'tnum mt-1 text-[15px] font-semibold',
                    plan.mandatoryFact - plan.mandatoryPlan > 0 ? 'text-bad' : 'text-ok'
                  )}
                >
                  {plan.mandatoryFact - plan.mandatoryPlan > 0 ? '+' : ''}
                  {rub(plan.mandatoryFact - plan.mandatoryPlan)}
                </p>
              </div>
            </div>
          </Card>

          {suggestions.length > 0 && (
            <Card className="p-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-[13px] font-medium text-ink">Повторяющиеся расходы</p>
                  <p className="mt-0.5 text-[11px] text-ink-faint">
                    В плане есть, факта за месяц ещё нет
                  </p>
                </div>
                <Badge tone="warn">{suggestions.length}</Badge>
              </div>
              <div className="mt-2 divide-y divide-line">
                {suggestions.map((item) => (
                  <div key={item.category} className="flex items-center justify-between gap-3 py-2">
                    <div className="min-w-0">
                      <p className="truncate text-[12.5px] text-ink">{item.category}</p>
                      <p className="tnum text-[11px] text-ink-faint">план {rub(item.plan)}</p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        const { created } = postWithUndo([
                          { category: item.category, amount: item.plan }
                        ])
                        toast(
                          `Добавлено: ${item.category}`,
                          created.length
                            ? {
                                action: {
                                  label: 'Отменить',
                                  onClick: () => s.deleteOperations(created)
                                }
                              }
                            : undefined
                        )
                      }}
                    >
                      Внести
                    </Button>
                  </div>
                ))}
              </div>
              <Button
                className="mt-2 w-full"
                variant="primary"
                size="sm"
                onClick={() => {
                  const { added, created } = postWithUndo(
                    suggestions.map((item) => ({ category: item.category, amount: item.plan }))
                  )
                  toast(
                    added > 0 ? `Внесено статей: ${added}` : 'Нечего добавлять',
                    created.length
                      ? {
                          action: {
                            label: 'Отменить',
                            onClick: () => s.deleteOperations(created)
                          }
                        }
                      : undefined
                  )
                }}
              >
                Внести все по плану
              </Button>
              <p className="mt-2 text-[11px] leading-snug text-ink-faint">
                Сумма подставляется из плана. Сверху можно добавить фактическую трату.
              </p>
            </Card>
          )}

          <div>
            <SectionTitle title="Обязательные расходы" subtitle="План / факт / разница" />
            <Card className="divide-y divide-line">
              {categories.map((cat) => {
                const planValue = planByCategory.get(cat) ?? 0
                const fact = factMap.get(cat) ?? 0
                const diff = fact - planValue
                const over = diff > 0
                return (
                  <div key={cat} className="flex items-center gap-2 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[14px] font-medium text-ink">{cat}</p>
                        {over && <Badge tone="warn">сверх плана</Badge>}
                      </div>
                      <p className="tnum mt-0.5 text-[11.5px] text-ink-faint">
                        план {rub(planValue)} · факт {rub(fact)}
                      </p>
                    </div>
                    <span
                      className={cx(
                        'tnum text-[13px] font-semibold',
                        over ? 'text-bad' : diff < 0 ? 'text-ink-soft' : 'text-ink'
                      )}
                    >
                      {diff === 0 ? '—' : `${diff > 0 ? '+' : ''}${num(diff)} ₽`}
                    </span>
                    <button
                      type="button"
                      aria-label={`Добавить трату: ${cat}`}
                      onClick={() => setFactCategory({ category: cat, plan: planValue })}
                      className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
                    >
                      <IconPlus size={16} />
                    </button>
                  </div>
                )
              })}
            </Card>
          </div>

          <Button
            variant="secondary"
            className="h-12 w-full border-dashed"
            onClick={() => setSheet('expense')}
          >
            <IconPlus size={17} /> Добавить расход
          </Button>
          <p className="px-1 text-[11px] leading-snug text-ink-faint">
            Новая статья сверх плана уменьшает свободные деньги. Факт собирается из операций и
            пересчитывается при удалении.
          </p>
        </div>
      )}

      {tab === 'free' && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-2">
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Лимит</p>
              <p className="tnum mt-1 text-[14px] font-semibold text-ink">{rub(plan.free)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Потрачено</p>
              <p className="tnum mt-1 text-[14px] font-semibold text-ink">{rub(freeSpent)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Распределено</p>
              <p className="tnum mt-1 text-[14px] font-semibold text-ink">{rub(plan.freeAllocated)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Остаток</p>
              <p
                className={cx(
                  'tnum mt-1 text-[14px] font-semibold',
                  freeLeft <= 0 ? 'text-bad' : 'text-ok'
                )}
              >
                {rub(freeLeft)}
              </p>
            </Card>
          </div>

          {limits.length > 0 && (
            <div>
              <SectionTitle title="Лимиты категорий" subtitle="Свободные траты по категориям" />
              <Card className="divide-y divide-line">
                {limits.map((limit) => (
                  <div key={limit.id} className="px-4 py-3">
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <p className="truncate text-[13px] font-medium text-ink">{limit.category}</p>
                        {limit.status === 'over' ? (
                          <Badge tone="bad">превышен</Badge>
                        ) : limit.status === 'warn' ? (
                          <Badge tone="warn">близко</Badge>
                        ) : null}
                      </div>
                      <span className="tnum shrink-0 text-[12px] text-ink">
                        {rub(limit.spent)}
                        <span className="text-ink-faint"> / {rub(limit.limit)}</span>
                      </span>
                    </div>
                    <ProgressBar
                      className="mt-2"
                      value={Math.min(100, limit.pct)}
                      tone={limit.status === 'over' ? 'bad' : limit.status === 'warn' ? 'warn' : 'ok'}
                    />
                    <p className="mt-1 text-[11px] text-ink-faint">
                      {limit.status === 'over'
                        ? `Сверх лимита ${rub(limit.spent - limit.limit)}`
                        : `Осталось ${rub(limit.left)}`}
                    </p>
                  </div>
                ))}
              </Card>
            </div>
          )}

          <Card className="p-4">
            <p className="mb-2 text-[13px] font-medium text-ink">Быстрый ввод траты</p>
            <select
              className={cx(inputCls, 'mb-2')}
              value={quickCategory}
              onChange={(e) => setQuickCategory(e.target.value)}
              aria-label="Категория свободной траты"
            >
              <option value="Свободные траты">Свободные траты</option>
              {limits.map((limit) => (
                <option key={limit.id} value={limit.category}>
                  {limit.category} · осталось {rub(limit.left)}
                </option>
              ))}
            </select>
            <NumericInput
              value={quick}
              onChange={setQuick}
              max={freeLeft}
              ariaLabel="Сумма свободной траты"
              placeholder="Сумма"
              quick
            />
            <div className="mt-3 flex gap-2">
              <Button
                variant="primary"
                className="flex-1"
                onClick={() => {
                  if (quick <= 0) return
                  s.addExpenseOp({
                    category: quickCategory,
                    amount: quick,
                    date: opDate,
                    mandatory: false
                  })
                  toast('Трата добавлена')
                  setQuick(0)
                }}
              >
                <IconPlus size={16} /> Добавить
              </Button>
              <Button variant="secondary" onClick={() => setSheet('free')} aria-label="Подробная форма">
                <IconPencil size={15} />
              </Button>
            </div>
          </Card>

          <div>
            <SectionTitle
              title="Свободные траты"
              subtitle={`${freeOps.length} ${plural(
                freeOps.length,
                'операция',
                'операции',
                'операций'
              )}`}
            />
            <Card className="divide-y divide-line">
              {freeOps.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Свободных трат пока нет." />
                </div>
              )}
              {freeOps.map((o) => (
                <div key={o.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">
                      {o.category ?? o.title}
                    </p>
                    <p className="mt-0.5 text-[11.5px] text-ink-faint">
                      {formatDate(o.date)}
                      {o.comment ? ` · ${o.comment}` : ''}
                    </p>
                  </div>
                  <Money value={o.amount} className="text-[14px] font-semibold text-ink" />
                  <button
                    type="button"
                    aria-label="Удалить трату"
                    onClick={() => {
                      const operation = o
                      s.deleteOperation(o.id)
                      toast('Трата удалена', {
                        action: {
                          label: 'Отменить',
                          onClick: () => s.restoreOperation(operation)
                        }
                      })
                    }}
                    className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              ))}
            </Card>
          </div>

          <div>
            <SectionTitle
              title="Непредвиденные расходы"
              subtitle={`${unexpectedOps.length} ${plural(
                unexpectedOps.length,
                'трата',
                'траты',
                'трат'
              )} · ${rub(unexpectedTotal)}`}
              action={
                <Button size="sm" variant="primary" onClick={() => setSheet('unexpected')}>
                  <IconPlus size={15} /> Непредвиденный
                </Button>
              }
            />
            <Card className="divide-y divide-line">
              {unexpectedOps.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Непредвиденных трат за месяц нет." />
                </div>
              )}
              {unexpectedOps.map((o) => (
                <div key={o.id} className="flex items-center gap-3 px-4 py-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-[14px] font-medium text-ink">
                      {o.title || o.category}
                    </p>
                    <p className="mt-0.5 flex flex-wrap items-center gap-1.5 text-[11.5px] text-ink-faint">
                      <Badge tone="warn">непредвиденный</Badge>
                      {o.category && o.category !== (o.title || o.category) ? `${o.category} · ` : ''}
                      {formatDate(o.date)}
                      {o.comment ? ` · ${o.comment}` : ''}
                    </p>
                  </div>
                  <span className="tnum shrink-0 text-[14px] font-semibold text-bad">−{rub(o.amount)}</span>
                  <button
                    type="button"
                    aria-label="Изменить непредвиденный расход"
                    onClick={() => setEditingOp(o)}
                    className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
                  >
                    <IconPencil size={15} />
                  </button>
                  <button
                    type="button"
                    aria-label="Удалить непредвиденный расход"
                    onClick={() => {
                      const operation = o
                      s.deleteOperation(o.id)
                      toast('Трата удалена', {
                        action: {
                          label: 'Отменить',
                          onClick: () => s.restoreOperation(operation)
                        }
                      })
                    }}
                    className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                  >
                    <IconTrash size={15} />
                  </button>
                </div>
              ))}
            </Card>
          </div>

          <Button
            variant="secondary"
            className="h-12 w-full"
            onClick={() => setSheet('distribute')}
            disabled={freeLeft <= 0}
          >
            Распределить остаток · {rub(freeLeft)}
          </Button>
        </div>
      )}

      {tab === 'transfers' && (
        <div className="space-y-4">
          <SectionTitle title="Куда перевести" subtitle="Остаток к переводу в этом месяце" />
          <Card className="divide-y divide-line">
            {rows.length === 0 && (
              <div className="p-4">
                <EmptyState text="Переводов нет: всё переведено или цели не финансируются." />
              </div>
            )}
            {rows.map((r) => {
              const from = transferFrom[r.goalId] ?? r.fromAccountId
              const toExists = s.accounts.some((account) => account.id === r.toAccountId)
              return (
                <div key={r.goalId} className="px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[13px] font-semibold text-ink">{r.bank}</p>
                      <p className="mt-0.5 truncate text-[11.5px] text-ink-faint">
                        {r.account} · {r.accountType}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <span className="tnum text-[15px] font-semibold text-ink">{rub(r.amount)}</span>
                      <CopyButton text={String(r.amount)} label={`Скопировать сумму: ${r.goal}`} />
                    </div>
                  </div>
                  <div className="mt-1.5 flex items-center justify-between gap-2 text-[11.5px]">
                    <span className="text-ink-soft">{r.goal}</span>
                    <span className="text-ink-faint">
                      {r.already > 0 ? `уже ${rub(r.already)} · ` : ''}
                      {r.comment}
                    </span>
                  </div>
                  {!toExists && (
                    <p className="mt-1.5 rounded-xl bg-bad-soft px-3 py-2 text-[11px] leading-snug text-bad">
                      Счёт цели не найден. Исправьте цель в настройках.
                    </p>
                  )}
                  <label className="mt-2 block">
                    <span className="mb-1 block text-[11px] text-ink-faint">Со счёта</span>
                    <select
                      className={cx(inputCls, 'h-10 text-[13px]')}
                      value={from}
                      aria-label={`Счёт списания для ${r.goal}`}
                      onChange={(e) =>
                        setTransferFrom((prev) => ({ ...prev, [r.goalId]: e.target.value }))
                      }
                    >
                      {s.accounts.map((account) => (
                        <option key={account.id} value={account.id}>
                          {account.bank} · {account.name} ·{' '}
                          {rub(balanceById.get(account.id) ?? 0)}
                        </option>
                      ))}
                    </select>
                  </label>
                  <Button
                    variant="secondary"
                    size="sm"
                    className="mt-2 w-full"
                    disabled={!from || from === r.toAccountId || !toExists}
                    onClick={() => {
                      if (!from) {
                        toast('Сначала добавьте счёт в настройках')
                        return
                      }
                      const shortfall = accountShortfall(s, from, r.amount, month)
                      if (
                        shortfall > 0 &&
                        !window.confirm(
                          `На счёте не хватает ${rub(shortfall)}. Всё равно отметить перевод?`
                        )
                      ) {
                        return
                      }
                      s.completeTransfer({
                        goalId: r.goalId,
                        fromAccountId: from,
                        toAccountId: r.toAccountId,
                        amount: r.amount,
                        title: `Перевод: ${r.goal}`,
                        comment: `${accountFullLabel(s, from)} → ${accountFullLabel(s, r.toAccountId)}`
                      })
                      toast('Перевод отмечен')
                    }}
                  >
                    Отметить выполненным
                  </Button>
                </div>
              )
            })}
            <div className="flex items-center justify-between px-4 py-3">
              <span className="text-[13px] font-medium text-ink-soft">Итого к переводу</span>
              <span className="tnum text-[15px] font-semibold text-ink">
                {rub(rows.reduce((a, r) => a + r.amount, 0))}
              </span>
            </div>
          </Card>

          <CopyButton
            mode="button"
            className="w-full"
            label="Скопировать всё"
            text={[
              ...rows.map((r) => `${r.bank}, ${r.account}: ${r.amount} ₽ — ${r.goal} (${r.comment})`),
              `Итого: ${rows.reduce((a, r) => a + r.amount, 0)} ₽`
            ].join('\n')}
          />

          <Card className="p-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[13px] font-medium text-ink">Проверка разнесения</p>
                <p className="mt-0.5 text-[11px] text-ink-faint">
                  Все операции привязаны к счетам
                </p>
              </div>
              <Badge tone={recon.unassignedCount === 0 && recon.diff === 0 ? 'ok' : 'warn'}>
                {recon.unassignedCount === 0 && recon.diff === 0
                  ? 'всё разнесено'
                  : recon.unassignedCount > 0
                    ? `${recon.unassignedCount} без счёта`
                    : `разница ${rub(recon.diff)}`}
              </Badge>
            </div>

            <div className="mt-3 space-y-1.5 text-[12px]">
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-soft">Начальные остатки</span>
                <span className="tnum text-ink">{rub(recon.opening)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-soft">Доходы на счета</span>
                <span className="tnum text-ok">{rub(recon.income)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-soft">Расходы со счетов</span>
                <span className="tnum text-ink">{rub(-recon.expense)}</span>
              </div>
              <div className="flex items-center justify-between gap-3">
                <span className="text-ink-soft">Переводы между счетами</span>
                <span className="tnum text-ink">{rub(recon.transfersNet)}</span>
              </div>
              <div className="flex items-center justify-between gap-3 border-t border-line pt-2">
                <span className="font-medium text-ink">Сумма по счетам</span>
                <span className="tnum font-semibold text-ink">{rub(recon.accountsTotal)}</span>
              </div>
            </div>

            {balances.some((b) => b.balance < 0) && (
              <div className="mt-2 rounded-xl bg-bad-soft px-3 py-2 text-[11px] leading-snug text-bad">
                <p className="font-medium">Отрицательный баланс</p>
                {balances
                  .filter((b) => b.balance < 0)
                  .map((b) => (
                    <p key={b.account.id} className="mt-0.5">
                      {b.account.bank} · {b.account.name}: {rub(b.balance)}
                    </p>
                  ))}
              </div>
            )}

            {(recon.unassignedIncome > 0 ||
              recon.unassignedExpense > 0 ||
              recon.unassignedTransfer > 0) && (
              <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[11px] leading-snug text-warn">
                Не распределено по счетам: доходы {rub(recon.unassignedIncome)}, расходы{' '}
                {rub(recon.unassignedExpense)}, переводы {rub(recon.unassignedTransfer)}. Проверьте
                привязку операций к счетам.
              </p>
            )}

            <details className="group mt-2">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-[11.5px] font-medium text-ink-soft [&::-webkit-details-marker]:hidden">
                Остатки по счетам
                <IconChevronRight
                  size={14}
                  className="text-ink-faint transition-transform group-open:rotate-90"
                />
              </summary>
              <div className="mt-1.5 space-y-1">
                {balances.map((b) => (
                  <div
                    key={b.account.id}
                    className="flex items-center justify-between gap-3 text-[11.5px]"
                  >
                    <span className="truncate text-ink-faint">
                      {b.account.bank} · {b.account.name}
                    </span>
                    <span
                      className={cx(
                        'tnum shrink-0',
                        b.balance < 0 ? 'text-bad' : 'text-ink'
                      )}
                    >
                      {rub(b.balance)}
                    </span>
                  </div>
                ))}
              </div>
            </details>
          </Card>

          <p className="px-1 text-[11px] leading-snug text-ink-faint">
            После отметки сумма уменьшает «к переводу» и попадает в историю. Перевод списывается со
            счёта-источника и зачисляется на счёт цели. Приложение не делает переводы само.
          </p>
        </div>
      )}

      {tab === 'history' && (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Доходы</p>
              <p className="tnum mt-1 text-[13.5px] font-semibold text-ok">{rub(historyIncome)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Расходы</p>
              <p className="tnum mt-1 text-[13.5px] font-semibold text-ink">{rub(historyExpense)}</p>
            </Card>
            <Card className="p-3">
              <p className="text-[11px] text-ink-faint">Взносы</p>
              <p className="tnum mt-1 text-[13.5px] font-semibold text-ink">{rub(historySavings)}</p>
            </Card>
          </div>

          <Button
            variant="secondary"
            className="w-full justify-start"
            onClick={() => {
              downloadFile(
                csvFileName(`operacii-${month}`),
                operationsToCSV(s, operationsForMonth(s, month)),
                'text/csv;charset=utf-8'
              )
              toast('CSV готов')
            }}
          >
            <IconDownload size={16} /> Экспорт операций месяца в CSV
          </Button>

          <div>
            <SectionTitle
              title="История операций"
              subtitle="Удаление пересчитывает все итоги"
            />
            <Card className="divide-y divide-line">
              {history.length === 0 && (
                <div className="p-4">
                  <EmptyState text="Операций за месяц нет." />
                </div>
              )}
              {history.map((o) => {
                const sign =
                  o.kind === 'income' || o.kind === 'interest'
                    ? '+'
                    : o.kind === 'expense'
                      ? '−'
                      : o.kind === 'correction'
                        ? o.amount >= 0
                          ? '+'
                          : '−'
                        : '→'
                const tone =
                  o.kind === 'income' || o.kind === 'interest'
                    ? 'text-ok'
                    : o.kind === 'expense' || o.kind === 'correction'
                      ? 'text-ink'
                      : 'text-accent'
                const label =
                  o.kind === 'income'
                    ? 'Доход'
                    : o.kind === 'interest'
                      ? 'Проценты'
                      : o.kind === 'expense'
                        ? o.mandatory
                          ? 'Обязательный'
                          : 'Свободный'
                        : o.kind === 'transfer'
                          ? 'Перевод'
                          : o.kind === 'correction'
                            ? 'Корректировка'
                            : o.allocation
                              ? 'Остаток'
                              : 'Взнос'
                return (
                  <div key={o.id} className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <p className="truncate text-[13.5px] font-medium text-ink">
                          {o.category ?? o.title}
                        </p>
                        <Badge
                          tone={
                            o.kind === 'income' || o.kind === 'interest'
                              ? 'ok'
                              : o.kind === 'expense' && !o.mandatory
                                ? 'neutral'
                                : o.kind === 'correction'
                                  ? 'neutral'
                                  : 'accent'
                          }
                        >
                          {label}
                        </Badge>
                      </div>
                      <p className="mt-0.5 truncate text-[11px] text-ink-faint">
                        {formatDate(o.date)}
                        {o.comment ? ` · ${o.comment}` : ''}
                        {opAccountNote(o) ? ` · ${opAccountNote(o)}` : ''}
                      </p>
                    </div>
                    <span className={cx('tnum text-[14px] font-semibold', tone)}>
                      {sign}
                      {sign === '→' ? ' ' : ''}
                      {num(Math.abs(o.amount))} ₽
                    </span>
                    <button
                      type="button"
                      aria-label="Изменить операцию"
                      onClick={() => setEditingOp(o)}
                      className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
                    >
                      <IconPencil size={15} />
                    </button>
                    <button
                      type="button"
                      aria-label="Удалить операцию"
                      onClick={() => {
                        const operation = o
                        s.deleteOperation(o.id)
                        toast('Операция удалена', {
                          action: {
                            label: 'Отменить',
                            onClick: () => s.restoreOperation(operation)
                          }
                        })
                      }}
                      className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                    >
                      <IconTrash size={15} />
                    </button>
                  </div>
                )
              })}
            </Card>
          </div>
        </div>
      )}

      <SourceSheet
        editing={incomeEditing}
        onClose={() => setIncomeEditing(null)}
        month={month}
      />
      <OperationEditSheet
        operation={editingOp}
        onClose={() => setEditingOp(null)}
      />
      <ReceiptSheet
        open={sheet === 'receipt'}
        onClose={() => setSheet(null)}
        month={month}
        sources={monthSources}
      />
      <ExpenseSheet open={sheet === 'expense'} onClose={() => setSheet(null)} month={month} />
      <FreeSheet open={sheet === 'free'} onClose={() => setSheet(null)} month={month} left={freeLeft} />
      <UnexpectedSheet open={sheet === 'unexpected'} onClose={() => setSheet(null)} month={month} />
      <FactSheet
        key={factCategory?.category ?? 'none'}
        target={factCategory}
        onClose={() => setFactCategory(null)}
        month={month}
      />
      <DistributeSheet
        open={sheet === 'distribute'}
        onClose={() => setSheet(null)}
        unspent={freeLeft}
      />
    </div>
  )
}

function SourceSheet({
  editing,
  onClose,
  month
}: {
  editing: Income | 'new' | null
  onClose: () => void
  month: string
}) {
  const addIncome = useStore((s) => s.addIncome)
  const updateIncome = useStore((s) => s.updateIncome)
  const isNew = editing === 'new'
  const income = editing && editing !== 'new' ? editing : null
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState(0)
  const [day, setDay] = useState(10)
  const [recurring, setRecurring] = useState(true)

  useEffect(() => {
    if (editing === 'new') {
      setTitle('')
      setAmount(0)
      setDay(10)
      setRecurring(true)
    } else if (income) {
      setTitle(income.title)
      setAmount(income.amount)
      setDay(income.day)
      setRecurring(income.recurring)
    }
  }, [editing])

  const save = () => {
    if (amount <= 0) return
    const nextTitle = title.trim() || 'Доход'
    const changed =
      !!income &&
      (income.amount !== amount ||
        income.title !== nextTitle ||
        income.day !== day ||
        income.recurring !== recurring)
    if (income?.recurring && changed) {
      const confirmed = window.confirm(
        `Доход «${income.title}» повторяется каждый месяц. Изменения затронут все месяцы. Сохранить?`
      )
      if (!confirmed) return
    }
    const targetMonth = income?.month ?? income?.date?.slice(0, 7) ?? month
    const lastDay = new Date(
      Number(targetMonth.slice(0, 4)),
      Number(targetMonth.slice(5, 7)),
      0
    ).getDate()
    const sourceDate = `${targetMonth}-${String(Math.min(day, lastDay)).padStart(2, '0')}`
    const payload = {
      title: nextTitle,
      amount,
      day,
      recurring,
      month: recurring ? undefined : targetMonth,
      date: recurring ? undefined : sourceDate
    }
    if (isNew) addIncome(payload)
    else if (income) updateIncome(income.id, payload)
    onClose()
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'Новый источник дохода' : 'Изменить источник'}
      footer={
        <Button variant="primary" className="h-12 w-full" onClick={save} disabled={amount <= 0}>
          {isNew ? 'Добавить источник' : 'Сохранить'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Название">
          <input
            className={inputCls}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Зарплата, подработка"
            autoFocus
          />
        </Field>
        <Field label="Сумма">
          <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма дохода" quick />
        </Field>
        <Field label="День поступления">
          <input
            type="number"
            min={1}
            max={31}
            className={inputCls}
            value={day}
            onChange={(e) => setDay(Math.min(31, Math.max(1, Number(e.target.value) || 1)))}
          />
        </Field>
        <label className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-3">
          <span className="text-[13px] text-ink-soft">Повторять каждый месяц</span>
          <input
            type="checkbox"
            checked={recurring}
            onChange={(e) => setRecurring(e.target.checked)}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
        {income?.recurring && (
          <p className="text-[11.5px] leading-snug text-ink-faint">
            Изменения повторяющегося дохода применятся ко всем месяцам.
          </p>
        )}
      </div>
    </Sheet>
  )
}

function ReceiptSheet({
  open,
  onClose,
  month,
  sources
}: {
  open: boolean
  onClose: () => void
  month: string
  sources: { id: string; title: string }[]
}) {
  const addIncomeOp = useStore((s) => s.addIncomeOp)
  const accounts = useStore((s) => s.accounts)
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(`${month}-10`)
  const [comment, setComment] = useState('')
  const [toAccountId, setToAccountId] = useState(
    () =>
      accounts.find((a) => a.kind === 'текущий' || a.kind === 'карта')?.id ??
      accounts[0]?.id ??
      ''
  )

  useEffect(() => {
    setDate(`${month}-10`)
  }, [month])

  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const minDate = `${month}-01`
  const maxDate = `${month}-${String(lastDay).padStart(2, '0')}`

  const save = () => {
    if (amount <= 0) return
    if (date.slice(0, 7) !== month) {
      toast('Дата должна быть в выбранном месяце')
      return
    }
    const nextTitle = title.trim() || 'Поступление'
    const matchedSource = sources.find(
      (source) => source.title.trim().toLowerCase() === nextTitle.toLowerCase()
    )
    addIncomeOp({
      title: nextTitle,
      amount,
      date,
      comment: comment.trim() || undefined,
      sourceId: matchedSource?.id,
      toAccountId: toAccountId || undefined
    })
    setTitle('')
    setAmount(0)
    setComment('')
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Фактическое поступление"
      footer={
        <Button variant="primary" className="h-12 w-full" onClick={save} disabled={amount <= 0}>
          Добавить поступление
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Название">
          <input
            className={inputCls}
            list="income-sources"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Зарплата"
            autoFocus
          />
          <datalist id="income-sources">
            {sources.map((s) => (
              <option key={s.id} value={s.title} />
            ))}
          </datalist>
        </Field>
        <Field label="Сумма">
          <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма поступления" quick />
        </Field>
        <Field label="Дата">
          <input
            type="date"
            className={inputCls}
            min={minDate}
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {accounts.length > 0 && (
          <Field label="Счёт зачисления">
            <select
              className={inputCls}
              value={toAccountId}
              onChange={(e) => setToAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} · {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Комментарий">
          <input
            className={inputCls}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Аванс, вторая часть"
          />
        </Field>
      </div>
    </Sheet>
  )
}

function ExpenseSheet({ open, onClose, month }: { open: boolean; onClose: () => void; month: string }) {
  const s = useStore()
  const toast = useToast()
  const [category, setCategory] = useState('')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState(`${month}-15`)
  const [comment, setComment] = useState('')
  const [fromAccountId, setFromAccountId] = useState(() => defaultSourceAccountId(s))

  const categories = Array.from(new Set(s.expenses.filter((e) => e.mandatory).map((e) => e.category)))

  useEffect(() => {
    setDate(`${month}-15`)
  }, [month])

  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const minDate = `${month}-01`
  const maxDate = `${month}-${String(lastDay).padStart(2, '0')}`

  const save = () => {
    const cat = category.trim()
    if (!cat || amount <= 0) return
    if (date.slice(0, 7) !== month) {
      toast('Дата должна быть в выбранном месяце')
      return
    }
    const existing = s.expenses.some(
      (e) => e.mandatory && e.category.toLowerCase() === cat.toLowerCase()
    )
    s.addExpenseOp({
      category: cat,
      amount,
      date,
      comment: comment.trim() || undefined,
      mandatory: true,
      fromAccountId: fromAccountId || undefined
    })
    toast(existing ? 'Расход добавлен' : 'Расход сверх плана добавлен')
    setCategory('')
    setAmount(0)
    setComment('')
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Новый обязательный расход"
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!category.trim() || amount <= 0}
        >
          Добавить расход
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Категория" hint="Выберите из списка или введите свою">
          <input
            className={inputCls}
            list="expense-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Лекарства"
            autoFocus
          />
          <datalist id="expense-categories">
            {categories.map((c) => (
              <option key={c} value={c} />
            ))}
          </datalist>
        </Field>
        <Field label="Сумма">
          <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма расхода" quick />
        </Field>
        <Field label="Дата">
          <input
            type="date"
            className={inputCls}
            min={minDate}
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {s.accounts.length > 0 && (
          <Field label="Счёт списания">
            <select
              className={inputCls}
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
            >
              {s.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} · {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Комментарий">
          <input
            className={inputCls}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Необязательно"
          />
        </Field>
        <p className="rounded-xl bg-warn-soft px-3 py-2 text-[11.5px] leading-snug text-warn">
          Если статьи не было в плане, она попадёт в «сверх плана» и уменьшит свободные деньги.
        </p>
      </div>
    </Sheet>
  )
}

function FreeSheet({
  open,
  onClose,
  month,
  left
}: {
  open: boolean
  onClose: () => void
  month: string
  left: number
}) {
  const addExpenseOp = useStore((s) => s.addExpenseOp)
  const limits = useStore((s) => s.freeLimits)
  const accounts = useStore((s) => s.accounts)
  const toast = useToast()
  const [amount, setAmount] = useState(0)
  const [category, setCategory] = useState('Свободные траты')
  const [fromAccountId, setFromAccountId] = useState(
    () =>
      accounts.find((a) => a.kind === 'текущий' || a.kind === 'карта')?.id ??
      accounts[0]?.id ??
      ''
  )

  const save = () => {
    if (amount <= 0) return
    addExpenseOp({
      category: category.trim() || 'Свободные траты',
      amount,
      date: month === monthKey() ? todayISO() : `${month}-28`,
      mandatory: false,
      fromAccountId: fromAccountId || undefined
    })
    toast('Трата добавлена')
    setAmount(0)
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Свободная трата"
      footer={
        <Button variant="primary" className="h-12 w-full" onClick={save} disabled={amount <= 0}>
          Добавить трату
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Категория" hint="Категории с лимитом подставляются из настроек">
          <input
            className={inputCls}
            list="free-limit-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            autoFocus
          />
          <datalist id="free-limit-categories">
            {limits.map((l) => (
              <option key={l.id} value={l.category} />
            ))}
          </datalist>
        </Field>
        <Field label="Сумма" hint={`Остаток лимита: ${rub(left)}`}>
          <NumericInput value={amount} onChange={setAmount} max={left} ariaLabel="Сумма траты" quick />
        </Field>
        {accounts.length > 0 && (
          <Field label="Счёт списания">
            <select
              className={inputCls}
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
            >
              {accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} · {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
      </div>
    </Sheet>
  )
}

function UnexpectedSheet({
  open,
  onClose,
  month
}: {
  open: boolean
  onClose: () => void
  month: string
}) {
  const s = useStore()
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState(0)
  const [date, setDate] = useState('')
  const [category, setCategory] = useState('Непредвиденные траты')
  const [comment, setComment] = useState('')
  const [fromAccountId, setFromAccountId] = useState(() => defaultSourceAccountId(s))

  useEffect(() => {
    if (!open) return
    setDate(month === monthKey() ? todayISO() : `${month}-28`)
    setFromAccountId(defaultSourceAccountId(s))
  }, [open, month, s])

  const lastDay = new Date(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0).getDate()
  const minDate = `${month}-01`
  const maxDate = `${month}-${String(lastDay).padStart(2, '0')}`

  const save = () => {
    const cat = (category.trim() || 'Непредвиденные траты').trim()
    if (!title.trim() || amount <= 0) return
    if (date.slice(0, 7) !== month) {
      toast('Дата должна быть в выбранном месяце')
      return
    }
    s.addExpenseOp({
      category: cat,
      title: title.trim(),
      amount,
      date,
      comment: comment.trim() || undefined,
      mandatory: false,
      unexpected: true,
      fromAccountId: fromAccountId || undefined
    })
    toast('Непредвиденный расход добавлен')
    setTitle('')
    setAmount(0)
    setCategory('Непредвиденные траты')
    setComment('')
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Непредвиденный расход"
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!title.trim() || amount <= 0}
        >
          Добавить расход
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Название">
          <input
            className={inputCls}
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Ремонт, штраф, поломка"
            autoFocus
          />
        </Field>
        <Field label="Сумма">
          <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма непредвиденного расхода" quick />
        </Field>
        <Field label="Дата">
          <input
            type="date"
            className={inputCls}
            min={minDate}
            max={maxDate}
            value={date}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        <Field label="Категория" hint="По умолчанию — «Непредвиденные траты»">
          <input
            className={inputCls}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
          />
        </Field>
        {s.accounts.length > 0 && (
          <Field label="Счёт списания">
            <select
              className={inputCls}
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
            >
              {s.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} · {a.name}
                </option>
              ))}
            </select>
          </Field>
        )}
        <Field label="Комментарий">
          <input
            className={inputCls}
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Необязательно"
          />
        </Field>
        <p className="rounded-xl bg-warn-soft px-3 py-2 text-[11.5px] leading-snug text-warn">
          Внеплановая трата уменьшит свободные деньги за месяц и попадает в отдельный отчёт.
        </p>
      </div>
    </Sheet>
  )
}

function FactSheet({
  target,
  onClose,
  month
}: {
  target: { category: string; plan: number } | null
  onClose: () => void
  month: string
}) {
  const s = useStore()
  const toast = useToast()
  const [amount, setAmount] = useState(0)

  const fact = target
    ? operationsOfKind(s, month, ['expense'])
        .filter((o) => o.mandatory && (o.category ?? o.title) === target.category)
        .reduce((a, o) => a + o.amount, 0)
    : 0

  const save = () => {
    if (!target || amount <= 0) return
    s.addExpenseOp({
      category: target.category,
      amount,
      date: month === monthKey() ? todayISO() : `${month}-28`,
      mandatory: true
    })
    toast('Трата добавлена')
    setAmount(0)
    onClose()
  }

  return (
    <Sheet
      open={!!target}
      onClose={onClose}
      title={target ? `Трата: ${target.category}` : 'Трата'}
      footer={
        <Button variant="primary" className="h-12 w-full" onClick={save} disabled={!target || amount <= 0}>
          Добавить {rub(amount)}
        </Button>
      }
    >
      {target && (
        <div className="space-y-3">
          <div className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2.5">
            <span className="text-[13px] text-ink-soft">План / факт</span>
            <span className="tnum text-[14px] font-semibold text-ink">
              {rub(target.plan)} / {rub(fact)}
            </span>
          </div>
          <Field label="Сумма траты">
            <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма траты" quick autoFocus />
          </Field>
          {fact + amount > target.plan && (
            <p className="rounded-xl bg-warn-soft px-3 py-2 text-[11.5px] leading-snug text-warn">
              Превышение на {rub(Math.max(0, fact + amount - target.plan))} уменьшит свободные деньги.
            </p>
          )}
        </div>
      )}
    </Sheet>
  )
}

function OperationEditSheet({
  operation,
  onClose
}: {
  operation: Operation | null
  onClose: () => void
}) {
  const data = useStore()
  const updateOperation = data.updateOperation
  const toast = useToast()
  const [title, setTitle] = useState('')
  const [amount, setAmount] = useState(0)
  const [sign, setSign] = useState<1 | -1>(1)
  const [date, setDate] = useState('')
  const [comment, setComment] = useState('')

  useEffect(() => {
    if (!operation) return
    setTitle(operation.title)
    setAmount(Math.abs(operation.amount))
    setSign(operation.amount < 0 ? -1 : 1)
    setDate(operation.date)
    setComment(operation.comment ?? '')
  }, [operation])

  const save = () => {
    if (!operation || amount <= 0 || !date) return
    const signedAmount = operation.kind === 'correction' ? amount * sign : amount
    if (operation.kind === 'transfer' || operation.kind === 'contribution') {
      const from = operation.fromAccountId ?? operation.accountId
      if (from) {
        const without = {
          ...data,
          operations: data.operations.filter((item) => item.id !== operation.id)
        }
        const shortfall = accountShortfall(without, from, signedAmount, date.slice(0, 7))
        if (
          shortfall > 0 &&
          !window.confirm(`На счёте не хватает ${rub(shortfall)}. Всё равно сохранить?`)
        ) {
          return
        }
      }
    }
    const nextTitle = title.trim() || operation.title
    updateOperation(operation.id, {
      title: nextTitle,
      amount: signedAmount,
      date,
      month: date.slice(0, 7),
      comment: comment.trim() || undefined,
      category: operation.kind === 'expense' ? nextTitle : operation.category
    })
    toast('Операция обновлена')
    onClose()
  }

  return (
    <Sheet
      open={!!operation}
      onClose={onClose}
      title="Изменить операцию"
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!operation || amount <= 0 || !date}
        >
          Сохранить
        </Button>
      }
    >
      {operation && (
        <div className="space-y-3">
          <Field label="Название">
            <input
              className={inputCls}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
            />
          </Field>
          <Field label="Сумма">
            <NumericInput value={amount} onChange={setAmount} ariaLabel="Сумма операции" quick />
          </Field>
          {operation.kind === 'correction' && (
            <div>
              <span className="mb-1 block text-[12px] font-medium text-ink-soft">
                Знак корректировки
              </span>
              <div className="grid grid-cols-2 gap-2">
                <Button
                  variant={sign === 1 ? 'primary' : 'secondary'}
                  aria-pressed={sign === 1}
                  onClick={() => setSign(1)}
                >
                  Плюс
                </Button>
                <Button
                  variant={sign === -1 ? 'primary' : 'secondary'}
                  aria-pressed={sign === -1}
                  onClick={() => setSign(-1)}
                >
                  Минус
                </Button>
              </div>
            </div>
          )}
          <Field label="Дата">
            <input
              type="date"
              className={inputCls}
              value={date}
              onChange={(e) => setDate(e.target.value)}
            />
          </Field>
          <Field label="Комментарий">
            <input
              className={inputCls}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
            />
          </Field>
        </div>
      )}
    </Sheet>
  )
}

function DistributeSheet({
  open,
  onClose,
  unspent
}: {
  open: boolean
  onClose: () => void
  unspent: number
}) {
  const data = useStore()
  const goals = data.goals
  const allocate = useStore((s) => s.allocateRemainder)
  const toast = useToast()
  const [entries, setEntries] = useState<Record<string, number>>({})

  const active = [...goals]
    .filter((g) => goalSaved(data, g) < goalTarget(data, g))
    .sort((a, b) => a.priority - b.priority)
  const sum = Object.values(entries).reduce((a, b) => a + b, 0)
  const left = unspent - sum

  const set = (id: string, v: number) => {
    const others = sum - (entries[id] ?? 0)
    const capped = Math.min(v, Math.max(0, unspent - others))
    setEntries((prev) => ({ ...prev, [id]: capped }))
  }

  const save = () => {
    const list = Object.entries(entries)
      .filter(([, v]) => v > 0)
      .map(([goalId, amount]) => ({ goalId, amount }))
    if (!list.length) return
    const source = defaultSourceAccountId(data)
    const shortfall = accountShortfall(data, source, sum, data.settings.month)
    if (
      shortfall > 0 &&
      !window.confirm(`На счёте не хватает ${rub(shortfall)}. Всё равно распределить?`)
    ) {
      return
    }
    allocate(list)
    toast('Остаток распределён')
    setEntries({})
    onClose()
  }

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Распределить остаток"
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={sum <= 0 || left < 0}
        >
          Распределить {rub(Math.min(sum, unspent))}
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="rounded-xl bg-ok-soft px-3 py-2.5">
          <p className="text-[11px] text-ok">Неизрасходованные свободные</p>
          <p className="tnum mt-0.5 text-[18px] font-semibold text-ok">{rub(unspent)}</p>
        </div>
        {active.length === 0 && <EmptyState text="Все цели уже достигнуты." />}
        {active.map((g: Goal) => {
          const own = entries[g.id] ?? 0
          const max = Math.max(0, unspent - (sum - own))
          return (
            <div key={g.id}>
              <div className="mb-1 flex items-baseline justify-between">
                <span className="text-[12.5px] font-medium text-ink">{g.name}</span>
                <span className="tnum text-[11px] text-ink-faint">
                  нужно {rub(Math.max(0, goalTarget(data, g) - goalSaved(data, g)))}
                </span>
              </div>
              <NumericInput
                value={own}
                onChange={(v) => set(g.id, v)}
                max={max}
                ariaLabel={`Сумма для ${g.name}`}
                placeholder="0"
              />
            </div>
          )
        })}
        <div className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2.5">
          <span className="text-[12.5px] font-medium text-ink-soft">Осталось распределить</span>
          <span className={cx('tnum text-[15px] font-semibold', left < 0 ? 'text-bad' : 'text-ink')}>
            {rub(Math.max(0, left))}
          </span>
        </div>
        <p className="text-[11px] leading-snug text-ink-faint">
          Ввести больше остатка нельзя. Приложение не перекладывает деньги между копилками само.
        </p>
      </div>
    </Sheet>
  )
}
