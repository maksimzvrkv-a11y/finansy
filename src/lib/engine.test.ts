import { describe, expect, it, vi } from 'vitest'
import { addDays, format } from 'date-fns'
import type { AppData, Expense, Goal, Income, Operation, Settings } from '../types'
import { createSeed } from '../data/seed'
import { monthKey } from './dates'
import {
  accountBalances,
  accountShortfall,
  accountsTotal,
  balanceBeforeInterest,
  ceil500,
  collectReminders,
  computePlan,
  cushionTarget,
  desiredContributionAtStart,
  estimatedInterest,
  freeExpenses,
  freeLimitsUsage,
  goalSaved,
  goalTarget,
  goalForecast,
  hasInterestOperation,
  incomeReconciliation,
  interestAccrualMonths,
  isTravelGoal,
  monthlyInterest,
  overPlanAmount,
  plannedExpenseSuggestions,
  projectedInterest,
  reconcileAccounts,
  transfers,
  travelStats,
  unexpectedExpenses,
  unexpectedTotalForMonth
} from './engine'

const MONTH = '2026-12'

function iso(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

const settings: Settings = {
  month: MONTH,
  theme: 'light',
  accent: 'blue',
  freeFloorMode: 'percent',
  freeFloorPercent: 30,
  freeFloorAmount: 45000,
  avgMonths: 3,
  cushionMultiplier: 3,
  cushionMinMonths: 2,
  remindersEnabled: true,
  reminderDays: 7
}

function make(parts: Partial<AppData> = {}): AppData {
  return {
    version: 5,
    settings,
    accounts: [],
    incomes: [],
    expenses: [],
    goals: [],
    operations: [],
    freeLimits: [],
    ...parts
  }
}

const salary: Income = {
  id: 'i1',
  title: 'Зарплата',
  amount: 150000,
  day: 10,
  recurring: true
}

const mandatory: Expense[] = [
  { id: 'e1', category: 'Связь', plan: 1200, mandatory: true },
  { id: 'e2', category: 'Проезд', plan: 3000, mandatory: true },
  { id: 'e3', category: 'Спорт', plan: 4500, mandatory: true },
  { id: 'e4', category: 'Хобби', plan: 6000, mandatory: true }
]

function goal(
  id: string,
  rule: Goal['rule'],
  priority: number,
  fixedAmount?: number,
  extra: Partial<Goal> = {}
): Goal {
  return {
    id,
    name: id,
    target: 1000000,
    openingSaved: 0,
    accountId: 'a',
    priority,
    rule,
    fixedAmount,
    ...extra
  }
}

function expense(
  id: string,
  category: string,
  amount: number,
  mandatoryFlag = true
): Operation {
  return {
    id,
    kind: 'expense',
    date: `${MONTH}-05`,
    month: MONTH,
    amount,
    title: category,
    category,
    mandatory: mandatoryFlag
  }
}

describe('план распределения', () => {
  it('делит доход 150 000 по критерию приёмки', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      goals: [
        goal('g1', 'cushion', 0, 10000, { target: 44100 }),
        goal('g2', 'apartment', 1, 40000),
        goal('g3', 'fixed', 2, 21000),
        goal('g4', 'fixed', 3, 5000)
      ]
    })

    const plan = computePlan(data, MONTH)

    expect(plan.income).toBe(150000)
    expect(plan.mandatoryEffective).toBe(14700)
    expect(plan.freeFloor).toBe(45000)
    expect(plan.contributions.map((c) => c.amount)).toEqual([10000, 40000, 21000, 5000])
    expect(plan.savingsTotal).toBe(76000)
    expect(plan.free).toBe(59300)
    expect(plan.sum).toBe(150000)
  })

  it('держит сумму строк равной доходу на демо-наборе', () => {
    const seed = createSeed()
    const plan = computePlan(seed, seed.settings.month)
    expect(plan.sum).toBe(plan.income)
  })

  it('показывает дефицит без отрицательных свободных', () => {
    const data = make({
      incomes: [{ ...salary, amount: 10000 }],
      expenses: mandatory
    })

    const plan = computePlan(data, MONTH)
    const deficitRow = plan.rows.find((r) => r.kind === 'deficit')

    expect(plan.hardDeficit).toBe(4700)
    expect(plan.free).toBe(0)
    expect(plan.freeLeft).toBe(0)
    expect(deficitRow?.amount).toBe(-4700)
    expect(plan.sum).toBe(10000)
  })

  it('уменьшает свободные на трату сверх плана', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      goals: [
        goal('g1', 'cushion', 0, 10000, { target: 44100 }),
        goal('g2', 'apartment', 1, 40000),
        goal('g3', 'fixed', 2, 21000),
        goal('g4', 'fixed', 3, 5000)
      ],
      operations: [expense('op-med', 'Лекарства', 3000)]
    })

    const plan = computePlan(data, MONTH)

    expect(overPlanAmount(data, MONTH)).toBe(3000)
    expect(plan.mandatoryEffective).toBe(17700)
    expect(plan.free).toBe(56300)
  })

  it('считает план месяца от накоплений на начало месяца', () => {
    const data = make({
      incomes: [{ ...salary, amount: 100000 }],
      goals: [goal('g', 'fixed', 0, 4000, { target: 10000 })],
      operations: [
        {
          id: 'c-nov',
          kind: 'contribution',
          date: '2026-11-05',
          month: '2026-11',
          amount: 8000,
          title: 'Взнос',
          goalId: 'g'
        },
        {
          id: 'c-dec',
          kind: 'contribution',
          date: '2026-12-05',
          month: '2026-12',
          amount: 5000,
          title: 'Взнос',
          goalId: 'g'
        },
        {
          id: 'c-jan',
          kind: 'contribution',
          date: '2027-01-05',
          month: '2027-01',
          amount: 10000,
          title: 'Взнос',
          goalId: 'g'
        }
      ]
    })

    expect(computePlan(data, '2026-12').contributions[0].desired).toBe(2000)
    expect(computePlan(data, '2027-01').contributions[0].desired).toBe(0)
  })

  it('при доходе 100 000 показывает дефицит целей и свободные 30 000', () => {
    const data = make({
      incomes: [{ ...salary, amount: 100000 }],
      expenses: mandatory,
      goals: [
        goal('g1', 'cushion', 0, 10000, { target: 44100 }),
        goal('g2', 'apartment', 1, 40000),
        goal('g3', 'fixed', 2, 21000),
        goal('g4', 'fixed', 3, 5000)
      ]
    })

    const plan = computePlan(data, MONTH)

    expect(plan.hardDeficit).toBe(0)
    expect(plan.savingsTotal).toBe(55300)
    expect(plan.deficit).toBe(20700)
    expect(plan.free).toBe(30000)
    expect(plan.sum).toBe(100000)
  })

  it('не даёт свободным уйти в минус при распределении остатка', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      operations: [
        expense('op-free', 'Кафе', 1000, false),
        {
          id: 'op-alloc',
          kind: 'contribution',
          date: `${MONTH}-20`,
          month: MONTH,
          amount: 500,
          title: 'Остаток',
          goalId: 'g1',
          allocation: true
        }
      ]
    })

    const plan = computePlan(data, MONTH)
    expect(plan.free).toBe(135300)
    expect(plan.freeSpent).toBe(1000)
    expect(plan.freeUsed).toBe(1500)
    expect(plan.freeAllocated).toBe(500)
    expect(plan.freeLeft).toBe(133800)
    expect(plan.freeLeft).toBeGreaterThanOrEqual(0)
    expect(plan.free - plan.freeUsed).toBe(plan.freeLeft)
  })
})

