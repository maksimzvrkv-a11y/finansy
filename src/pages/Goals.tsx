import { useState } from 'react'
import { useStore } from '../store/useStore'
import {
  accountBalance,
  accountInterestMode,
  accountLabel,
  accountShortfall,
  avgExpenses,
  balanceBeforeInterest,
  computePlan,
  desiredContribution,
  getAccount,
  goalForecast,
  goalRuleLabel,
  goalTarget,
  goalProgressPct,
  goalSaved,
  hasInterestOperation,
  interestRatePercent,
  isTravelGoal,
  monthlyInterest,
  projectedInterest,
  travelStats
} from '../lib/engine'
import type { GoalForecast } from '../lib/engine'
import { daysUntil, formatDate, monthReference } from '../lib/dates'
import { daysWord, monthsPhrase, num, rub } from '../lib/format'
import type { Goal } from '../types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  Money,
  ProgressBar,
  Sheet,
  cx
} from '../components/ui'
import { NumericInput } from '../components/NumericInput'
import { IconAlert, IconCheck, IconPlus } from '../components/icons'

function TrafficLight({ status }: { status: 'green' | 'yellow' | 'red' }) {
  const order = ['green', 'yellow', 'red'] as const
  return (
    <span className="inline-flex items-center gap-1" aria-hidden="true">
      {order.map((c) => (
        <span
          key={c}
          className={cx(
            'h-2.5 w-2.5 rounded-full',
            status === c
              ? c === 'green'
                ? 'bg-ok'
                : c === 'yellow'
                  ? 'bg-warn'
                  : 'bg-bad'
              : 'bg-line'
          )}
        />
      ))}
    </span>
  )
}

export function Goals() {
  const s = useStore()
  const ordered = [...s.goals].sort((a, b) => a.priority - b.priority)
  const plan = computePlan(s, s.settings.month)
  const reference = monthReference(s.settings.month)
  const plannedFor = (goalId: string) =>
    plan.contributions.find((c) => c.goalId === goalId)?.amount ?? 0
  const [topUp, setTopUp] = useState<Goal | null>(null)

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Цели</h1>
        <p className="mt-0.5 text-xs text-ink-faint">
          Копилки и сроки · взносы из плана распределения
        </p>
      </header>

      {ordered.length === 0 && <EmptyState text="Копилок пока нет. Добавьте цель в настройках." />}

      {ordered.map((g) => {
        const onTopUp = () => setTopUp(g)
        const isTravel = isTravelGoal(g)
        if (isTravel && g.rule === 'byDeadline' && g.deadline)
          return (
            <TravelCard
              key={g.id}
              goal={g}
              onTopUp={onTopUp}
              planned={plannedFor(g.id)}
              reference={reference}
            />
          )
        if (g.rule === 'cushion') return <CushionCard key={g.id} goal={g} onTopUp={onTopUp} />
        if (g.rule === 'apartment') return <ApartmentCard key={g.id} goal={g} onTopUp={onTopUp} />
        return (
          <GenericCard
            key={g.id}
            goal={g}
            onTopUp={onTopUp}
            planned={plannedFor(g.id)}
            reference={reference}
          />
        )
      })}

      <TopUpSheet goal={topUp} onClose={() => setTopUp(null)} />
    </div>
  )
}

function GoalHeader({
  goal,
  tone,
  label
}: {
  goal: Goal
  tone?: 'ok' | 'warn' | 'bad'
  label?: string
}) {
  const s = useStore()
  const target = goalTarget(s, goal)
  const saved = goalSaved(s, goal, s.settings.month)
  const pct = goalProgressPct(saved, target)
  return (
    <div>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-semibold text-ink">{goal.name}</h2>
            {label && <Badge tone={tone ?? 'neutral'}>{label}</Badge>}
          </div>
          <p className="mt-0.5 text-[11.5px] text-ink-faint">{goalRuleLabel(goal)}</p>
        </div>
      </div>
      <div className="mt-3 flex items-end justify-between">
        <div>
          <p className="text-[11px] text-ink-faint">Накоплено</p>
          <p className="tnum text-[20px] font-semibold leading-tight text-ink">{rub(saved)}</p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-ink-faint">Цель</p>
          <p className="tnum text-[14px] font-semibold text-ink">{num(target)} ₽</p>
        </div>
      </div>
      <ProgressBar
        className="mt-2.5"
        value={pct}
        tone={pct >= 100 ? 'ok' : pct >= 60 ? 'accent' : 'warn'}
      />
      <p className="tnum mt-1 text-right text-[11px] text-ink-faint">{pct.toFixed(0)}%</p>
    </div>
  )
}

