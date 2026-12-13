import type { AppData, Operation } from '../types'
import { monthKey, subtractMonths } from '../lib/dates'

export const SCHEMA_VERSION = 5

function expenseOp(
  id: string,
  month: string,
  day: string,
  category: string,
  amount: number,
  mandatory = true
): Operation {
  return {
    id,
    kind: 'expense',
    date: `${month}-${day}`,
    month,
    amount,
    title: category,
    category,
    mandatory,
    fromAccountId: 'acc-tbank-current'
  }
}

function incomeOp(id: string, month: string, amount: number, title = 'Зарплата'): Operation {
  return {
    id,
    kind: 'income',
    date: `${month}-10`,
    month,
    amount,
    title,
    sourceId: 'inc-salary',
    toAccountId: 'acc-tbank-current'
  }
}

function contributionOp(
  id: string,
  month: string,
  goalId: string,
  title: string,
  amount: number,
  toAccountId: string
): Operation {
  return {
    id,
    kind: 'contribution',
    date: `${month}-05`,
    month,
    amount,
    title,
    goalId,
    fromAccountId: 'acc-tbank-current',
    toAccountId,
    comment: 'Пополнение по плану'
  }
}

export function createEmpty(): AppData {
  const seed = createSeed()
  return {
    version: SCHEMA_VERSION,
    settings: { ...seed.settings },
    accounts: [],
    incomes: [],
    expenses: [],
    goals: [],
    operations: [],
    freeLimits: []
  }
}

export function createSeed(): AppData {
  const month = monthKey()
  const prev1 = subtractMonths(month, 1)
  const prev2 = subtractMonths(month, 2)

  const operations: Operation[] = []

  ;[prev2, prev1, month].forEach((m) => {
    operations.push(incomeOp(`op-inc-${m}`, m, 150000))
    operations.push(expenseOp(`op-exp-${m}-phone`, m, '03', 'Связь и тариф', 1200))
    operations.push(expenseOp(`op-exp-${m}-transport`, m, '04', 'Проездной', 3000))
    operations.push(expenseOp(`op-exp-${m}-sport`, m, '06', 'Спорт', 4500))
    operations.push(expenseOp(`op-exp-${m}-hobby`, m, '08', 'Хобби', 6000))
  })

  ;[prev2, prev1].forEach((m) => {
    operations.push(
      contributionOp(
        `op-con-${m}-cushion`,
        m,
        'goal-cushion',
        'Подушка безопасности',
        10000,
        'acc-alfa'
      )
    )
    operations.push(
      contributionOp(`op-con-${m}-apartment`, m, 'goal-apartment', 'Квартира', 40000, 'acc-yandex-deposit')
    )
  })

  return {
    version: SCHEMA_VERSION,
    settings: {
      month,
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
    },
    accounts: [
      {
        id: 'acc-tbank-current',
        bank: 'Т-Банк',
        kind: 'текущий',
        name: 'Текущий счёт',
        openingBalance: 50000
      },
      {
        id: 'acc-alfa',
        bank: 'Альфа-Банк',
        kind: 'накопительный',
        name: 'Накопительный счёт',
        openingBalance: 0,
        rate: 12
      },
      {
        id: 'acc-yandex-deposit',
        bank: 'Яндекс',
        kind: 'вклад',
        name: 'Пополняемый вклад',
        openingBalance: 370000,
        rate: 14,
        termMonths: 3,
        endDate: '2027-03-12',
        interestMode: 'auto'
      },
      {
        id: 'acc-tbank',
        bank: 'Т-Банк',
        kind: 'накопительный',
        name: 'Накопительный счёт',
        openingBalance: 34000,
        rate: 11
      },
      {
        id: 'acc-yandex-savings',
        bank: 'Яндекс',
        kind: 'накопительный',
        name: 'Накопительный счёт',
        openingBalance: 17000,
        rate: 10
      }
    ],
    incomes: [
      {
        id: 'inc-salary',
        title: 'Зарплата',
        amount: 150000,
        day: 10,
        recurring: true
      }
    ],
    expenses: [
      { id: 'exp-phone', category: 'Связь и тариф', plan: 1200, mandatory: true },
      { id: 'exp-transport', category: 'Проездной', plan: 3000, mandatory: true },
      { id: 'exp-sport', category: 'Спорт', plan: 4500, mandatory: true },
      { id: 'exp-hobby', category: 'Хобби', plan: 6000, mandatory: true }
    ],
    goals: [
      {
        id: 'goal-cushion',
        name: 'Подушка безопасности',
        target: 44100,
        openingSaved: 0,
        accountId: 'acc-alfa',
        priority: 0,
        rule: 'cushion',
        fixedAmount: 10000,
        cushionMonths: 3,
        note: 'Держим 2–3 месячных расходов'
      },
      {
        id: 'goal-apartment',
        name: 'Квартира',
        target: 3000000,
        openingSaved: 370000,
        accountId: 'acc-yandex-deposit',
        priority: 1,
        rule: 'apartment',
        fixedAmount: 40000,
        note: 'Долгосрок, пополняемый вклад 14%'
      },
      {
        id: 'goal-travel',
        name: 'Путешествия',
        target: 180000,
        openingSaved: 34000,
        deadline: '2027-07-01',
        accountId: 'acc-tbank',
        priority: 2,
        rule: 'byDeadline'
      },
      {
        id: 'goal-tablet',
        name: 'Планшет',
        target: 60000,
        openingSaved: 17000,
        deadline: '2027-09-01',
        accountId: 'acc-yandex-savings',
        priority: 3,
        rule: 'byDeadline'
      }
    ],
    operations,
    freeLimits: [{ id: 'lim-cafe', category: 'Кафе и доставка', limit: 8000 }]
  }
}