describe('счета и переводы', () => {
  const baseAccounts: AppData['accounts'] = [
    { id: 'a', bank: 'Банк А', kind: 'текущий', name: 'Текущий', openingBalance: 100000 },
    { id: 'b', bank: 'Банк Б', kind: 'накопительный', name: 'Копилка', openingBalance: 0 }
  ]

  const operations: Operation[] = [
    {
      id: 'o1',
      kind: 'income',
      date: `${MONTH}-10`,
      month: MONTH,
      amount: 50000,
      title: 'Доход',
      toAccountId: 'a'
    },
    {
      id: 'o2',
      kind: 'expense',
      date: `${MONTH}-11`,
      month: MONTH,
      amount: 20000,
      title: 'Расход',
      category: 'Расход',
      mandatory: true,
      fromAccountId: 'a'
    },
    {
      id: 'o3',
      kind: 'transfer',
      date: `${MONTH}-12`,
      month: MONTH,
      amount: 25000,
      title: 'Перевод',
      goalId: 'g',
      fromAccountId: 'a',
      toAccountId: 'b'
    }
  ]

  it('считает баланс каждого счёта', () => {
    const data = make({
      accounts: baseAccounts,
      goals: [goal('g', 'fixed', 0, 0)],
      operations
    })

    const balances = accountBalances(data, MONTH)
    expect(balances.find((b) => b.account.id === 'a')?.balance).toBe(105000)
    expect(balances.find((b) => b.account.id === 'b')?.balance).toBe(25000)
    expect(accountsTotal(data, MONTH)).toBe(130000)
  })

  it('сверяет сумму счетов с доходами, расходами и переводами', () => {
    const data = make({
      accounts: baseAccounts,
      goals: [goal('g', 'fixed', 0, 0)],
      operations
    })

    const recon = reconcileAccounts(data, MONTH)

    expect(recon.opening).toBe(100000)
    expect(recon.income).toBe(50000)
    expect(recon.expense).toBe(20000)
    expect(recon.transfersIn).toBe(25000)
    expect(recon.transfersOut).toBe(25000)
    expect(recon.transfersNet).toBe(0)
    expect(recon.computed).toBe(130000)
    expect(recon.accountsTotal).toBe(130000)
    expect(recon.diff).toBe(0)
    expect(recon.ok).toBe(true)
  })

  it('не учитывает операции будущих месяцев', () => {
    const data = make({
      accounts: baseAccounts,
      operations: [
        ...operations,
        {
          id: 'o4',
          kind: 'income',
          date: '2027-01-05',
          month: '2027-01',
          amount: 999999,
          title: 'Будущий доход',
          toAccountId: 'a'
        }
      ]
    })

    expect(accountsTotal(data, MONTH)).toBe(130000)
    expect(accountsTotal(data, '2027-01')).toBe(1129999)
  })

  it('помечает переводы без счёта', () => {
    const data = make({
      accounts: baseAccounts,
      operations: [
        {
          id: 'o5',
          kind: 'income',
          date: `${MONTH}-03`,
          month: MONTH,
          amount: 1000,
          title: 'Старый доход'
        }
      ]
    })

    const recon = reconcileAccounts(data, MONTH)
    expect(recon.unassignedIncome).toBe(1000)
    expect(recon.unassignedCount).toBe(1)
    expect(recon.ok).toBe(false)
  })

  it('считает нехватку на счёте', () => {
    const data = make({
      accounts: [
        { id: 'a', bank: 'Банк', kind: 'текущий', name: 'Счёт', openingBalance: 1000 }
      ]
    })

    expect(accountShortfall(data, 'a', 1500)).toBe(500)
    expect(accountShortfall(data, 'a', 500)).toBe(0)
    expect(accountShortfall(data, '', 500)).toBe(0)
  })

  it('помечает перевод с одним неизвестным счётом', () => {
    const data = make({
      accounts: baseAccounts,
      operations: [
        {
          id: 'o6',
          kind: 'transfer',
          date: `${MONTH}-05`,
          month: MONTH,
          amount: 25000,
          title: 'Перевод на удалённый счёт',
          fromAccountId: 'a',
          toAccountId: 'missing'
        }
      ]
    })

    const recon = reconcileAccounts(data, MONTH)

    expect(recon.unassignedTransfer).toBe(25000)
    expect(recon.unassignedCount).toBe(1)
    expect(recon.ok).toBe(false)
  })
})

