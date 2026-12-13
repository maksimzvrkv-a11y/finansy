import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { normalize, useStore } from './useStore'
import type { Income, Operation } from '../types'

let snapshot: ReturnType<typeof useStore.getState>

beforeAll(async () => {
  await useStore.persist.rehydrate()
})

beforeEach(() => {
  snapshot = useStore.getState()
})

afterEach(() => {
  useStore.setState(snapshot, true)
  vi.unstubAllEnvs()
})

describe('счета', () => {
  it('не удаляет счёт, который используется целью или операцией', () => {
    const state = useStore.getState()
    expect(state.goals.some((goal) => goal.accountId === 'acc-tbank')).toBe(true)

    state.deleteAccount('acc-tbank')

    expect(useStore.getState().accounts.some((account) => account.id === 'acc-tbank')).toBe(true)
  })

  it('удаляет счёт без цели и операций', () => {
    useStore.getState().addAccount({
      bank: 'Тест',
      kind: 'текущий',
      name: 'Свободный',
      openingBalance: 0
    })
    const added = useStore
      .getState()
      .accounts.find((account) => account.name === 'Свободный')
    expect(added).toBeTruthy()

    useStore.getState().deleteAccount(added!.id)

    expect(useStore.getState().accounts.some((account) => account.id === added!.id)).toBe(false)
  })

  it('не создаёт цель на несуществующий счёт', () => {
    const before = useStore.getState().goals.length
    useStore.getState().addGoal({
      name: 'Без счёта',
      target: 100000,
      openingSaved: 0,
      accountId: 'missing',
      rule: 'fixed',
      fixedAmount: 1000
    })

    expect(useStore.getState().goals).toHaveLength(before)
  })

  it('не создаёт взнос или перевод на несуществующий счёт', () => {
    const state = useStore.getState()
    useStore.setState({
      goals: state.goals.map((goal) =>
        goal.id === 'goal-travel' ? { ...goal, accountId: 'missing' } : goal
      )
    })
    const count = useStore.getState().operations.length

    useStore.getState().contribute('goal-travel', 1000, { toAccountId: 'missing' })
    useStore.getState().contribute('goal-travel', 1000)
    useStore.getState().completeTransfer({
      fromAccountId: 'acc-tbank-current',
      toAccountId: 'missing',
      amount: 1000
    })

    expect(useStore.getState().operations).toHaveLength(count)
  })
})

describe('источники дохода', () => {
  it('привязывает поступление к источнику при переименовании', () => {
    const state = useStore.getState()
    const source: Income = {
      id: 'income-test',
      title: 'Тест',
      amount: 10000,
      day: 10,
      recurring: true
    }
    const receipt: Operation = {
      id: 'receipt-test',
      kind: 'income',
      date: '2026-12-10',
      month: '2026-12',
      amount: 10000,
      title: 'Тест'
    }
    useStore.setState({
      incomes: [...state.incomes, source],
      operations: [...state.operations, receipt]
    })

    useStore.getState().updateIncome(source.id, { title: 'Тест 2' })

    const after = useStore.getState()
    expect(after.incomes.find((income) => income.id === source.id)?.title).toBe('Тест 2')
    expect(after.operations.find((operation) => operation.id === receipt.id)).toMatchObject({
      title: 'Тест 2',
      sourceId: source.id
    })
  })
})

describe('удаление источников и статей', () => {
  it('возвращает удалённый источник дохода с прежним id', () => {
    const state = useStore.getState()
    const source = state.incomes.find((income) => income.id === 'inc-salary')
    expect(source).toBeTruthy()

    state.deleteIncome('inc-salary')
    expect(useStore.getState().incomes.some((income) => income.id === 'inc-salary')).toBe(false)

    useStore.getState().restoreIncome(source!)

    expect(useStore.getState().incomes.some((income) => income.id === 'inc-salary')).toBe(true)
  })

  it('возвращает удалённую статью плана', () => {
    const state = useStore.getState()
    const expense = state.expenses[0]
    expect(expense).toBeTruthy()

    state.deleteExpense(expense.id)
    expect(useStore.getState().expenses.some((item) => item.id === expense.id)).toBe(false)

    useStore.getState().restoreExpense(expense)

    expect(useStore.getState().expenses.some((item) => item.id === expense.id)).toBe(true)
  })
})

describe('нормализация импорта', () => {
  it('дополняет частичный файл демо-счетами и источниками', () => {
    const data = normalize({ version: 5, operations: [] })

    expect(data.accounts.length).toBeGreaterThan(0)
    expect(data.incomes.length).toBeGreaterThan(0)
  })

  it('не подставляет демо-данные при пустом production-старте', () => {
    vi.stubEnv('VITE_EMPTY_START', '1')
    const data = normalize({})

    expect(data.accounts).toHaveLength(0)
    expect(data.goals).toHaveLength(0)
    expect(data.operations).toHaveLength(0)
  })

  it('дополняет дату разового дохода из месяца', () => {
    const data = normalize({
      version: 5,
      incomes: [
        {
          id: 'income-test',
          title: 'Аванс',
          amount: 1000,
          day: 31,
          recurring: false,
          month: '2026-02'
        }
      ]
    })

    expect(data.incomes[0]).toMatchObject({ month: '2026-02', date: '2026-02-28' })
  })

  it('не падает при повреждённых массивах данных', () => {
    const data = normalize({
      version: 5,
      accounts: [null],
      incomes: [null],
      expenses: [null],
      goals: [null],
      operations: [null],
      freeLimits: [null]
    } as unknown)

    expect(data.accounts).toHaveLength(0)
    expect(data.incomes).toHaveLength(0)
    expect(data.expenses).toHaveLength(0)
    expect(data.goals).toHaveLength(0)
    expect(data.operations).toHaveLength(0)
    expect(data.freeLimits).toHaveLength(0)
  })
})

describe('удаление цели', () => {
  it('сохраняет операции и балансы, убирая привязку к цели', () => {
    const before = useStore.getState()
    const goalId = 'goal-travel'
    const operation: Operation = {
      id: 'travel-contribution',
      kind: 'contribution',
      date: '2026-12-05',
      month: '2026-12',
      amount: 20000,
      title: 'Взнос',
      goalId,
      fromAccountId: 'acc-tbank-current',
      toAccountId: 'acc-tbank'
    }

    useStore.setState({ operations: [...before.operations, operation] })
    const total = useStore.getState().operations.length

    useStore.getState().deleteGoal(goalId)

    const after = useStore.getState()
    expect(after.goals.find((g) => g.id === goalId)).toBeUndefined()
    expect(after.operations).toHaveLength(total)
    expect(after.operations.find((o) => o.id === operation.id)?.goalId).toBeUndefined()
  })
})