function TravelCard({
  goal,
  onTopUp,
  planned,
  reference
}: {
  goal: Goal
  onTopUp: () => void
  planned: number
  reference: Date
}) {
  const s = useStore()
  const ts = travelStats(s, goal, reference, planned)

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between">
        <h2 className="text-[16px] font-semibold text-ink">{goal.name}</h2>
        <TrafficLight status={ts.status} />
      </div>
      <p
        className={cx(
          'mt-1 text-[12.5px] font-medium',
          ts.status === 'green' ? 'text-ok' : ts.status === 'yellow' ? 'text-warn' : 'text-bad'
        )}
      >
        {ts.message}
      </p>

      <div className="mt-3 flex items-end justify-between">
        <div>
          <p className="text-[11px] text-ink-faint">До поездки</p>
          <p className="tnum text-[26px] font-semibold leading-none text-ink">
            {ts.days}{' '}
            <span className="text-sm font-medium text-ink-soft">{daysWord(ts.days)}</span>
          </p>
        </div>
        <div className="text-right">
          <p className="text-[11px] text-ink-faint">{formatDate(goal.deadline)}</p>
          <p className="tnum text-[14px] font-semibold text-ink">
            {rub(ts.saved)} / {num(goal.target)} ₽
          </p>
        </div>
      </div>

      <ProgressBar
        className="mt-2.5"
        value={goalProgressPct(ts.saved, goal.target)}
        tone={ts.status === 'green' ? 'ok' : ts.status === 'yellow' ? 'warn' : 'bad'}
      />

      <div className="mt-3 grid grid-cols-2 gap-2">
        <Stat label="Осталось" value={rub(ts.remaining)} />
        <Stat label="Нужно в день" value={rub(ts.perDay)} />
        <Stat label="В плане" value={rub(ts.planned)} />
        <Stat label="Нужно в месяц" value={rub(ts.contribution)} />
      </div>

      {ts.planned < ts.contribution && (
        <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[11px] leading-snug text-warn">
          План выделяет {rub(ts.planned)} в месяц, а для срока нужно {rub(ts.contribution)}.
        </p>
      )}

      <p className="mt-2 text-[11px] text-ink-faint">
        Счёт: {accountLabel(s, goal.accountId)} · к цели {formatDate(goal.deadline)}
      </p>

      <Button variant="primary" className="mt-3 w-full" onClick={onTopUp}>
        <IconPlus size={16} /> Пополнить
      </Button>
    </Card>
  )
}

function CushionCard({ goal, onTopUp }: { goal: Goal; onTopUp: () => void }) {
  const s = useStore()
  const target = goalTarget(s, goal)
  const saved = goalSaved(s, goal, s.settings.month)
  const avg = avgExpenses(s)
  const mult = Math.max(s.settings.cushionMinMonths, s.settings.cushionMultiplier)
  const coveredMonths = avg > 0 ? saved / avg : 0
  const pct = goalProgressPct(saved, target)
  const monthly = desiredContribution(s, goal)
  const atMin = coveredMonths >= s.settings.cushionMinMonths
  const forecast = goalForecast(s, goal, s.settings.month)

  return (
    <Card className="p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-[15px] font-semibold text-ink">{goal.name}</h2>
        {atMin ? (
          <Badge tone="ok">минимум набран</Badge>
        ) : (
          <Badge tone="warn">идёт</Badge>
        )}
      </div>
      <p className="mt-0.5 text-[11.5px] text-ink-faint">
        {goalRuleLabel(goal)} · цель {rub(target)}
      </p>

      <p className="mt-3 text-[13px] text-ink-soft">
        хватит на{' '}
        <span className="tnum text-[17px] font-semibold text-ink">
          {coveredMonths.toFixed(1)} мес.
        </span>
      </p>

      <div className="relative mt-2 h-2.5 overflow-hidden rounded-full bg-surface2">
        <div
          className={cx('absolute inset-y-0 left-0 rounded-full', atMin ? 'bg-ok' : 'bg-accent')}
          style={{ width: `${Math.min(100, (coveredMonths / mult) * 100)}%` }}
        />
        <div className="absolute inset-y-0 w-px bg-surface" style={{ left: `${(2 / mult) * 100}%` }} />
      </div>
      <div className="mt-1 flex justify-between text-[11px] text-ink-faint">
        <span>0</span>
        <span>2 мес</span>
        <span>{mult} мес</span>
      </div>

      <div className="mt-2 flex items-center justify-between">
        <span className="text-[11px] text-ink-faint">Накоплено</span>
        <Money value={saved} className="text-[14px] font-semibold text-ink" />
      </div>
      <div className="mt-2 flex items-center justify-between rounded-xl bg-surface2 px-3 py-2">
        <span className="text-[12px] text-ink-soft">Взнос в месяц</span>
        <span className="tnum text-[14px] font-semibold text-ink">{rub(monthly)}</span>
      </div>
      {forecast && !forecast.achieved && <ForecastRow forecast={forecast} />}
      {pct >= 100 && (
        <p className="mt-2 rounded-xl bg-ok-soft px-3 py-2 text-[11px] leading-snug text-ok">
          Цель достигнута. Перенаправьте взнос на другую цель или в свободные деньги.
        </p>
      )}
      <Button variant="primary" className="mt-3 w-full" onClick={onTopUp}>
        <IconPlus size={16} /> Пополнить
      </Button>
    </Card>
  )
}