describe('накопления по целям', () => {
  it('цель подушки считается от расходов, а не из сохранённого target', () => {
    const data = make({
      goals: [goal('c', 'cushion', 0, 10000, { target: 999 })],
      operations: [
        {
          id: 'food',
          kind: 'expense',
          date: '2026-11-05',
          month: '2026-11',
          amount: 10000,
          title: 'Еда',
          category: 'Еда',
          mandatory: false
        }
      ]
    })

    expect(cushionTarget(data)).toBe(30000)
    expect(goalTarget(data, data.goals[0])).toBe(30000)
  })

  it('считает накопленное на конец месяца', () => {
    const data = make({
      goals: [goal('g', 'fixed', 0, 100)],
      operations: [
        {
          id: 'c1',
          kind: 'contribution',
          date: '2026-12-05',
          month: '2026-12',
          amount: 100,
          title: 'Взнос',
          goalId: 'g'
        },
        {
          id: 'c2',
          kind: 'contribution',
          date: '2027-01-05',
          month: '2027-01',
          amount: 200,
          title: 'Взнос',
          goalId: 'g'
        }
      ]
    })

    expect(goalSaved(data, data.goals[0], '2026-12')).toBe(100)
    expect(goalSaved(data, data.goals[0], '2027-01')).toBe(300)
  })
})

