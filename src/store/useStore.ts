import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type {
  Account,
  AppData,
  Expense,
  FreeLimit,
  Goal,
  Income,
  MonthlyRolloverResult,
  Operation,
  Settings
} from '../types'
import { createEmpty, createSeed, SCHEMA_VERSION } from '../data/seed'

const initialData =
  import.meta.env.VITE_EMPTY_START === '1' ? createEmpty() : createSeed()
import {
  accountInterestMode,
  balanceBeforeInterest,
  computePlan,
  defaultSourceAccountId,
  estimatedInterest,
  goalSaved,
  hasInterestOperation,
  incomeReconciliation,
  interestAccrualMonths,
  monthlyInterest
} from '../lib/engine'
import { monthKey, nextMonth, prevMonth, todayISO } from '../lib/dates'
import { createAppStorage } from '../lib/storage'

function uid(prefix: string): string {
  const rnd =
    typeof crypto !== 'undefined' && 'randomUUID' in crypto
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10)
  return `${prefix}-${rnd}`
}

function dateInMonth(month: string): string {
  return month === monthKey() ? todayISO() : `${month}-28`
}

interface Actions {
  setMonth: (month: string) => void
  setTheme: (theme: Settings['theme']) => void
  setAccent: (accent: Settings['accent']) => void
  updateSettings: (patch: Partial<Settings>) => void

  addIncome: (input: Omit<Income, 'id'>) => void
  updateIncome: (id: string, patch: Partial<Income>) => void
  deleteIncome: (id: string) => void
  restoreIncome: (income: Income) => void
  addIncomeOp: (input: {
    title: string
    amount: number
    date: string
    sourceId?: string
    comment?: string
    toAccountId?: string
  }) => void

  addExpense: (input: Omit<Expense, 'id'>) => void
  updateExpense: (id: string, patch: Partial<Expense>) => void
  deleteExpense: (id: string) => void
  restoreExpense: (expense: Expense) => void
  addExpenseOp: (input: {
    category: string
    amount: number
    date: string
    comment?: string
    mandatory: boolean
    unexpected?: boolean
    title?: string
    fromAccountId?: string
  }) => void
  postPlannedExpenses: (
    entries: { category: string; amount: number; mandatory?: boolean; fromAccountId?: string }[]
  ) => number

  addGoal: (input: Omit<Goal, 'id' | 'priority'>) => void
  updateGoal: (id: string, patch: Partial<Goal>) => void
  deleteGoal: (id: string) => void
  reorderGoals: (ids: string[]) => void
  contribute: (
    goalId: string,
    amount: number,
    opts?: {
      title?: string
      comment?: string
      kind?: 'contribution' | 'transfer'
      allocation?: boolean
      fromAccountId?: string
      toAccountId?: string
    }
  ) => void
  completeTransfer: (input: {
    goalId?: string
    fromAccountId?: string
    toAccountId: string
    amount: number
    title?: string
    comment?: string
  }) => void
  adjustGoalSaved: (goalId: string, desired: number) => void
  allocateRemainder: (entries: { goalId: string; amount: number }[]) => void
  updateOperation: (id: string, patch: Partial<Operation>) => void
  restoreOperation: (operation: Operation) => void
  deleteOperation: (id: string) => void
  deleteOperations: (ids: string[]) => void

  addAccount: (input: Omit<Account, 'id'>) => void
  updateAccount: (id: string, patch: Partial<Account>) => void
  deleteAccount: (id: string) => void
  accrueInterest: (accountId: string, month: string) => number
  accrueAllInterest: () => number

  addFreeLimit: (input: Omit<FreeLimit, 'id'>) => void
  updateFreeLimit: (id: string, patch: Partial<FreeLimit>) => void
  deleteFreeLimit: (id: string) => void
  applyActualIncome: (month: string) => number
  rolloverMonth: () => MonthlyRolloverResult

  importData: (data: AppData) => void
  resetData: () => void
  resetEmpty: () => void
}

export type Store = AppData & Actions

