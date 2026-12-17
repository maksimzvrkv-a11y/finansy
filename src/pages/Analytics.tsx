import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore'
import { computePlan, getAccount, operationsOfKind } from '../lib/engine'
import { monthKey, monthLabelShort, subtractMonths } from '../lib/dates'
import { monthsWord, num, rub } from '../lib/format'
import { Card, SectionTitle, Segmented } from '../components/ui'
import { DonutChart, DonutLegend, PlanFactBars, type Slice } from '../components/charts'

type Period = 'month' | 'm3' | 'year' | 'all'
type Mode = 'pie' | 'bar'

const periodOptions: { value: Period; label: string }[] = [
  { value: 'month', label: 'Месяц' },
  { value: 'm3', label: '3 мес' },
  { value: 'year', label: 'Год' },
  { value: 'all', label: 'Всё' }
]

export function Analytics() {
  const s = useStore()
  const [period, setPeriod] = useState<Period>('month')
  const [mode, setMode] = useState<Mode>('pie')

  const current = s.settings.month
  const plan = computePlan(s, current)

  const months = useMemo(() => {
    if (period === 'month') return [current]
    if (period === 'm3') return [subtractMonths(current, 2), subtractMonths(current, 1), current]
    if (period === 'year') {
      return Array.from({ length: 12 }, (_, i) => subtractMonths(current, 11 - i))
    }
    const set = new Set<string>(s.operations.map((o) => o.month))
    set.add(current)
    return [...set].sort()
  }, [period, current, s.operations])

  const periodLabel =
    period === 'month'
      ? 'за месяц'
      : period === 'm3'
        ? 'за 3 месяца'
        : period === 'year'
          ? 'за 12 месяцев'
          : 'за всё время'

  const { expenseSlices, incomeSlices, investSlices } = useMemo(() => {
    const expenseMap = new Map<string, number>()
    const incomeMap = new Map<string, number>()
    const investMap = new Map<string, number>()

    months.forEach((m) => {
      operationsOfKind(s, m, ['expense']).forEach((o) => {
        const key = o.category ?? o.title
        expenseMap.set(key, (expenseMap.get(key) ?? 0) + o.amount)
      })
      operationsOfKind(s, m, ['income']).forEach((o) => {
        incomeMap.set(o.title, (incomeMap.get(o.title) ?? 0) + o.amount)
      })
      operationsOfKind(s, m, ['contribution', 'transfer']).forEach((o) => {
        const goal = s.goals.find((g) => g.id === o.goalId)
        const accountId = goal?.accountId ?? o.toAccountId
        const acc = accountId ? getAccount(s, accountId) : undefined
        const key = acc ? `${acc.bank} · ${acc.kind}` : 'Без счёта'
        investMap.set(key, (investMap.get(key) ?? 0) + o.amount)
      })
    })

    return {
      expenseSlices: [...expenseMap.entries()].map(([name, value]) => ({ name, value })),
      incomeSlices: [...incomeMap.entries()].map(([name, value]) => ({ name, value })),
      investSlices: [...investMap.entries()].map(([name, value]) => ({ name, value }))
    }
  }, [months, s])

  const expenseTotal = expenseSlices.reduce((a, b) => a + b.value, 0)
  const incomeTotal = incomeSlices.reduce((a, b) => a + b.value, 0)
  const investTotal = investSlices.reduce((a, b) => a + b.value, 0)

  const bars = useMemo(() => {
    const rows = s.expenses
      .filter((e) => e.mandatory)
      .map((e) => ({
        name: e.category,
        plan: e.plan * months.length,
        fact: months.reduce(
          (sum, m) =>
            sum +
            operationsOfKind(s, m, ['expense'])
              .filter((o) => o.mandatory && (o.category ?? o.title) === e.category)
              .reduce((a, o) => a + o.amount, 0),
          0
        )
      }))
    const factFree = months.reduce(
      (sum, m) =>
        sum +
        operationsOfKind(s, m, ['expense'])
          .filter((o) => !o.mandatory && !o.unexpected)
          .reduce((a, o) => a + o.amount, 0),
      0
    )
    rows.push({ name: 'Свободные', plan: plan.free * months.length, fact: factFree })
    return rows
  }, [s, months, plan.free])

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Аналитика</h1>
        <p className="mt-0.5 text-xs text-ink-faint">Операции по месяцам, без проекций</p>
      </header>

      <Segmented value={period} options={periodOptions} onChange={setPeriod} />

      <div className="flex flex-wrap gap-1 px-0.5">
        {months.map((m) => (
          <span
            key={m}
            className="rounded-full bg-surface2 px-2 py-0.5 text-[11px] capitalize text-ink-faint"
          >
            {monthLabelShort(m)}
          </span>
        ))}
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Card className="p-3">
          <p className="text-[11px] text-ink-faint">Доходы</p>
          <p className="tnum mt-1 text-[13px] font-semibold text-ink">{num(incomeTotal)} ₽</p>
        </Card>
        <Card className="p-3">
          <p className="text-[11px] text-ink-faint">Расходы</p>
          <p className="tnum mt-1 text-[13px] font-semibold text-ink">{num(expenseTotal)} ₽</p>
        </Card>
        <Card className="p-3">
          <p className="text-[11px] text-ink-faint">Вложения</p>
          <p className="tnum mt-1 text-[13px] font-semibold text-ink">{num(investTotal)} ₽</p>
        </Card>
      </div>

      <div className="flex items-center justify-between gap-3">
        <Segmented
          className="flex-1"
          value={mode}
          options={[
            { value: 'pie', label: 'Круг' },
            { value: 'bar', label: 'Столбцы' }
          ]}
          onChange={setMode}
        />
        <span className="shrink-0 text-[11px] text-ink-faint">{periodLabel}</span>
      </div>

      {mode === 'pie' ? (
        <div className="space-y-3">
          <Card className="p-4">
            <SectionTitle title="Расходы по категориям" subtitle={periodLabel} />
            <DonutChart data={expenseSlices} total={expenseTotal} centerLabel="расходы" />
            <DonutLegend data={expenseSlices} total={expenseTotal} />
            {expenseTotal === 0 && (
              <p className="mt-2 text-[11px] text-ink-faint">За период расходов не было.</p>
            )}
          </Card>

          <Card className="p-4">
            <SectionTitle title="Доходы по источникам" subtitle={periodLabel} />
            <DonutChart data={incomeSlices} total={incomeTotal} centerLabel="доходы" />
            <DonutLegend data={incomeSlices} total={incomeTotal} />
            {incomeTotal === 0 && (
              <p className="mt-2 text-[11px] text-ink-faint">
                Добавьте фактические поступления во «Финансах».
              </p>
            )}
          </Card>

          <Card className="p-4">
            <SectionTitle title="Вложения по инструментам" subtitle={periodLabel} />
            <DonutChart data={investSlices} total={investTotal} centerLabel="вложения" />
            <DonutLegend data={investSlices} total={investTotal} />
            {investTotal === 0 && (
              <p className="mt-2 text-[11px] text-ink-faint">
                Вложений пока нет. Отметьте переводы выполненными или пополните цель.
              </p>
            )}
          </Card>
        </div>
      ) : (
        <Card className="p-4">
          <SectionTitle title="План против факта" subtitle="План умножен на число месяцев" />
          <PlanFactBars data={bars} />
          <p className="mt-3 text-[11px] leading-snug text-ink-faint">
            Факт собран из операций за {months.length} {monthsWord(months.length)}. Свободные
            считаются по фактическим тратам.
          </p>
        </Card>
      )}

      <p className="px-1 text-[11px] text-ink-faint">
        Данные берутся из журнала операций. Сетевых запросов нет.
      </p>
    </div>
  )
}