describe('виджет путешествия', () => {
  it('узнаёт цель путешествия по названию', () => {
    expect(isTravelGoal(goal('goal-travel', 'fixed', 0))).toBe(true)
    expect(isTravelGoal(goal('t2', 'fixed', 0, undefined, { name: 'Поездка в Сочи' }))).toBe(true)
    expect(isTravelGoal(goal('t3', 'fixed', 0, undefined, { name: 'Отпуск' }))).toBe(true)
    expect(isTravelGoal(goal('t4', 'fixed', 0, undefined, { name: 'Машина' }))).toBe(false)
  })

  it('считает дни, остаток и сумму в день', () => {
    const deadline = iso(addDays(new Date(), 100))
    const data = make()
    const travel = goal('travel', 'byDeadline', 0, undefined, {
      target: 180000,
      openingSaved: 34000,
      deadline
    })

    const stats = travelStats(data, travel)

    expect(stats.remaining).toBe(146000)
    expect(stats.days).toBeGreaterThanOrEqual(99)
    expect(stats.days).toBeLessThanOrEqual(101)
    expect(stats.perDay).toBeGreaterThan(0)
    expect(['green', 'yellow', 'red']).toContain(stats.status)
  })

  it('считает статус по фактическому плану, а не по желаемому взносу', () => {
    const deadline = iso(addDays(new Date(), 100))
    const data = make()
    const travel = goal('travel', 'byDeadline', 0, undefined, {
      target: 180000,
      openingSaved: 34000,
      deadline
    })

    const need = travelStats(data, travel).contribution
    const full = travelStats(data, travel, new Date(), need)
    const cut = travelStats(data, travel, new Date(), 5000)

    expect(full.gap).toBe(0)
    expect(full.status).toBe('green')
    expect(cut.planned).toBe(5000)
    expect(cut.gap).toBeGreaterThan(0)
    expect(cut.status).toBe('red')
    expect(cut.message).toBe('При текущем темпе не успеваете')
  })

  it('не считает уже сделанный взнос дважды', () => {
    const deadline = iso(addDays(new Date(), 100))
    const data = make()
    const travel = goal('travel', 'byDeadline', 0, undefined, {
      target: 180000,
      openingSaved: 34000,
      deadline
    })
    const need = travelStats(data, travel).contribution

    data.operations.push({
      id: 'travel-now',
      kind: 'contribution',
      date: `${monthKey()}-05`,
      month: monthKey(),
      amount: need,
      title: 'Взнос',
      goalId: 'travel'
    })

    const stats = travelStats(data, travel, new Date(), need)
    expect(stats.saved).toBe(34000 + need)
    expect(stats.forecast).toBe(180000)
    expect(stats.gap).toBe(0)
  })
})