export function normalize(input: unknown): AppData {
  const seed =
    import.meta.env.VITE_EMPTY_START === '1' ? createEmpty() : createSeed()
  if (!input || typeof input !== 'object') return seed
  const d = input as Partial<AppData> & {
    history?: { month: string; expenses: number }[]
    allocations?: Record<string, { goalId: string; amount: number }[]>
  }
  const legacyVersion = typeof d.version === 'number' ? d.version : 0
  const currentMonth = d.settings?.month ?? monthKey()

  let operations: Operation[] = Array.isArray(d.operations)
    ? d.operations.filter((o): o is Operation => !!o && typeof o === 'object')
    : []

  if (legacyVersion < 4) {
    const legacyExpenses = Array.isArray(d.expenses)
      ? (d.expenses as (Expense & { fact?: number })[])
      : []
    legacyExpenses.forEach((e) => {
      if (e.fact && e.fact > 0) {
        operations.push({
          id: uid('op'),
          kind: 'expense',
          date: dateInMonth(currentMonth),
          month: currentMonth,
          amount: e.fact,
          title: e.category,
          category: e.category,
          mandatory: !!e.mandatory,
          auto: true
        })
      }
    })
    if (Array.isArray(d.history)) {
      d.history.forEach((h) => {
        if (h.expenses > 0) {
          operations.push({
            id: uid('op'),
            kind: 'expense',
            date: `${h.month}-28`,
            month: h.month,
            amount: h.expenses,
            title: 'Расходы (архив)',
            category: 'Расходы (архив)',
            mandatory: true,
            auto: true
          })
        }
      })
    }
    if (d.allocations && typeof d.allocations === 'object') {
      Object.entries(d.allocations).forEach(([month, list]) => {
        ;(list ?? []).forEach((a) => {
          if (a.amount > 0) {
            operations.push({
              id: uid('op'),
              kind: 'contribution',
              date: `${month}-28`,
              month,
              amount: a.amount,
              title: 'Распределение остатка',
              goalId: a.goalId,
              comment: 'Остаток месяца',
              allocation: true,
              auto: true
            })
          }
        })
      })
    }
  }

  const expenses = (Array.isArray(d.expenses) ? d.expenses : seed.expenses)
    .filter((e): e is Expense => !!e && typeof e === 'object')
    .map((e) => ({
      id: e.id,
      category: e.category,
      plan: e.plan ?? 0,
      mandatory: !!e.mandatory
    }))

  const rawGoals = (Array.isArray(d.goals) ? d.goals : seed.goals).filter(
    (g): g is Goal & { saved?: number } => !!g && typeof g === 'object'
  )

  const goals: Goal[] = rawGoals.map((g) => {
    const { saved: legacySaved, ...rest } = g
    if (typeof g.openingSaved === 'number') {
      return { ...rest, openingSaved: g.openingSaved }
    }
    const contributed = operations
      .filter(
        (o) =>
          (o.kind === 'contribution' || o.kind === 'transfer' || o.kind === 'correction') &&
          o.goalId === g.id
      )
      .reduce((sum, o) => sum + o.amount, 0)
    return { ...rest, openingSaved: (legacySaved ?? 0) - contributed }
  })

  const accounts: Account[] = (Array.isArray(d.accounts) ? d.accounts : seed.accounts)
    .filter((a): a is Account => !!a && typeof a === 'object')
    .map((a) => ({
      ...a,
      openingBalance:
        typeof (a as Account).openingBalance === 'number' ? (a as Account).openingBalance : 0,
      interestMode: (a as Account).interestMode === 'auto' ? 'auto' : 'manual'
    }))

  const freeLimits: FreeLimit[] = (Array.isArray(d.freeLimits) ? d.freeLimits : [])
    .filter((l): l is FreeLimit => !!l && typeof l === 'object')
    .map((l) => ({
      id: l.id || uid('lim'),
      category: String(l.category ?? 'Без категории').trim() || 'Без категории',
      limit: Math.max(0, Math.round(Number(l.limit) || 0))
    }))

  const accent =
    (['blue', 'pink', 'green', 'violet', 'amber'] as const).find(
      (value) => value === d.settings?.accent
    ) ?? seed.settings.accent

  const incomes: Income[] = (Array.isArray(d.incomes) ? d.incomes : seed.incomes)
    .filter((income): income is Income => !!income && typeof income === 'object')
    .map((income) => {
      if (income.recurring) return income
      const month = income.month ?? income.date?.slice(0, 7)
      if (!month) return income
      const lastDay = new Date(
        Number(month.slice(0, 4)),
        Number(month.slice(5, 7)),
        0
      ).getDate()
      const day = Math.min(Math.max(1, Number(income.day) || 1), lastDay)
      return {
        ...income,
        month,
        date: income.date ?? `${month}-${String(day).padStart(2, '0')}`
      }
    })
  const goalIds = new Set(goals.map((g) => g.id))
  const sourceIds = new Set(incomes.map((i) => i.id))
  const sanitizedOperations = operations.map((o) => ({
    ...o,
    goalId: o.goalId && goalIds.has(o.goalId) ? o.goalId : undefined,
    sourceId: o.sourceId && sourceIds.has(o.sourceId) ? o.sourceId : undefined
  }))

  return {
    version: SCHEMA_VERSION,
    settings: { ...seed.settings, ...(d.settings ?? {}), accent },
    accounts,
    incomes,
    expenses,
    goals,
    operations: sanitizedOperations,
    freeLimits
  }
}

