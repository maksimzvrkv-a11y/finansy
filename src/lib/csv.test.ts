import { describe, expect, it } from 'vitest'
import type { AppData, Operation, Settings } from '../types'
import { operationsToCSV } from './csv'

const settings: Settings = {
  month: '2026-12',
  theme: 'light',
  accent: 'blue',
  freeFloorMode: 'percent',
  freeFloorPercent: 30,
  freeFloorAmount: 45000,
  avgMonths: 3,
  cushionMultiplier: 3,
  cushionMinMonths: 2,
  remindersEnabled: false,
  reminderDays: 7
}

const data: AppData = {
  version: 5,
  settings,
  accounts: [
    { id: 'a', bank: 'Т-Банк', kind: 'текущий', name: 'Текущий', openingBalance: 0 },
    { id: 'b', bank: 'Альфа', kind: 'накопительный', name: 'Копилка', openingBalance: 0 }
  ],
  incomes: [{ id: 'i1', title: 'Зарплата', amount: 100000, day: 10, recurring: true }],
  expenses: [],
  goals: [
    {
      id: 'g1',
      name: 'Поездка',
      target: 100000,
      openingSaved: 0,
      accountId: 'b',
      priority: 0,
      rule: 'fixed',
      fixedAmount: 1000
    }
  ],
  operations: [],
  freeLimits: []
}

const operations: Operation[] = [
  {
    id: 'o1',
    kind: 'income',
    date: '2026-12-10',
    month: '2026-12',
    amount: 100000,
    title: 'Зарплата',
    sourceId: 'i1',
    toAccountId: 'a'
  },
  {
    id: 'o2',
    kind: 'expense',
    date: '2026-12-11',
    month: '2026-12',
    amount: 1500,
    title: 'Кафе; бар',
    category: 'Кафе; бар',
    comment: 'счёт "основной"',
    mandatory: false,
    fromAccountId: 'a'
  },
  {
    id: 'o3',
    kind: 'transfer',
    date: '2026-12-12',
    month: '2026-12',
    amount: 5000,
    title: 'Перевод',
    goalId: 'g1',
    fromAccountId: 'a',
    toAccountId: 'b'
  }
]

describe('CSV экспорт', () => {
  it('добавляет BOM и заголовок для Excel', () => {
    const csv = operationsToCSV(data, operations)
    expect(csv.startsWith('\uFEFF')).toBe(true)
    expect(csv.split('\r\n')[0]).toContain('Дата;Месяц;Тип;Статья;Сумма')
  })

  it('экранирует точки с запятой и кавычки', () => {
    const csv = operationsToCSV(data, operations)
    expect(csv).toContain('"Кафе; бар"')
    expect(csv).toContain('"счёт ""основной"""')
  })

  it('подставляет счета, цель и источник', () => {
    const csv = operationsToCSV(data, operations)
    const transferLine = csv.split('\r\n').find((line) => line.includes('Перевод'))
    expect(transferLine).toContain('Альфа')
    expect(transferLine).toContain('Поездка')
    const incomeLine = csv.split('\r\n').find((line) => line.includes('Доход'))
    expect(incomeLine).toContain('Зарплата')
    expect(incomeLine).toContain('Т-Банк')
  })

  it('сортирует операции по дате', () => {
    const csv = operationsToCSV(data, [...operations].reverse())
    const lines = csv.split('\r\n').filter((line) => line.includes('2026-12'))
    expect(lines[0].startsWith('2026-12-10')).toBe(true)
    expect(lines[2].startsWith('2026-12-12')).toBe(true)
  })
})