describe('план по месяцам', () => {
  it('считает взнос под дату от начала выбранного месяца', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-13T12:00:00+03:00'))
    try {
      const data = make({
        incomes: [salary],
        goals: [
          goal('travel', 'byDeadline', 0, undefined, {
            target: 180000,
            openingSaved: 34000,
            deadline: '2027-07-01'
          })
        ]
      })

      const december = computePlan(data, '2026-12').contributions[0].desired
      const june = computePlan(data, '2027-06').contributions[0].desired

      expect(december).toBe(21000)
      expect(june).toBe(73000)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('лимиты и повторяющиеся расходы', () => {
  it('считает использование лимита и предупреждает', () => {
    const data = make({ freeLimits: [{ id: 'l1', category: 'Кафе', limit: 10000 }] })
    data.operations.push(expense('op1', 'Кафе', 8000, false))

    const usage = freeLimitsUsage(data, MONTH)[0]
    expect(usage.spent).toBe(8000)
    expect(usage.left).toBe(2000)
    expect(usage.pct).toBe(80)
    expect(usage.status).toBe('warn')

    data.operations.push(expense('op2', 'Кафе', 3000, false))
    const over = freeLimitsUsage(data, MONTH)[0]
    expect(over.status).toBe('over')
    expect(over.left).toBe(0)
  })

  it('предлагает внести статьи плана без факта', () => {
    const data = make({
      expenses: mandatory,
      operations: [expense('op-phone', 'Связь', 1200)]
    })

    const suggestions = plannedExpenseSuggestions(data, MONTH)
    expect(suggestions.map((s) => s.category)).toEqual(['Проезд', 'Спорт', 'Хобби'])
    expect(suggestions.every((s) => s.remaining === s.plan)).toBe(true)
  })
})

describe('сверка дохода', () => {
  it('показывает разницу плана и поступлений', () => {
    const data = make({
      incomes: [salary],
      operations: [
        {
          id: 'inc-op',
          kind: 'income',
          date: `${MONTH}-10`,
          month: MONTH,
          amount: 140000,
          title: 'Зарплата',
          sourceId: 'i1'
        }
      ]
    })

    const recon = incomeReconciliation(data, MONTH)
    expect(recon.plan).toBe(150000)
    expect(recon.actual).toBe(140000)
    expect(recon.diff).toBe(-10000)
    expect(recon.needsAdjustment).toBe(true)
    expect(recon.rows[0].actual).toBe(140000)
  })

  it('не учитывает одно поступление дважды при одинаковых названиях', () => {
    const data = make({
      incomes: [
        { ...salary, id: 'i1' },
        { ...salary, id: 'i2' }
      ],
      operations: [
        {
          id: 'inc-op',
          kind: 'income',
          date: `${MONTH}-10`,
          month: MONTH,
          amount: 100000,
          title: 'Зарплата'
        }
      ]
    })

    const recon = incomeReconciliation(data, MONTH)
    const rowsTotal = recon.rows.reduce((s, r) => s + r.actual, 0)
    expect(rowsTotal).toBe(recon.actual)
    expect(rowsTotal).toBe(100000)
  })
})

describe('напоминания', () => {
  it('находит близкий дедлайн цели', () => {
    const deadline = iso(addDays(new Date(), 3))
    const data = make({
      goals: [goal('g', 'byDeadline', 0, undefined, { target: 100000, deadline })]
    })

    const list = collectReminders(data)
    expect(list.some((r) => r.kind === 'goal' && r.id === 'goal-soon-g')).toBe(true)
  })

  it('находит заканчивающийся вклад', () => {
    const endDate = iso(addDays(new Date(), 2))
    const data = make({
      accounts: [
        { id: 'dep', bank: 'Банк', kind: 'вклад', name: 'Вклад', endDate }
      ]
    })

    const list = collectReminders(data)
    expect(list.some((r) => r.kind === 'deposit' && r.id === 'deposit-dep')).toBe(true)
  })
})

describe('округления', () => {
  it('округляет взносы вверх до 500', () => {
    expect(ceil500(0)).toBe(0)
    expect(ceil500(4777)).toBe(5000)
    expect(ceil500(20857)).toBe(21000)
  })
})

describe('дефицит, переводы и исторический план', () => {
  function goals() {
    return [
      goal('g1', 'cushion', 0, 10000, { target: 44100 }),
      goal('g2', 'apartment', 1, 40000),
      goal('g3', 'fixed', 2, 21000),
      goal('g4', 'fixed', 3, 5000)
    ]
  }

  it('доход 100 000 даёт дефицит 20 700 и свободные 30 000', () => {
    const data = make({
      incomes: [{ ...salary, amount: 100000 }],
      expenses: mandatory,
      goals: goals()
    })
    const plan = computePlan(data, MONTH)

    expect(plan.free).toBe(30000)
    expect(plan.free).toBeGreaterThanOrEqual(0)
    expect(plan.deficit).toBe(20700)
    expect(plan.sum).toBe(100000)
  })

  it('перевод обнуляет toSend и уменьшает сумму к переводу', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      goals: goals(),
      operations: [
        {
          id: 'tr-1',
          kind: 'transfer',
          date: `${MONTH}-06`,
          month: MONTH,
          amount: 10000,
          title: 'Перевод',
          goalId: 'g1'
        }
      ]
    })
    const plan = computePlan(data, MONTH)
    const first = plan.contributions[0]

    expect(first.already).toBe(10000)
    expect(first.toSend).toBe(0)
    expect(transfers(data, plan).reduce((s, t) => s + t.amount, 0)).toBe(66000)
  })

  it('удаление операции возвращает свободные', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      goals: goals(),
      operations: [expense('med-1', 'Лекарства', 3000)]
    })

    expect(computePlan(data, MONTH).free).toBe(56300)
    data.operations = data.operations.filter((o) => o.id !== 'med-1')
    expect(computePlan(data, MONTH).free).toBe(59300)
  })

  it('план месяца считается от накоплений на начало месяца', () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-12T12:00:00+03:00'))
    try {
      const data = make({
        incomes: [salary],
        goals: [
          goal('travel', 'byDeadline', 0, undefined, {
            target: 180000,
            openingSaved: 34000,
            deadline: '2027-07-01'
          })
        ],
        operations: [
          {
            id: 'trav-nov',
            kind: 'contribution',
            date: '2026-11-06',
            month: '2026-11',
            amount: 10000,
            title: 'Взнос',
            goalId: 'travel'
          }
        ]
      })

      expect(desiredContributionAtStart(data, data.goals[0], '2026-11')).toBe(16500)
      expect(desiredContributionAtStart(data, data.goals[0], MONTH)).toBe(19500)
      expect(computePlan(data, MONTH).rows.find((r) => r.title === 'travel')?.amount).toBe(19500)
    } finally {
      vi.useRealTimers()
    }
  })
})