function ApartmentCard({ goal, onTopUp }: { goal: Goal; onTopUp: () => void }) {
  const s = useStore()
  const account = getAccount(s, goal.accountId)
  const monthly = desiredContribution(s, goal)
  const pct = goalProgressPct(goalSaved(s, goal, s.settings.month), goal.target)
  const depositEnd = account?.kind === 'вклад' && account.endDate ? account.endDate : null
  const daysLeft = depositEnd ? daysUntil(depositEnd) : 0
  const ended = depositEnd ? daysLeft < 0 : false
  const endingSoon = depositEnd ? daysLeft >= 0 && daysLeft <= 14 : false

  const isDeposit = account?.kind === 'вклад'
  const rate = account ? interestRatePercent(account) : 0
  const monthBalance = account ? accountBalance(s, account.id, s.settings.month) : 0
  const monthIncome = account ? monthlyInterest(account, monthBalance) : 0
  const projection = account ? projectedInterest(s, account, s.settings.month) : 0
  const autoMode = account ? accountInterestMode(s, account) === 'auto' : false
  const accruedNow = account
    ? hasInterestOperation(s, account.id, s.settings.month)
    : false
  const apartmentForecast = goalForecast(s, goal, s.settings.month)

  return (
    <Card className="p-4">
      <GoalHeader
        goal={goal}
        tone={ended ? 'bad' : endingSoon ? 'warn' : undefined}
        label={ended ? 'вклад закончился' : endingSoon ? 'внимание' : undefined}
      />
      <div className="mt-3 space-y-2">
        <InfoRow label="Счёт" value={`${account?.bank ?? '—'} · ${account?.name ?? '—'}`} />
        {isDeposit && rate > 0 ? (
          <InfoRow label="Ставка" value={`${rate}% годовых`} />
        ) : account?.rate ? (
          <InfoRow label="Ставка" value={`${account.rate}%`} />
        ) : null}
        {depositEnd ? (
          ended ? (
            <InfoRow
              label="Вклад закончился"
              value={`${formatDate(depositEnd)} · ${Math.abs(daysLeft)} ${daysWord(Math.abs(daysLeft))} назад`}
            />
          ) : (
            <InfoRow
              label="Вклад заканчивается"
              value={`${formatDate(depositEnd)} · через ${daysLeft} ${daysWord(daysLeft)}`}
            />
          )
        ) : null}
        {isDeposit && rate > 0 && monthIncome > 0 && (
          <InfoRow label="Доход в месяц" value={`≈ ${rub(monthIncome)} (${rate}% годовых)`} />
        )}
        {isDeposit && projection > 0 && (
          <InfoRow label="Доход к концу срока" value={`≈ ${rub(projection)}`} />
        )}
        <InfoRow label="Взнос в месяц" value={rub(monthly)} bold />
        {apartmentForecast && (
          <ForecastRow forecast={apartmentForecast} />
        )}
      </div>
      {isDeposit && rate > 0 && (
        <div className="mt-3">
          {autoMode ? (
            <p className="rounded-xl bg-ok-soft px-3 py-2 text-[11px] leading-snug text-ok">
              Проценты начисляются автоматически: {rate}% годовых, операция добавляется в журнал.
            </p>
          ) : accruedNow ? (
            <p className="rounded-xl bg-ok-soft px-3 py-2 text-[11px] leading-snug text-ok">
              Проценты за {s.settings.month} уже начислены.
            </p>
          ) : (
            <Button
              variant="secondary"
              size="sm"
              className="w-full"
              onClick={() => {
                s.accrueInterest(account.id, s.settings.month)
              }}
            >
              Начислить проценты за {s.settings.month}
            </Button>
          )}
        </div>
      )}
      {ended && (
        <p className="mt-2 rounded-xl bg-bad-soft px-3 py-2 text-[11px] leading-snug text-bad">
          Вклад закончился. Проверьте, куда перевести деньги.
        </p>
      )}
      {endingSoon && (
        <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[11px] leading-snug text-warn">
          Вклад заканчивается. Решите, куда перевести деньги, чтобы не потерять ставку.
        </p>
      )}
      <Button variant="primary" className="mt-3 w-full" onClick={onTopUp}>
        <IconPlus size={16} /> Пополнить
      </Button>
    </Card>
  )
}

