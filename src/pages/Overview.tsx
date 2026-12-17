import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { exportJSON, useStore } from '../store/useStore'
import {
  accountBalances,
  accountLabel,
  collectReminders,
  computePlan,
  freeLimitsUsage,
  goalProgressPct,
  goalSaved,
  isTravelGoal,
  operationsOfKind,
  overPlanAmount,
  travelStats
} from '../lib/engine'
import { daysUntil, formatDate, monthReference, todayISO } from '../lib/dates'
import {
  backupAgeLabel,
  getBackupStatus,
  markBackupDone
} from '../lib/backup'
import { downloadFile } from '../lib/download'
import { daysWord, num, pct, plural, rub } from '../lib/format'
import { Badge, Button, Card, Money, ProgressBar, SectionTitle, cx, useToast } from '../components/ui'
import { CopyButton } from '../components/CopyButton'
import { MiniDonut } from '../components/MiniDonut'
import { IconAlert, IconCheck } from '../components/icons'
import { MonthSwitcher } from '../components/MonthSwitcher'

export function Overview() {
  const s = useStore()
  const navigate = useNavigate()
  const toast = useToast()
  const plan = computePlan(s, s.settings.month)
  const month = s.settings.month
  const [backup, setBackup] = useState(() => getBackupStatus())
  const reminders = collectReminders(s).filter(
    (reminder) =>
      reminder.kind === 'contribution' ||
      (reminder.kind === 'goal' && (reminder.days ?? 0) >= 0)
  )
  const hasData =
    s.accounts.length > 0 ||
    s.incomes.length > 0 ||
    s.expenses.length > 0 ||
    s.goals.length > 0 ||
    s.operations.length > 0

  const saveBackup = () => {
    downloadFile(`finansy-backup-${todayISO()}.json`, exportJSON(), 'application/json')
    markBackupDone()
    setBackup(getBackupStatus())
    toast('Резервная копия сохранена')
  }

  const reference = monthReference(month)
  const travel = s.goals.find(
    (g) => g.rule === 'byDeadline' && g.deadline && isTravelGoal(g)
  )
  const travelPlanned = travel
    ? plan.contributions.find((c) => c.goalId === travel.id)?.amount ?? 0
    : 0
  const travelInfo = travel ? travelStats(s, travel, reference, travelPlanned) : null

  const cushion = s.goals.find((g) => g.rule === 'cushion')
  const cushionSaved = cushion ? goalSaved(s, cushion) : 0
  const cushionPct = cushion ? goalProgressPct(cushionSaved, plan.cushionTarget) : 0
  const cushionMonths = cushion && plan.avgExpenses > 0 ? cushionSaved / plan.avgExpenses : 0

  const expenseSlices = useMemo(() => {
    const map = new Map<string, number>()
    operationsOfKind(s, month, ['expense']).forEach((o) => {
      const key = o.category ?? o.title
      if (o.amount > 0) map.set(key, (map.get(key) ?? 0) + o.amount)
    })
    return [...map.entries()].map(([name, value]) => ({ name, value }))
  }, [s.operations, month])
  const expenseTotal = expenseSlices.reduce((a, b) => a + b.value, 0)

  const distributed = plan.mandatoryEffective + plan.savingsTotal + plan.freeAllocated
  const balances = accountBalances(s, month)
  const accountsTotal = balances.reduce((sum, b) => sum + b.balance, 0)
  const limits = freeLimitsUsage(s, month)

  const alerts: { key: string; tone: 'ok' | 'warn' | 'bad'; title: string; detail?: string }[] = []

  if (plan.hardDeficit > 0) {
    alerts.push({
      key: 'hard',
      tone: 'bad',
      title: `Доход меньше обязательных на ${rub(plan.hardDeficit)}`,
      detail: 'План не сохраняется. Уменьшите обязательные или добавьте доход.'
    })
  } else if (plan.deficit > 0) {
    alerts.push({
      key: 'def',
      tone: 'warn',
      title: `Не хватает ${rub(plan.deficit)} на цели`,
      detail: 'Можно снизить взнос, сдвинуть дату или урезать свободные.'
    })
  }

  balances.forEach((b) => {
    if (b.balance < 0) {
      alerts.push({
        key: `neg-${b.account.id}`,
        tone: 'bad',
        title: `Отрицательный баланс: ${b.account.bank}`,
        detail: `${b.account.name}: ${rub(b.balance)}`
      })
    }
  })

  limits.forEach((limit) => {
    if (limit.status === 'over') {
      alerts.push({
        key: `limit-${limit.id}`,
        tone: 'bad',
        title: `Лимит «${limit.category}» превышен на ${rub(limit.spent - limit.limit)}`,
        detail: `Потрачено ${rub(limit.spent)} из ${rub(limit.limit)}.`
      })
    } else if (limit.status === 'warn') {
      alerts.push({
        key: `limit-${limit.id}`,
        tone: 'warn',
        title: `Лимит «${limit.category}» почти исчерпан`,
        detail: `Осталось ${rub(limit.left)} из ${rub(limit.limit)}.`
      })
    }
  })

  const over = overPlanAmount(s, month)
  if (over > 0) {
    alerts.push({
      key: 'over',
      tone: 'warn',
      title: `Обязательные сверх плана на ${rub(over)}`,
      detail: 'Разница уже учтена в свободных деньгах.'
    })
  }

  s.goals.forEach((g) => {
    if (g.deadline && goalSaved(s, g) < g.target && daysUntil(g.deadline) < 0) {
      alerts.push({
        key: `late-${g.id}`,
        tone: 'bad',
        title: `Просрочено: ${g.name}`,
        detail: `Дедлайн ${formatDate(g.deadline)} прошёл. Нужен пересчёт.`
      })
    }
  })

  const reminderWindow = Math.max(1, s.settings.reminderDays)
  s.accounts.forEach((a) => {
    if (a.kind === 'вклад' && a.endDate) {
      const d = daysUntil(a.endDate)
      if (d >= 0 && d <= reminderWindow) {
        alerts.push({
          key: `dep-${a.id}`,
          tone: 'warn',
          title: `Вклад в ${a.bank} заканчивается через ${d} ${daysWord(d)}`,
          detail: `${a.name}${a.rate ? `, ${a.rate}%` : ''}. Решите, куда перевести деньги.`
        })
      }
    }
  })

  const visibleAlerts = alerts.slice(0, 4)

  return (
    <div className="space-y-4">
      <header className="flex items-center justify-between gap-3">
        <div>
          <p className="text-xs font-medium text-ink-faint">Личный план</p>
          <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Обзор</h1>
        </div>
        <MonthSwitcher month={month} onChange={s.setMonth} compact />
      </header>

      {backup.due && hasData && (
        <Card className="flex items-center gap-3 p-3">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-medium text-ink">Пора сохранить резервную копию</p>
            <p className="mt-0.5 text-[11px] leading-snug text-ink-faint">
              {backupAgeLabel(backup)}. Данные хранятся только на этом устройстве.
            </p>
          </div>
          <Button size="sm" variant="primary" onClick={saveBackup}>
            Скачать копию
          </Button>
        </Card>
      )}

      {reminders.length > 0 && (
        <Card className="p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="text-[13px] font-medium text-ink">Напоминания</p>
            <Button size="sm" variant="ghost" onClick={() => navigate('/settings')}>
              Настройки
            </Button>
          </div>
          <div className="mt-1 space-y-2">
            {reminders.slice(0, 3).map((reminder) => (
              <div key={reminder.id}>
                <p className="text-[12.5px] font-medium leading-snug text-ink">
                  {reminder.title}
                </p>
                <p className="text-[11px] leading-snug text-ink-faint">{reminder.detail}</p>
              </div>
            ))}
            {reminders.length > 3 && (
              <p className="text-[11px] text-ink-faint">Ещё {reminders.length - 3} в настройках.</p>
            )}
          </div>
        </Card>
      )}

      <Card className="p-4">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-ink-faint">Доход за месяц</p>
            <p className="tnum mt-1 text-[30px] font-semibold leading-none tracking-[-0.02em] text-ink">
              {rub(plan.income)}
            </p>
            {plan.incomeActual > 0 && plan.incomeActual !== plan.income && (
              <p className="mt-1 text-[11px] text-ink-faint">
                Поступило: <span className="tnum">{rub(plan.incomeActual)}</span>
              </p>
            )}
          </div>
          {plan.hardDeficit > 0 ? (
            <Badge tone="bad">дефицит</Badge>
          ) : plan.deficit > 0 ? (
            <Badge tone="warn">риск</Badge>
          ) : (
            <Badge tone="ok">в плане</Badge>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-surface2 px-3 py-2.5">
            <p className="text-[11px] text-ink-faint">Распределено</p>
            <p className="tnum mt-0.5 text-[15px] font-semibold text-ink">{rub(distributed)}</p>
            {plan.freeAllocated > 0 && (
              <p className="mt-0.5 text-[11px] leading-snug text-ink-faint">
                включая {rub(plan.freeAllocated)} из свободных
              </p>
            )}
          </div>
          <div className="rounded-xl bg-surface2 px-3 py-2.5">
            <p className="text-[11px] text-ink-faint">Свободно</p>
            <p
              className={cx(
                'tnum mt-0.5 text-[15px] font-semibold',
                plan.freeLeft > 0 ? 'text-ok' : 'text-ink'
              )}
            >
              {rub(plan.freeLeft)}
            </p>
            {plan.freeLeft !== plan.free && (
              <p className="mt-0.5 text-[11px] leading-snug text-ink-faint">
                из {rub(plan.free)} по плану
              </p>
            )}
          </div>
        </div>

        {plan.freeSpent > 0 && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-surface2 px-3 py-2.5">
            <p className="text-[11px] text-ink-faint">Потрачено свободных</p>
            <p className="tnum text-[15px] font-semibold text-ink">{rub(plan.freeSpent)}</p>
          </div>
        )}

        {plan.unexpectedTotal > 0 && (
          <div className="mt-2 flex items-center justify-between rounded-xl bg-warn-soft px-3 py-2.5">
            <p className="text-[11px] text-ink-faint">Непредвиденные расходы за месяц</p>
            <p className="tnum text-[15px] font-semibold text-bad">−{rub(plan.unexpectedTotal)}</p>
          </div>
        )}

        <div className="mt-2 flex items-center justify-between rounded-xl bg-surface2 px-3 py-2.5">
          <p className="text-[11px] text-ink-faint">На счетах</p>
          <p className="tnum text-[15px] font-semibold text-ink">{rub(accountsTotal)}</p>
        </div>

        <div className="mt-3 flex items-center gap-1.5 text-[11px] text-ink-faint">
          {Math.abs(plan.sum - plan.income) < 1 ? (
            <>
              <span className="text-ok">
                <IconCheck size={13} />
              </span>
              Сумма строк равна доходу
            </>
          ) : (
            <>
              <span className="text-bad">
                <IconAlert size={13} />
              </span>
              План не сходится с доходом
            </>
          )}
        </div>
      </Card>

      <div>
        <SectionTitle
          title="План распределения"
          action={<CopyButton text={plan.rows.map((r) => `${r.title}: ${r.amount}`).join('\n')} mode="button" label="Копировать" />}
        />
        <Card className="divide-y divide-line">
          {plan.rows.map((row) => (
            <div key={row.key} className="flex items-start gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[14px] font-medium text-ink">{row.title}</p>
                  {row.kind === 'mandatory' && over > 0 && <Badge tone="warn">сверх плана</Badge>}
                  {row.kind === 'deficit' && <Badge tone="bad">минус</Badge>}
                </div>
                <p className="mt-0.5 truncate text-[11.5px] text-ink-faint">
                  {row.key === 'free' && plan.freeLeft !== plan.free
                    ? `осталось ${rub(plan.freeLeft)} из ${rub(plan.free)}`
                    : `${row.accountLabel}${row.goalLabel ? ` · ${row.goalLabel}` : ''}`}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1.5">
                <span
                  className={cx(
                    'tnum text-[15px] font-semibold',
                    row.kind === 'free' ? 'text-ok' : row.kind === 'deficit' ? 'text-bad' : 'text-ink'
                  )}
                >
                  {rub(row.amount)}
                </span>
                {row.kind !== 'deficit' && (
                  <CopyButton
                    text={String(row.amount)}
                    label={`Скопировать сумму: ${row.title}`}
                  />
                )}
              </div>
            </div>
          ))}
          <div className="flex items-center justify-between px-4 py-3">
            <span className="text-[13px] font-medium text-ink-soft">Итого</span>
            <span className="tnum text-[15px] font-semibold text-ink">{rub(plan.income)}</span>
          </div>
        </Card>
      </div>

      {travelInfo && (
        <Card className="overflow-hidden" onClick={() => navigate('/goals')}>
          <div className="flex items-center justify-between px-4 pt-4">
            <div className="flex items-center gap-2">
              <h2 className="text-[15px] font-semibold text-ink">Путешествие</h2>
              <Badge
                tone={
                  travelInfo.status === 'green'
                    ? 'ok'
                    : travelInfo.status === 'yellow'
                      ? 'warn'
                      : 'bad'
                }
              >
                {travelInfo.status === 'green'
                  ? 'успеваете'
                  : travelInfo.status === 'yellow'
                    ? 'риск'
                    : 'не успеваете'}
              </Badge>
            </div>
            <span className="text-[11px] text-ink-faint">{formatDate(travelInfo.goal.deadline)}</span>
          </div>
          <div className="px-4 pb-4 pt-3">
            <div className="flex items-end justify-between">
              <div>
                <p className="text-[11px] text-ink-faint">До поездки</p>
                <p className="tnum text-[24px] font-semibold leading-tight text-ink">
                  {travelInfo.days} <span className="text-sm font-medium text-ink-soft">{daysWord(travelInfo.days)}</span>
                </p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-ink-faint">Накоплено</p>
                <p className="tnum text-[14px] font-semibold text-ink">
                  {num(travelInfo.saved)} / {num(travelInfo.target)} ₽
                </p>
              </div>
            </div>
            <ProgressBar
              className="mt-3"
              value={goalProgressPct(travelInfo.saved, travelInfo.target)}
              tone={travelInfo.status === 'green' ? 'ok' : travelInfo.status === 'yellow' ? 'warn' : 'bad'}
            />
            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <p className="text-[11px] text-ink-faint">Осталось</p>
                <p className="tnum text-[14px] font-semibold text-ink">{rub(travelInfo.remaining)}</p>
              </div>
              <div className="text-right">
                <p className="text-[11px] text-ink-faint">Нужно в день</p>
                <p className="tnum text-[14px] font-semibold text-ink">{rub(travelInfo.perDay)}</p>
              </div>
            </div>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-surface2 px-3 py-2">
              <span className="text-[11px] text-ink-faint">В плане на месяц</span>
              <span className="tnum text-[13px] font-semibold text-ink">{rub(travelInfo.planned)}</span>
            </div>
            {travelInfo.planned < travelInfo.contribution && (
              <p className="mt-1.5 text-[11.5px] leading-snug text-warn">
                Чтобы успеть, нужно {rub(travelInfo.contribution)} в месяц. План выделяет меньше.
              </p>
            )}
            <p className="mt-2 text-[12px] text-ink-soft">{travelInfo.message}</p>
          </div>
        </Card>
      )}

      <div className="grid grid-cols-2 gap-3">
        <Card className="p-3">
          <p className="text-[12px] font-medium text-ink-soft">Расходы</p>
          <MiniDonut data={expenseSlices} total={expenseTotal} centerLabel="расходы" />
          <p className="mt-1 truncate text-[11px] text-ink-faint">
            {expenseSlices.length
              ? `${expenseSlices.length} ${plural(
                  expenseSlices.length,
                  'категория',
                  'категории',
                  'категорий'
                )}`
              : 'пока нет'}
          </p>
        </Card>

        <Card className="p-3">
          <p className="text-[12px] font-medium text-ink-soft">Подушка</p>
          <div className="mt-3">
            <p className="tnum text-[22px] font-semibold leading-none text-ink">
              {cushion ? cushionMonths.toFixed(1) : '—'}{' '}
              <span className="text-xs font-medium text-ink-soft">мес.</span>
            </p>
            <p className="mt-1 text-[11px] text-ink-faint">
              {cushion ? `хватит на ${Math.floor(cushionMonths)} мес.` : 'цель не настроена'}
            </p>
          </div>
          <ProgressBar
            className="mt-3"
            value={cushionPct}
            tone={cushionMonths >= 2 ? 'ok' : cushionMonths >= 1 ? 'warn' : 'bad'}
          />
          <div className="mt-2 flex justify-between text-[11px] text-ink-faint">
            <span>0</span>
            <span>2</span>
            <span>3</span>
          </div>
          <p className="mt-1 text-[11px] text-ink-faint">
            цель {rub(plan.cushionTarget)}
          </p>
        </Card>
      </div>

      <div>
        <SectionTitle title="Требует внимания" />
        <Card className="px-4 py-1">
          {visibleAlerts.length === 0 ? (
            <div className="flex items-center gap-2 py-3 text-[13px] text-ink-soft">
              <span className="text-ok">
                <IconCheck size={17} />
              </span>
              Всё в плане, действий не требуется
            </div>
          ) : (
            <div className="divide-y divide-line">
              {visibleAlerts.map((a) => (
                <div key={a.key} className="flex items-start gap-2.5 py-2.5">
                  <span
                    className={cx(
                      'mt-0.5 shrink-0',
                      a.tone === 'bad' ? 'text-bad' : a.tone === 'warn' ? 'text-warn' : 'text-ok'
                    )}
                  >
                    <IconAlert size={17} />
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium leading-snug text-ink">{a.title}</p>
                    {a.detail && <p className="mt-0.5 text-[11.5px] leading-snug text-ink-faint">{a.detail}</p>}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Card>
      </div>

      <p className="px-1 pb-2 text-center text-[11px] text-ink-faint">
        {s.settings.freeFloorMode === 'percent'
          ? `${pct(s.settings.freeFloorPercent)} от дохода`
          : rub(s.settings.freeFloorAmount)}{' '}
        — неприкосновенный минимум на личные траты
      </p>
    </div>
  )
}