describe('проценты по вкладу', () => {
  const depositAccount: AppData['accounts'][number] = {
    id: 'dep',
    bank: 'Банк',
    kind: 'вклад',
    name: 'Вклад',
    openingBalance: 100000,
    rate: 14,
    endDate: '2027-04-30',
    interestMode: 'auto'
  }

  it('считает месячный доход как годовых/12 от баланса', () => {
    expect(monthlyInterest(depositAccount, 100000)).toBe(1167)
    expect(monthlyInterest(depositAccount, 50000)).toBe(583)
    expect(monthlyInterest({ ...depositAccount, rate: 0 }, 100000)).toBe(0)
    expect(monthlyInterest({ ...depositAccount, kind: 'накопительный' }, 100000)).toBe(0)
  })

  it('баланс для начисления не включает уже добавленные проценты', () => {
    const data = make({
      accounts: [depositAccount],
      operations: [
{
          id: 'op1',
          kind: 'contribution',
          date: '2026-11-05',
          month: '2026-11',
          amount: 40000,
          title: 'Взнос',
          goalId: 'g',
          toAccountId: 'dep'
        },
        {
          id: 'int1',
          kind: 'interest',
          date: '2026-11-28',
          month: '2026-11',
          amount: 1167,
          title: 'Проценты по вкладу',
          accountId: 'dep',
          toAccountId: 'dep'
        }
      ]
    })

    expect(balanceBeforeInterest(data, 'dep', '2026-12')).toBe(140000)
    expect(accountBalances(data, '2026-11').find((b) => b.account.id === 'dep')?.balance).toBe(
      141167
    )
  })

  it('находит месяцы для автоматического начисления', () => {
    const data = make({
      accounts: [depositAccount],
      settings: { ...settings, month: '2027-02' },
      operations: [
{
          id: 'op1',
          kind: 'contribution',
          date: '2027-01-05',
          month: '2027-01',
          amount: 50000,
          title: 'Взнос',
          goalId: 'g',
          toAccountId: 'dep'
        }
      ]
    })

    const months = interestAccrualMonths(data, depositAccount, '2027-02')
    expect(months).toEqual(['2027-01', '2027-02'])
const estimated = estimatedInterest(data, depositAccount, '2027-02')
    expect(estimated).toHaveLength(2)
    expect(estimated[0].amount).toBe(1167)
    expect(estimated[1].amount).toBe(1750)
  })

  it('не считает проценты после окончания вклада', () => {
    const data = make({
      accounts: [depositAccount],
      settings: { ...settings, month: '2027-05' },
      operations: [
{
          id: 'op1',
          kind: 'contribution',
          date: '2027-01-05',
          month: '2027-01',
          amount: 50000,
          title: 'Взнос',
          goalId: 'g',
          toAccountId: 'dep'
        }
      ]
    })

    expect(interestAccrualMonths(data, depositAccount, '2027-05')).toEqual([
      '2027-01',
      '2027-02',
      '2027-03',
      '2027-04'
    ])
    expect(hasInterestOperation(data, 'dep', '2027-04')).toBe(false)
  })

  it('прогноз дохода к концу срока', () => {
    const data = make({
      accounts: [depositAccount],
      settings: { ...settings, month: '2027-01' },
      operations: [
{
          id: 'op1',
          kind: 'contribution',
          date: '2027-01-05',
          month: '2027-01',
          amount: 50000,
          title: 'Взнос',
          goalId: 'g',
          toAccountId: 'dep'
        }
      ]
    })

    expect(projectedInterest(data, depositAccount, '2027-01')).toBe(1750 * 3)
  })

it('проценты учитываются как доход в сверке счетов', () => {
    const data = make({
      accounts: [depositAccount],
      operations: [
        {
          id: 'int1',
          kind: 'interest',
          date: '2027-01-28',
          month: '2027-01',
          amount: 1167,
          title: 'Проценты по вкладу',
          accountId: 'dep',
          toAccountId: 'dep'
        }
      ]
    })

    const recon = reconcileAccounts(data, '2027-01')
    expect(recon.income).toBe(1167)
    expect(recon.accountsTotal).toBe(101167)
    expect(recon.ok).toBe(true)
  })
})