function GenericCard({
  goal,
  onTopUp,
  planned,
  reference
}: {
  goal: Goal
  onTopUp: () => void
  planned: number
  reference: Date
}) {
  const s = useStore()
  const monthly = desiredContribution(s, goal)
  const saved = goalSaved(s, goal, s.settings.month)
  const ts = goal.deadline ? travelStats(s, goal, reference, planned) : null
  const overdue = ts?.overdue ?? false
  const achieved = saved >= goalTarget(s, goal)
  const forecast = goalForecast(s, goal, s.settings.month)
  const tone = achieved ? 'ok' : overdue || ts?.status === 'red' ? 'bad' : ts?.status === 'yellow' ? 'warn' : ts?.status === 'green' ? 'ok' : undefined
  const label = achieved
    ? 'цель достигнута'
    : overdue
      ? 'просрочено'
      : ts
        ? ts.status === 'green'
          ? 'успеваете'
          : ts.status === 'yellow'
            ? 'риск'
            : 'не успеваете'
        : undefined

  return (
    <Card className="p-4">
      <GoalHeader goal={goal} tone={tone} label={label} />
<div className="mt-3 space-y-2">
        {goal.deadline && <InfoRow label="Срок" value={formatDate(goal.deadline)} />}
        <InfoRow label="Счёт" value={accountLabel(s, goal.accountId)} />
        <InfoRow label="В плане" value={rub(ts?.planned ?? monthly)} bold />
        {forecast && !achieved && <ForecastRow forecast={forecast} />}
        {ts && !achieved && (
          <>
            <InfoRow label="Нужно в день" value={rub(ts.perDay)} />
            <InfoRow label="Нужно в месяц" value={rub(ts.contribution)} />
          </>
        )}
      </div>
      {ts && ts.planned < ts.contribution && (
        <p className="mt-2 rounded-xl bg-warn-soft px-3 py-2 text-[11px] leading-snug text-warn">
          План выделяет {rub(ts.planned)} в месяц, а для срока нужно {rub(ts.contribution)}.
        </p>
      )}
      {achieved && (
        <p className="mt-2 rounded-xl bg-ok-soft px-3 py-2 text-[11px] leading-snug text-ok">
          Цель достигнута. Взнос обнулён — можно направить деньги на другую цель.
        </p>
      )}
      {overdue && (
        <p className="mt-2 rounded-xl bg-bad-soft px-3 py-2 text-[11px] leading-snug text-bad">
          Просрочено. Сумма и срок пересчитаны. Проверьте взнос.
        </p>
      )}
      <Button variant="primary" className="mt-3 w-full" onClick={onTopUp}>
        <IconPlus size={16} /> Пополнить
      </Button>
    </Card>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-surface2 px-2.5 py-2">
      <p className="text-[11px] text-ink-faint">{label}</p>
      <p className="tnum mt-0.5 truncate text-[12.5px] font-semibold text-ink">{value}</p>
    </div>
  )
}

function InfoRow({ label, value, bold }: { label: string; value: string; bold?: boolean }) {
  return (
    <div className="flex items-center justify-between gap-3 text-[12px]">
      <span className="shrink-0 text-ink-faint">{label}</span>
      <span
        className={cx('truncate text-right', bold ? 'tnum font-semibold text-ink' : 'text-ink-soft')}
      >
        {value}
      </span>
    </div>
  )
}