export const useStore = create<Store>()(
  persist(
    (set) => ({
      ...initialData,

      setMonth: (month) => set((s) => ({ settings: { ...s.settings, month } })),
      setTheme: (theme) => set((s) => ({ settings: { ...s.settings, theme } })),
      setAccent: (accent) => set((s) => ({ settings: { ...s.settings, accent } })),
      updateSettings: (patch) => set((s) => ({ settings: { ...s.settings, ...patch } })),

      addIncome: (input) => set((s) => ({ incomes: [...s.incomes, { id: uid('inc'), ...input }] })),
      updateIncome: (id, patch) =>
        set((s) => {
          const current = s.incomes.find((income) => income.id === id)
          const nextTitle = patch.title?.trim()
          const renamed =
            current &&
            nextTitle &&
            current.title.trim().toLowerCase() !== nextTitle.toLowerCase()

          return {
            incomes: s.incomes.map((income) =>
              income.id === id ? { ...income, ...patch } : income
            ),
            operations: renamed
              ? s.operations.map((operation) =>
                  operation.kind === 'income' &&
                  !operation.sourceId &&
                  operation.title.trim().toLowerCase() ===
                    current.title.trim().toLowerCase()
                    ? { ...operation, title: nextTitle, sourceId: id }
                    : operation
                )
              : s.operations
          }
        }),
      deleteIncome: (id) => set((s) => ({ incomes: s.incomes.filter((i) => i.id !== id) })),
      restoreIncome: (income) =>
        set((s) =>
          s.incomes.some((item) => item.id === income.id)
            ? {}
            : { incomes: [...s.incomes, income] }
        ),
      addIncomeOp: (input) =>
        set((s) => {
          const amount = Math.max(0, Math.round(input.amount))
          if (amount <= 0) return {}
          return {
            operations: [
              ...s.operations,
              {
                id: uid('op'),
                kind: 'income',
                date: input.date,
                month: input.date.slice(0, 7),
                amount,
                title: input.title,
                sourceId: input.sourceId,
                comment: input.comment,
                toAccountId: input.toAccountId ?? defaultSourceAccountId(s)
              }
            ]
          }
        }),

      addExpense: (input) => set((s) => ({ expenses: [...s.expenses, { id: uid('exp'), ...input }] })),
      updateExpense: (id, patch) =>
        set((s) => ({ expenses: s.expenses.map((e) => (e.id === id ? { ...e, ...patch } : e)) })),
      deleteExpense: (id) => set((s) => ({ expenses: s.expenses.filter((e) => e.id !== id) })),
      restoreExpense: (expense) =>
        set((s) =>
          s.expenses.some((item) => item.id === expense.id)
            ? {}
            : { expenses: [...s.expenses, expense] }
        ),
      addExpenseOp: (input) =>
        set((s) => {
          const amount = Math.max(0, Math.round(input.amount))
          if (amount <= 0) return {}
          return {
            operations: [
              ...s.operations,
              {
                id: uid('op'),
                kind: 'expense',
                date: input.date,
                month: input.date.slice(0, 7),
                amount,
                title: input.title ?? input.category,
                category: input.category,
                comment: input.comment,
                mandatory: input.mandatory,
                unexpected: input.unexpected,
                fromAccountId: input.fromAccountId ?? defaultSourceAccountId(s)
              }
            ]
          }
        }),
      postPlannedExpenses: (entries) => {
        let added = 0
        set((s) => {
          const date = dateInMonth(s.settings.month)
          const operations = [...s.operations]
          entries.forEach((entry) => {
            const amount = Math.max(0, Math.round(entry.amount))
            if (amount <= 0) return
            operations.push({
              id: uid('op'),
              kind: 'expense',
              date,
              month: date.slice(0, 7),
              amount,
              title: entry.category,
              category: entry.category,
              mandatory: entry.mandatory ?? true,
              fromAccountId: entry.fromAccountId ?? defaultSourceAccountId(s),
              auto: true
            })
            added += 1
          })
          return { operations }
        })
        return added
      },

      addGoal: (input) =>
        set((s) => {
          if (!s.accounts.some((account) => account.id === input.accountId)) return {}
          const maxPriority = s.goals.reduce((m, g) => Math.max(m, g.priority), -1)
          return { goals: [...s.goals, { id: uid('goal'), priority: maxPriority + 1, ...input }] }
        }),
      updateGoal: (id, patch) =>
        set((s) => {
          if (
            patch.accountId !== undefined &&
            !s.accounts.some((account) => account.id === patch.accountId)
          ) {
            return {}
          }
          return { goals: s.goals.map((g) => (g.id === id ? { ...g, ...patch } : g)) }
        }),
      deleteGoal: (id) =>
        set((s) => ({
          goals: s.goals.filter((g) => g.id !== id),
          operations: s.operations.map((o) =>
            o.goalId === id ? { ...o, goalId: undefined } : o
          )
        })),
      reorderGoals: (ids) =>
        set((s) => ({
          goals: s.goals.map((g) => {
            const idx = ids.indexOf(g.id)
            return idx >= 0 ? { ...g, priority: idx } : g
          })
        })),
      contribute: (goalId, amount, opts) =>
        set((s) => {
          const value = Math.max(0, Math.round(amount))
          if (value <= 0) return {}
          const date = dateInMonth(s.settings.month)
          const goal = s.goals.find((g) => g.id === goalId)
          const toAccountId = opts?.toAccountId ?? goal?.accountId
          if (!toAccountId || !s.accounts.some((a) => a.id === toAccountId)) return {}
          const op: Operation = {
            id: uid('op'),
            kind: opts?.kind ?? 'contribution',
            date,
            month: date.slice(0, 7),
            amount: value,
            title: opts?.title ?? 'Пополнение цели',
            goalId,
            fromAccountId: opts?.fromAccountId ?? defaultSourceAccountId(s),
            toAccountId,
            comment: opts?.comment,
            allocation: opts?.allocation
          }
          return { operations: [...s.operations, op] }
        }),
      completeTransfer: (input) =>
        set((s) => {
          const value = Math.max(0, Math.round(input.amount))
          if (value <= 0) return {}
          const from = input.fromAccountId ?? defaultSourceAccountId(s)
          if (!from || !input.toAccountId || from === input.toAccountId) return {}
          if (!s.accounts.some((a) => a.id === from)) return {}
          if (!s.accounts.some((a) => a.id === input.toAccountId)) return {}
          const date = dateInMonth(s.settings.month)
          const op: Operation = {
            id: uid('op'),
            kind: 'transfer',
            date,
            month: date.slice(0, 7),
            amount: value,
            title: input.title ?? 'Перевод между счетами',
            goalId: input.goalId,
            fromAccountId: from,
            toAccountId: input.toAccountId,
            comment: input.comment
          }
          return { operations: [...s.operations, op] }
        }),
      adjustGoalSaved: (goalId, desired) =>
        set((s) => {
          const goal = s.goals.find((g) => g.id === goalId)
          if (!goal) return {}
          const current = goalSaved(s, goal)
          const delta = Math.round(desired) - current
          if (delta === 0) return {}
          const date = todayISO()
          const op: Operation = {
            id: uid('op'),
            kind: 'correction',
            date,
            month: date.slice(0, 7),
            amount: delta,
            title: 'Корректировка накоплений',
            goalId,
            comment: 'Ручная корректировка'
          }
          return { operations: [...s.operations, op] }
        }),
      allocateRemainder: (entries) =>
        set((s) => {
          const plan = computePlan(s, s.settings.month)
          let max = plan.freeLeft
          if (max <= 0) return {}
          const operations = [...s.operations]
          const date = dateInMonth(s.settings.month)
          entries.forEach((e) => {
            if (e.amount <= 0) return
            const goal = s.goals.find((g) => g.id === e.goalId)
            if (!goal) return
            if (!s.accounts.some((a) => a.id === goal.accountId)) return
            const amt = Math.min(Math.round(e.amount), max)
            if (amt <= 0) return
            max -= amt
            operations.push({
              id: uid('op'),
              kind: 'contribution',
              date,
              month: date.slice(0, 7),
              amount: amt,
              title: 'Распределение остатка',
              goalId: e.goalId,
              fromAccountId: defaultSourceAccountId(s),
              toAccountId: goal.accountId,
              comment: 'Остаток месяца',
              allocation: true
            })
          })
          return { operations }
        }),
      updateOperation: (id, patch) =>
        set((s) => ({
          operations: s.operations.map((operation) => {
            if (operation.id !== id) return operation
            const next = { ...operation, ...patch }
            if (patch.date) next.month = patch.date.slice(0, 7)
            return next
          })
        })),
      restoreOperation: (operation) =>
        set((s) => ({
          operations: s.operations.some((o) => o.id === operation.id)
            ? s.operations
            : [...s.operations, operation]
        })),
      deleteOperation: (id) =>
        set((s) => ({ operations: s.operations.filter((o) => o.id !== id) })),
      deleteOperations: (ids) =>
        set((s) => {
          const remove = new Set(ids)
          return { operations: s.operations.filter((o) => !remove.has(o.id)) }
        }),

      addAccount: (input) =>
        set((s) => ({
          accounts: [...s.accounts, { id: uid('acc'), openingBalance: 0, ...input }]
        })),
      updateAccount: (id, patch) =>
        set((s) => ({ accounts: s.accounts.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      deleteAccount: (id) =>
        set((s) => {
          const usedByGoal = s.goals.some((g) => g.accountId === id)
          const usedByOperation = s.operations.some(
            (o) =>
              o.accountId === id ||
              o.fromAccountId === id ||
              o.toAccountId === id
          )
          if (usedByGoal || usedByOperation) return {}
          return { accounts: s.accounts.filter((a) => a.id !== id) }
        }),

      accrueInterest: (accountId, month) => {
        let added = 0
        set((s) => {
          const account = s.accounts.find((a) => a.id === accountId)
          if (!account || account.kind !== 'вклад') return {}
          if (hasInterestOperation(s, accountId, month)) return {}
          const amount = monthlyInterest(account, balanceBeforeInterest(s, accountId, month))
          if (amount <= 0) return {}
          added = 1
          return {
            operations: [
              ...s.operations,
              {
                id: uid('op'),
                kind: 'interest',
                date: `${month}-28`,
                month,
                amount,
                title: 'Проценты по вкладу',
                accountId,
                toAccountId: accountId,
                comment: `${account.rate}% годовых за ${month}`
              }
            ]
          }
        })
        return added
      },
      accrueAllInterest: () => {
        let added = 0
        set((s) => {
          const currentReal = monthKey()
          const target =
            s.settings.month >= currentReal ? prevMonth(currentReal) : s.settings.month
          const operations = [...s.operations]
          const autoAccounts = s.accounts.filter(
            (a) => a.kind === 'вклад' && accountInterestMode(s, a) === 'auto'
          )
          autoAccounts.forEach((account) => {
            interestAccrualMonths(s, account, target).forEach((month) => {
              if (hasInterestOperation(s, account.id, month)) return
              const amount = monthlyInterest(
                account,
                balanceBeforeInterest(s, account.id, month)
              )
              if (amount <= 0) return
              operations.push({
                id: uid('op'),
                kind: 'interest',
                date: `${month}-28`,
                month,
                amount,
                title: 'Проценты по вкладу',
                accountId: account.id,
                toAccountId: account.id,
                comment: `${account.rate}% годовых за ${month}`
              })
              added += 1
            })
          })
          return { operations }
        })
        return added
      },

      addFreeLimit: (input) =>
        set((s) => {
          const category = input.category.trim()
          if (!category) return {}
          const exists = s.freeLimits.some(
            (l) => l.category.trim().toLowerCase() === category.toLowerCase()
          )
          if (exists) return {}
          return {
            freeLimits: [
              ...s.freeLimits,
              { id: uid('lim'), category, limit: Math.max(0, Math.round(input.limit)) }
            ]
          }
        }),
      updateFreeLimit: (id, patch) =>
        set((s) => ({
          freeLimits: s.freeLimits.map((l) =>
            l.id === id
              ? {
                  ...l,
                  ...patch,
                  limit:
                    patch.limit === undefined ? l.limit : Math.max(0, Math.round(patch.limit))
                }
              : l
          )
        })),
      deleteFreeLimit: (id) =>
        set((s) => ({ freeLimits: s.freeLimits.filter((l) => l.id !== id) })),
      applyActualIncome: (month) => {
        let changed = 0
        set((s) => {
          const recon = incomeReconciliation(s, month)
          const incomes = s.incomes.map((income) => {
            const row = recon.rows.find((r) => r.sourceId === income.id)
            if (!row || row.actual <= 0 || row.actual === income.amount) return income
            changed += 1
            return { ...income, amount: row.actual }
          })
          return { incomes }
        })
        return changed
      },

      rolloverMonth: () => {
        let result: MonthlyRolloverResult = {
          month: '',
          addedIncomes: [],
          addedExpenses: [],
          skippedIncomes: [],
          skippedExpenses: []
        }
        set((s) => {
          const target = nextMonth(s.settings.month)
          const current = s.settings.month
          const sourceAccountFor = (incomeId: string): string | undefined => {
            const op = s.operations.find(
              (o) =>
                o.month === current && o.kind === 'income' && o.sourceId === incomeId
            )
            return op?.toAccountId
          }
          const categoryAccountFor = (category: string): string | undefined => {
            const op = s.operations.find(
              (o) =>
                o.month === current &&
                o.kind === 'expense' &&
                (o.category ?? o.title) === category
            )
            return op?.fromAccountId
          }
          const addedIncomes: string[] = []
          const skippedIncomes: string[] = []
          const addedExpenses: string[] = []
          const skippedExpenses: string[] = []
          const operations = [...s.operations]
          const existingMandatory = new Set(
            s.operations
              .filter(
                (o) =>
                  o.month === target && o.kind === 'expense' && o.mandatory && o.category
              )
              .map((o) => o.category!)
          )

          s.incomes.forEach((income) => {
            if (!income.recurring) return
            const date = `${target}-${String(Math.min(income.day, 28)).padStart(2, '0')}`
            const exists = s.operations.some(
              (o) => o.month === target && o.kind === 'income' && o.sourceId === income.id
            )
            if (exists) {
              skippedIncomes.push(income.title)
              return
            }
            operations.push({
              id: uid('op'),
              kind: 'income',
              date,
              month: target,
              amount: income.amount,
              title: income.title,
              sourceId: income.id,
              toAccountId: sourceAccountFor(income.id) ?? defaultSourceAccountId(s)
            })
            addedIncomes.push(income.title)
          })

          s.expenses.forEach((expense) => {
            if (!expense.mandatory) return
            if (existingMandatory.has(expense.category)) {
              skippedExpenses.push(expense.category)
              return
            }
            operations.push({
              id: uid('op'),
              kind: 'expense',
              date: `${target}-05`,
              month: target,
              amount: expense.plan,
              title: expense.category,
              category: expense.category,
              mandatory: true,
              fromAccountId: categoryAccountFor(expense.category) ?? defaultSourceAccountId(s),
              auto: true
            })
            addedExpenses.push(expense.category)
          })

          result = {
            month: target,
            addedIncomes,
            addedExpenses,
            skippedIncomes,
            skippedExpenses
          }
          return {
            operations,
            settings: { ...s.settings, month: target }
          }
        })
        return result
      },

      importData: (data) => set(normalize(data)),
      resetData: () => set(createSeed()),
      resetEmpty: () => set(createEmpty())
    }),
    {
      name: 'finansy-store',
      version: SCHEMA_VERSION,
      storage: createJSONStorage(() => createAppStorage()),
      migrate: (persisted) => normalize(persisted),
      partialize: (s) => ({
        version: s.version,
        settings: s.settings,
        accounts: s.accounts,
        incomes: s.incomes,
        expenses: s.expenses,
        goals: s.goals,
        operations: s.operations,
        freeLimits: s.freeLimits
      })
    }
  )
)

export function exportJSON(): string {
  const s = useStore.getState()
  const data: AppData = {
    version: SCHEMA_VERSION,
    settings: s.settings,
    accounts: s.accounts,
    incomes: s.incomes,
    expenses: s.expenses,
    goals: s.goals,
    operations: s.operations,
    freeLimits: s.freeLimits
  }
  return JSON.stringify(data, null, 2)
}