describe('прогноз достижения цели', () => {
  it('считает месяцы до цели без процентов', () => {
    const data = make({
      goals: [
        goal('g', 'fixed', 0, 10000, { target: 60000, openingSaved: 30000 })
      ]
    })

    const f = goalForecast(data, data.goals[0], '2026-12')

    expect(f.remaining).toBe(30000)
    expect(f.contribution).toBe(10000)
    expect(f.rate).toBe(0)
    expect(f.achieved).toBe(false)
    expect(f.months).toBe(3)
    expect(f.reachedAt).toBe('2027-03')
  })

  it('учитывает капитализацию процентов по вкладу', () => {
    const data = make({
      accounts: [
        { id: 'dep', bank: 'Банк', kind: 'вклад', name: 'Вклад', openingBalance: 100000, rate: 14 }
      ],
      goals: [goal('g', 'apartment', 0, 10000, { target: 250000, openingSaved: 100000, accountId: 'dep' })]
    })

    const f = goalForecast(data, data.goals[0], '2026-12')

    expect(f.rate).toBe(14)
    expect(f.months).toBeGreaterThan(0)
    expect(f.reachedAt).toBeTruthy()
  })

  it('помечает достигнутую цель', () => {
    const data = make({
      goals: [
        goal('g', 'fixed', 0, 0, { target: 50000, openingSaved: 50000 })
      ]
    })

    const f = goalForecast(data, data.goals[0], '2026-12')

    expect(f.achieved).toBe(true)
    expect(f.months).toBe(0)
  })

  it('помечает недостижимую цель без взноса', () => {
    const data = make({
      goals: [
        goal('g', 'fixed', 0, 0, { target: 100000, openingSaved: 1000 })
      ]
    })

    const f = goalForecast(data, data.goals[0], '2026-12')

    expect(f.achieved).toBe(false)
    expect(f.finished).toBe(true)
    expect(f.months).toBeNull()
  })
})