function ForecastRow({ forecast }: { forecast: GoalForecast }) {
  if (forecast.achieved) {
    return (
      <div className="flex items-start gap-2 rounded-xl bg-ok-soft px-3 py-2 text-[11.5px] leading-snug text-ok">
        <span className="mt-0.5 shrink-0">
          <IconCheck size={14} />
        </span>
        <span>Цель достигнута.</span>
      </div>
    )
  }
  if (forecast.finished) {
    return (
      <div className="flex items-start gap-2 rounded-xl bg-warn-soft px-3 py-2 text-[11.5px] leading-snug text-warn">
        <span className="mt-0.5 shrink-0">
          <IconAlert size={14} />
        </span>
        <span>
          При текущем взносе цель не будет достигнута стабильно — требуется{' '}
          <span className="tnum font-semibold">{rub(forecast.contribution)}</span> в месяц.
        </span>
      </div>
    )
  }
  if (forecast.months != null && forecast.months > 0) {
    return (
      <InfoRow
        label="Прогноз"
        value={
          forecast.reachedAt
            ? `через ${monthsPhrase(forecast.months)} (${formatDate(forecast.reachedAt)})`
            : `через ${monthsPhrase(forecast.months)}`
        }
      />
    )
  }
  return (
    <InfoRow
      label="Нужно в месяц"
      value={`${rub(forecast.contribution)} — цель ещё не достигнута`}
    />
  )
}

function TopUpSheet({ goal, onClose }: { goal: Goal | null; onClose: () => void }) {
  const data = useStore()
  const deposit = data.contribute
  const targetAccount = goal
    ? data.accounts.find((a) => a.id === goal.accountId)
    : undefined
  const [amount, setAmount] = useState(0)
  const [fromAccountId, setFromAccountId] = useState(
    () =>
      data.accounts.find((a) => a.kind === 'текущий' || a.kind === 'карта')?.id ??
      data.accounts[0]?.id ??
      ''
  )

  const save = () => {
    if (!goal || amount <= 0) return
    const shortfall = accountShortfall(data, fromAccountId, amount, data.settings.month)
    if (
      shortfall > 0 &&
      !window.confirm(`На счёте не хватает ${rub(shortfall)}. Всё равно пополнить?`)
    ) {
      return
    }
    deposit(goal.id, amount, {
      title: 'Пополнение цели',
      comment: 'Ручное пополнение',
      fromAccountId: fromAccountId || undefined
    })
    setAmount(0)
    onClose()
  }

  return (
    <Sheet
      open={!!goal}
      onClose={onClose}
      title={goal ? `Пополнить: ${goal.name}` : 'Пополнить'}
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!goal || amount <= 0 || !targetAccount}
        >
          Пополнить на {rub(amount)}
        </Button>
      }
    >
      <div className="space-y-3">
        {goal && (
          <div className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-2.5">
            <span className="text-[13px] text-ink-soft">Накоплено сейчас</span>
            <span className="tnum text-[15px] font-semibold text-ink">
              {rub(goalSaved(data, goal, data.settings.month))}
            </span>
          </div>
        )}
        <NumericInput
          value={amount}
          onChange={setAmount}
          ariaLabel="Сумма пополнения"
          quick
          placeholder="Сумма"
          autoFocus
        />
        {goal && !targetAccount && (
          <p className="rounded-xl bg-bad-soft px-3 py-2 text-[11px] leading-snug text-bad">
            У цели не выбран существующий счёт. Исправьте цель в настройках.
          </p>
        )}
        {goal && data.accounts.length > 0 && (
          <label className="block">
            <span className="mb-1 block text-[12px] font-medium text-ink-soft">Со счёта</span>
            <select
              className="h-11 w-full rounded-xl border border-line bg-surface2 px-3 text-[16px] text-ink outline-none focus:border-accent"
              value={fromAccountId}
              onChange={(e) => setFromAccountId(e.target.value)}
              aria-label="Счёт списания"
            >
              {data.accounts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.bank} · {a.name}
                </option>
              ))}
            </select>
            <span className="mt-1 block text-[11px] text-ink-faint">
              На счёт: {accountLabel(data, goal.accountId)}
            </span>
          </label>
        )}
        <p className="text-[11px] leading-snug text-ink-faint">
          Пополнение создаёт перевод между счетами с записью в истории. Приложение само деньги не
          переводит.
        </p>
      </div>
    </Sheet>
  )
}