describe('непредвиденные расходы', () => {
  const unexpected = (
    id: string,
    amount: number,
    month = MONTH,
    category = 'Непредвиденные траты'
  ): Operation => ({
    id,
    kind: 'expense',
    date: `${month}-15`,
    month,
    amount,
    title: category,
    category,
    mandatory: false,
    unexpected: true
  })

  it('выделяет непредвиденные траты из общих расходов', () => {
    const data = make({
      operations: [
        expense('m1', 'Связь', 1200),
        unexpected('u1', 5000),
        expense('f1', 'Кафе', 800, false)
      ]
    })

    expect(unexpectedExpenses(data, MONTH).map((o) => o.id)).toEqual(['u1'])
    expect(unexpectedTotalForMonth(data, MONTH)).toBe(5000)
    expect(freeExpenses(data, MONTH).map((o) => o.id)).toEqual(['f1'])
  })

  it('уменьшает свободный остаток и попадает в план', () => {
    const data = make({
      incomes: [salary],
      expenses: mandatory,
      goals: [
        goal('g1', 'cushion', 0, 10000, { target: 44100 }),
        goal('g2', 'apartment', 1, 40000),
        goal('g3', 'fixed', 2, 21000),
        goal('g4', 'fixed', 3, 5000)
      ],
      operations: [unexpected('u1', 10000)]
    })

    const plan = computePlan(data, MONTH)

    expect(plan.unexpectedTotal).toBe(10000)
    expect(plan.free).toBe(59300)
    expect(plan.freeLeft).toBe(49300)
  })

  it('не считает непредвиденные траты в обязательных фактах', () => {
    const data = make({
      expenses: mandatory,
      operations: [unexpected('u1', 3000, MONTH, 'Лекарства')]
    })

    const plan = computePlan(data, MONTH)

    expect(plan.mandatoryFact).toBe(0)
    expect(overPlanAmount(data, MONTH)).toBe(0)
  })
})
