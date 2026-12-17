import type {
  Account,
  AccountBalance,
  AccountReconciliation,
  AppData,
  FreeLimitUsage,
  Goal,
  GoalContribution,
  Income,
  IncomeReconciliation,
  Operation,
  PlanResult,
  PlanRow,
  PlannedExpense,
  ReceiptAllocation,
  Reminder
} from '../types'
import {
  daysUntil,
  formatDate,
  monthKey,
  monthReference,
  monthsToDeadline,
  nextMonth,
  subtractMonths
} from './dates'
import { monthsWord, rub } from './format'

export const DEFAULT_FIXED_CUSHION = 10000
export const STEP = 500

export function ceil500(n: number): number {
  return Math.ceil(n / STEP) * STEP
}

export function getAccount(data: AppData, id: string): Account | undefined {
  return data.accounts.find((a) => a.id === id)
}

export function accountLabel(data: AppData, id: string): string {
  const a = getAccount(data, id)
  if (!a) return 'Счёт не выбран'
  return `${a.bank} · ${a.name}`
}

export function accountBank(data: AppData, id: string): string {
  return getAccount(data, id)?.bank ?? '—'
}

export function accountName(data: AppData, id: string): string {
  return getAccount(data, id)?.name ?? '—'
}

export function accountFullLabel(data: AppData, id?: string): string {
  if (!id) return 'Без счёта'
  const a = getAccount(data, id)
  if (!a) return 'Счёт не найден'
  return `${a.bank} · ${a.name}`
}

export function defaultSourceAccountId(data: AppData): string {
  const preferred = data.accounts.find((a) => a.kind === 'текущий' || a.kind === 'карта')
  return preferred?.id ?? data.accounts[0]?.id ?? ''
}

// ---------- Accounts ----------

export function operationAccounts(
  data: AppData,
  op: Operation
): { from?: string; to?: string } {
  if (op.kind === 'income' || op.kind === 'interest')
    return { to: op.toAccountId ?? op.accountId }
  if (op.kind === 'expense') return { from: op.fromAccountId ?? op.accountId }
  if (op.kind === 'correction') return {}
  const goal = op.goalId ? data.goals.find((g) => g.id === op.goalId) : undefined
  return {
    from: op.fromAccountId ?? op.accountId,
    to: op.toAccountId ?? goal?.accountId
  }
}

export function accountBalances(data: AppData, throughMonth?: string): AccountBalance[] {
  const flows = new Map<string, { inflow: number; outflow: number }>()
  data.accounts.forEach((a) => flows.set(a.id, { inflow: 0, outflow: 0 }))

  data.operations.forEach((op) => {
    if (throughMonth && op.month > throughMonth) return
    const { from, to } = operationAccounts(data, op)
    if (to && flows.has(to)) flows.get(to)!.inflow += op.amount
    if (from && flows.has(from)) flows.get(from)!.outflow += op.amount
  })

  return data.accounts.map((account) => {
    const flow = flows.get(account.id)!
    const opening = account.openingBalance ?? 0
    return {
      account,
      opening,
      inflow: flow.inflow,
      outflow: flow.outflow,
      balance: opening + flow.inflow - flow.outflow
    }
  })
}

export function accountBalance(data: AppData, accountId: string, throughMonth?: string): number {
  return accountBalances(data, throughMonth).find((b) => b.account.id === accountId)?.balance ?? 0
}

export function accountShortfall(
  data: AppData,
  accountId: string,
  amount: number,
  throughMonth?: string
): number {
  if (!accountId || amount <= 0) return 0
  return Math.max(0, amount - accountBalance(data, accountId, throughMonth))
}

export function accountUsage(
  data: AppData,
  accountId: string
): { goals: string[]; operations: number } {
  const goals = data.goals
    .filter((goal) => goal.accountId === accountId)
    .map((goal) => goal.name)
  const operations = data.operations.filter(
    (operation) =>
      operation.accountId === accountId ||
      operation.fromAccountId === accountId ||
      operation.toAccountId === accountId
  ).length
  return { goals, operations }
}

export function accountsTotal(data: AppData, throughMonth?: string): number {
  return accountBalances(data, throughMonth).reduce((s, b) => s + b.balance, 0)
}

// ---------- Interest ----------
// Ставка — годовых. Доход за месяц = баланс на начало месяца × ставка / 100 / 12.

export function accountInterestMode(data: AppData, account: Account): Account['interestMode'] {
  return account.interestMode === 'auto' ? 'auto' : 'manual'
}

export function interestRatePercent(account: Account): number {
  return Math.max(0, account.rate ?? 0)
}

export function monthlyInterest(account: Account, balance: number): number {
  const rate = interestRatePercent(account)
  if (account.kind !== 'вклад' || rate <= 0 || balance <= 0) return 0
  return Math.max(0, Math.round((balance * rate) / 100 / 12))
}

export function balanceBeforeInterest(data: AppData, accountId: string, month: string): number {
  const account = data.accounts.find((a) => a.id === accountId)
  const opening = account?.openingBalance ?? 0
  return (
    opening +
    data.operations.reduce((sum, op) => {
      if (op.month >= month) return sum
      if (op.kind === 'interest') return sum
      const { to, from } = operationAccounts(data, op)
      if (to === accountId) return sum + op.amount
      if (from === accountId) return sum - op.amount
      return sum
    }, 0)
  )
}

export function hasInterestOperation(data: AppData, accountId: string, month: string): boolean {
  return data.operations.some(
    (op) => op.kind === 'interest' && (op.toAccountId ?? op.accountId) === accountId && op.month === month
  )
}

export function interestAccountFirstMonth(data: AppData, accountId: string): string | undefined {
  const months = data.operations
    .filter((op) => {
      if (op.kind === 'interest') return false
      const { to, from } = operationAccounts(data, op)
      return to === accountId || from === accountId
    })
    .map((op) => op.month)
    .sort()
  return months[0]
}

export function interestAccrualMonths(
  data: AppData,
  account: Account,
  throughMonth: string
): string[] {
  if (account.kind !== 'вклад' || interestRatePercent(account) <= 0) return []
  const first = interestAccountFirstMonth(data, account.id) ?? throughMonth
  const endMonth = account.endDate ? account.endDate.slice(0, 7) : undefined
  const months: string[] = []
  let cursor = first
  while (cursor <= throughMonth) {
    if (!endMonth || cursor <= endMonth) months.push(cursor)
    cursor = nextMonthKey(cursor)
  }
  return months.filter((m) => !hasInterestOperation(data, account.id, m))
}

export function estimatedInterest(
  data: AppData,
  account: Account,
  throughMonth: string
): { month: string; amount: number }[] {
  return interestAccrualMonths(data, account, throughMonth).map((month) => ({
    month,
    amount: monthlyInterest(account, balanceBeforeInterest(data, account.id, month))
  }))
}

export function projectedInterest(data: AppData, account: Account, month: string): number {
  if (account.kind !== 'вклад') return 0
  const rate = interestRatePercent(account)
  const balance = accountBalance(data, account.id, month)
  const monthly = monthlyInterest(account, balance)
  if (monthly <= 0) return 0
  if (!account.endDate) return monthly
  const endMonth = account.endDate.slice(0, 7)
  if (endMonth <= month) return 0
  let months = 0
  let cursor = nextMonthKey(month)
  while (cursor <= endMonth) {
    months += 1
    cursor = nextMonthKey(cursor)
  }
  return monthly * months
}

function nextMonthKey(month: string): string {
  const [year, mon] = month.split('-').map(Number)
  const d = new Date(Date.UTC(year, mon, 1))
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}

export function nextMonthKeyOf(currentMonth: string): string {
  return nextMonthKey(currentMonth)
}

export function reconcileAccounts(data: AppData, throughMonth?: string): AccountReconciliation {
  const known = new Set(data.accounts.map((a) => a.id))
  let opening = 0
  let income = 0
  let expense = 0
  let transfersIn = 0
  let transfersOut = 0
  let unassignedIncome = 0
  let unassignedExpense = 0
  let unassignedTransfer = 0
  let unassignedCount = 0

  data.accounts.forEach((a) => {
    opening += a.openingBalance ?? 0
  })

  data.operations.forEach((op) => {
    if (throughMonth && op.month > throughMonth) return
    const { from, to } = operationAccounts(data, op)
    const fromKnown = !!from && known.has(from)
    const toKnown = !!to && known.has(to)

    if (op.kind === 'income' || op.kind === 'interest') {
      if (toKnown) income += op.amount
      else {
        unassignedIncome += op.amount
        unassignedCount += 1
      }
      return
    }
    if (op.kind === 'expense') {
      if (fromKnown) expense += op.amount
      else {
        unassignedExpense += op.amount
        unassignedCount += 1
      }
      return
    }
    if (op.kind === 'correction') return

    if (toKnown) transfersIn += op.amount
    if (fromKnown) transfersOut += op.amount
    if (!fromKnown || !toKnown) {
      unassignedCount += 1
      unassignedTransfer += op.amount
    }
  })

  const transfersNet = transfersIn - transfersOut
  const computed = opening + income - expense + transfersNet
  const total = accountsTotal(data, throughMonth)

  return {
    month: throughMonth ?? '',
    opening,
    income,
    expense,
    transfersIn,
    transfersOut,
    transfersNet,
    computed,
    accountsTotal: total,
    diff: total - computed,
    unassignedIncome,
    unassignedExpense,
    unassignedTransfer,
    unassignedCount,
    ok: unassignedCount === 0 && total === computed
  }
}

// ---------- Income ----------

export function incomeSourcesForMonth(data: AppData, month: string): Income[] {
  return data.incomes.filter((i) => {
    if (i.recurring) return true
    if (i.month) return i.month === month
    if (i.date) return i.date.slice(0, 7) === month
    return false
  })
}

export function incomeForMonth(data: AppData, month: string): number {
  return incomeSourcesForMonth(data, month).reduce((s, i) => s + i.amount, 0)
}

export function operationsForMonth(data: AppData, month: string): Operation[] {
  return data.operations
    .filter((o) => o.month === month)
    .sort((a, b) => (a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)))
}

export function operationsOfKind(
  data: AppData,
  month: string,
  kinds: Operation['kind'][]
): Operation[] {
  return operationsForMonth(data, month).filter((o) => kinds.includes(o.kind))
}

export function actualIncome(data: AppData, month: string): number {
  return operationsOfKind(data, month, ['income']).reduce((s, o) => s + o.amount, 0)
}

function sameTitle(a: string, b: string): boolean {
  return a.trim().toLowerCase() === b.trim().toLowerCase()
}

export function incomeReconciliation(data: AppData, month: string): IncomeReconciliation {
  const sources = incomeSourcesForMonth(data, month)
  const receipts = operationsOfKind(data, month, ['income'])
  const used = new Set<string>()

  const rows: IncomeReconciliation['rows'] = sources.map((source) => {
    const byId = receipts.filter((o) => o.sourceId === source.id)
    const matched = byId.length
      ? byId
      : receipts.filter(
          (o) => !o.sourceId && !used.has(o.id) && sameTitle(o.title, source.title)
        )
    matched.forEach((o) => used.add(o.id))
    return {
      sourceId: source.id,
      title: source.title,
      plan: source.amount,
      actual: matched.reduce((s, o) => s + o.amount, 0)
    }
  })

  const other = receipts.filter((o) => !used.has(o.id))
  if (other.length > 0) {
    rows.push({
      title: 'Прочие поступления',
      plan: 0,
      actual: other.reduce((s, o) => s + o.amount, 0)
    })
  }

  const plan = incomeForMonth(data, month)
  const actual = receipts.reduce((s, o) => s + o.amount, 0)
  return { plan, actual, diff: actual - plan, rows, needsAdjustment: actual > 0 && actual < plan }
}

// ---------- Expenses ----------

export function expenseFactsByCategory(data: AppData, month: string): Map<string, number> {
  const map = new Map<string, number>()
  operationsOfKind(data, month, ['expense']).forEach((o) => {
    if (!o.mandatory) return
    const key = o.category ?? o.title
    map.set(key, (map.get(key) ?? 0) + o.amount)
  })
  return map
}

export function freeExpenses(data: AppData, month: string): Operation[] {
  return operationsOfKind(data, month, ['expense']).filter((o) => !o.mandatory && !o.unexpected)
}

export function unexpectedExpenses(data: AppData, month: string): Operation[] {
  return operationsOfKind(data, month, ['expense']).filter((o) => o.unexpected)
}

export function unexpectedTotalForMonth(data: AppData, month: string): number {
  return unexpectedExpenses(data, month).reduce((s, o) => s + o.amount, 0)
}

export function overPlanAmount(data: AppData, month: string): number {
  const facts = expenseFactsByCategory(data, month)
  const plans = new Map<string, number>()
  data.expenses
    .filter((e) => e.mandatory)
    .forEach((e) => plans.set(e.category, (plans.get(e.category) ?? 0) + e.plan))
  let over = 0
  facts.forEach((fact, category) => {
    const plan = plans.get(category) ?? 0
    if (fact > plan) over += fact - plan
  })
  return over
}

export function plannedExpenseSuggestions(data: AppData, month: string): PlannedExpense[] {
  const facts = expenseFactsByCategory(data, month)
  const plans = new Map<string, number>()
  data.expenses
    .filter((e) => e.mandatory)
    .forEach((e) => plans.set(e.category, (plans.get(e.category) ?? 0) + e.plan))

  return [...plans.entries()]
    .filter(([category, plan]) => plan > 0 && (facts.get(category) ?? 0) === 0)
    .map(([category, plan]) => ({ category, plan, fact: 0, remaining: plan }))
}

export function freeLimitsUsage(data: AppData, month: string): FreeLimitUsage[] {
  const ops = freeExpenses(data, month)
  return data.freeLimits.map((item) => {
    const spent = ops
      .filter((o) => sameTitle(o.category ?? o.title, item.category))
      .reduce((s, o) => s + o.amount, 0)
    const pct = item.limit > 0 ? (spent / item.limit) * 100 : 0
    const status: FreeLimitUsage['status'] =
      spent > item.limit ? 'over' : pct >= 80 ? 'warn' : 'ok'
    return {
      id: item.id,
      category: item.category,
      limit: item.limit,
      spent,
      left: Math.max(0, item.limit - spent),
      pct,
      status
    }
  })
}

export function allocationsForMonth(data: AppData, month: string): Operation[] {
  return operationsOfKind(data, month, ['contribution']).filter((o) => o.allocation)
}

export function freeUsedForMonth(data: AppData, month: string): number {
  const free = freeExpenses(data, month).reduce((s, o) => s + o.amount, 0)
  const unexpected = unexpectedTotalForMonth(data, month)
  const allocated = allocationsForMonth(data, month).reduce((s, o) => s + o.amount, 0)
  return free + unexpected + allocated
}

export function contributedToGoal(data: AppData, month: string, goalId: string): number {
  return operationsForMonth(data, month)
    .filter((o) => (o.kind === 'contribution' || o.kind === 'transfer') && o.goalId === goalId)
    .reduce((s, o) => s + o.amount, 0)
}

export function goalContributions(data: AppData, goalId: string, throughMonth?: string) {
  const cutoff = throughMonth ?? monthKey()
  return data.operations.filter(
    (o) =>
      (o.kind === 'contribution' || o.kind === 'transfer' || o.kind === 'correction') &&
      o.goalId === goalId &&
      o.month <= cutoff
  )
}

export function goalSaved(data: AppData, goal: Goal, throughMonth?: string): number {
  const delta = goalContributions(data, goal.id, throughMonth).reduce((s, o) => s + o.amount, 0)
  return goal.openingSaved + delta
}

export function goalSavedAt(data: AppData, goal: Goal, month: string): number {
  return goalSaved(data, goal, month)
}

export function goalSavedBefore(data: AppData, goal: Goal, month: string): number {
  const delta = data.operations
    .filter(
      (o) =>
        (o.kind === 'contribution' || o.kind === 'transfer' || o.kind === 'correction') &&
        o.goalId === goal.id &&
        o.month < month
    )
    .reduce((s, o) => s + o.amount, 0)
  return goal.openingSaved + delta
}

// ---------- Goal forecast ----------
// Индикативный прогноз: сколько месяцев нужно, чтобы достичь цели при
// ежемесячном взносе и капитализации процентов по вкладу.

export interface GoalForecast {
  remaining: number
  contribution: number
  rate: number
  months: number | null
  achieved: boolean
  finished: boolean
  reachedAt: string | null
}

function forecastMonths(
  initial: number,
  contribution: number,
  rate: number,
  target: number,
  maxMonths = 1200
): number | null {
  let balance = Math.max(0, initial)
  if (balance >= target) return 0
  if (contribution <= 0 && rate <= 0) return null
  for (let m = 1; m <= maxMonths; m++) {
    if (rate > 0) balance += Math.round((balance * rate) / 100 / 12)
    balance += contribution
    if (balance >= target) return m
  }
  return null
}

function forecastMonthKey(month: string, months: number | null): string | null {
  if (months == null) return null
  let key = month
  for (let i = 0; i < months; i++) key = nextMonth(key)
  return key
}

export function goalForecast(
  data: AppData,
  goal: Goal,
  throughMonth?: string
): GoalForecast {
  const reference = throughMonth ?? monthKey()
  const target = goalTarget(data, goal)
  const current = goalSaved(data, goal, reference)
  const account = getAccount(data, goal.accountId)
  const rate = account?.kind === 'вклад' ? interestRatePercent(account) : 0
  const c = desiredContribution(data, goal, reference)
  const contribution = target - current > 0 ? c : 0

  if (target - current <= 0) {
    return {
      remaining: Math.max(0, target - current),
      contribution,
      rate,
      months: 0,
      achieved: true,
      finished: false,
      reachedAt: reference
    }
  }

  const months = forecastMonths(current, contribution, rate, target)
  return {
    remaining: Math.max(0, target - current),
    contribution,
    rate,
    months,
    achieved: false,
    finished: months === null,
    reachedAt: forecastMonthKey(reference, months)
  }
}

// ---------- Goals ----------

export function avgExpenses(data: AppData): number {
  const months = Math.max(1, data.settings.avgMonths)
  const keys = Array.from({ length: months }, (_, i) => subtractMonths(data.settings.month, i + 1))
  const totals = keys
    .map((m) => operationsOfKind(data, m, ['expense']).reduce((s, o) => s + o.amount, 0))
    .filter((v) => v > 0)
  if (totals.length === 0) {
    return data.expenses.filter((e) => e.mandatory).reduce((s, e) => s + e.plan, 0)
  }
  return Math.round(totals.reduce((a, b) => a + b, 0) / totals.length)
}

export function cushionTarget(data: AppData): number {
  const mult = Math.max(data.settings.cushionMinMonths, data.settings.cushionMultiplier)
  return Math.round(avgExpenses(data) * mult)
}

export function goalTarget(data: AppData, goal: Goal): number {
  return goal.rule === 'cushion' ? cushionTarget(data) : goal.target
}

export function monthsForGoal(goal: Goal): number {
  if (!goal.deadline) return 0
  return monthsToDeadline(new Date(), goal.deadline)
}

function contributionForSaved(
  data: AppData,
  goal: Goal,
  saved: number,
  reference: Date
): number {
  const target = goalTarget(data, goal)
  const remaining = Math.max(0, target - saved)
  if (remaining === 0) return 0

  if (goal.rule === 'cushion') {
    return Math.min(goal.fixedAmount ?? DEFAULT_FIXED_CUSHION, remaining)
  }
  if (goal.rule === 'apartment' || goal.rule === 'fixed') {
    return Math.min(goal.fixedAmount ?? 0, remaining)
  }
  if (goal.rule === 'byDeadline') {
    if (!goal.deadline) return Math.min(goal.fixedAmount ?? 0, remaining)
    const months = Math.max(1, monthsToDeadline(reference, goal.deadline))
    return Math.min(ceil500(remaining / months), remaining)
  }
  return 0
}

export function desiredContribution(
  data: AppData,
  goal: Goal,
  throughMonth?: string,
  referenceMonth: string = data.settings.month
): number {
  const cutoff = throughMonth ?? referenceMonth
  return contributionForSaved(
    data,
    goal,
    goalSaved(data, goal, cutoff),
    monthReference(referenceMonth)
  )
}

export function desiredContributionAtStart(data: AppData, goal: Goal, month: string): number {
  return contributionForSaved(
    data,
    goal,
    goalSavedBefore(data, goal, month),
    monthReference(month)
  )
}

export function goalRuleLabel(goal: Goal): string {
  switch (goal.rule) {
    case 'cushion':
      return 'Подушка: по средним расходам'
    case 'apartment':
      return 'Фиксированный взнос'
    case 'byDeadline':
      return 'Расчёт под дату'
    case 'fixed':
      return 'Фиксированный взнос'
  }
}

export function goalTargetLabel(data: AppData, goal: Goal): string {
  if (goal.rule === 'cushion') {
    const mult = Math.max(data.settings.cushionMinMonths, data.settings.cushionMultiplier)
    return `${mult} ${monthsWord(mult)} расходов`
  }
  if (goal.rule === 'apartment') return 'долгосрок'
  if (goal.deadline) return `${rub(goalTarget(data, goal))} к ${formatDate(goal.deadline)}`
  return 'без срока'
}

// ---------- Core plan ----------

export function computePlan(data: AppData, month: string): PlanResult {
  const income = incomeForMonth(data, month)
  const actual = actualIncome(data, month)

  const mandatoryItems = data.expenses.filter((e) => e.mandatory)
  const mandatoryPlan = mandatoryItems.reduce((s, e) => s + e.plan, 0)
  const factMap = expenseFactsByCategory(data, month)
  const planMap = new Map<string, number>()
  mandatoryItems.forEach((e) => planMap.set(e.category, (planMap.get(e.category) ?? 0) + e.plan))

  const categories = new Set<string>([...planMap.keys(), ...factMap.keys()])
  let mandatoryEffective = 0
  let mandatoryFact = 0
  categories.forEach((cat) => {
    const plan = planMap.get(cat) ?? 0
    const fact = factMap.get(cat) ?? 0
    mandatoryEffective += Math.max(plan, fact)
    mandatoryFact += fact
  })

  const floor =
    data.settings.freeFloorMode === 'percent'
      ? Math.round((income * data.settings.freeFloorPercent) / 100)
      : data.settings.freeFloorAmount

  const ordered = [...data.goals].sort((a, b) => a.priority - b.priority)
  const available = income - mandatoryEffective
  let remaining = Math.max(0, available - floor)

  const contributions: GoalContribution[] = ordered.map((goal) => {
    const desired = desiredContributionAtStart(data, goal, month)
    const amount = Math.min(desired, Math.max(0, remaining))
    remaining -= amount
    const already = contributedToGoal(data, month, goal.id)
    const toSend = Math.max(0, amount - already)
    return { goalId: goal.id, amount, desired, already, toSend, underfunded: amount < desired }
  })

  const savingsTotal = contributions.reduce((s, c) => s + c.amount, 0)
  const desiredSavings = contributions.reduce((s, c) => s + c.desired, 0)
  const deficit = Math.max(0, desiredSavings - savingsTotal)
  const hardDeficit = Math.max(0, mandatoryEffective - income)
  const free = hardDeficit > 0 ? 0 : income - mandatoryEffective - savingsTotal
  const unexpectedTotal = unexpectedTotalForMonth(data, month)
  const freeAllocated = allocationsForMonth(data, month).reduce((s, o) => s + o.amount, 0)
  const freeSpent = freeExpenses(data, month).reduce((s, o) => s + o.amount, 0)
  const freeUsed = freeSpent + unexpectedTotal + freeAllocated
  const freeLeft = Math.max(0, free - freeUsed)

  const rows: PlanRow[] = []
  rows.push({
    key: 'mandatory',
    title: 'Обязательные расходы',
    amount: mandatoryEffective,
    accountLabel: 'расходы в течение месяца',
    goalLabel:
      [...categories].join(', ') ||
      mandatoryItems.map((e) => e.category).join(', ') ||
      'нет статей',
    kind: 'mandatory'
  })

  ordered.forEach((goal) => {
    const c = contributions.find((x) => x.goalId === goal.id)!
    if (c.amount <= 0 && c.desired <= 0) return
    rows.push({
      key: `goal-${goal.id}`,
      title: goal.name,
      amount: c.amount,
      accountLabel: accountLabel(data, goal.accountId),
      goalLabel: goalTargetLabel(data, goal),
      kind: 'goal',
      goalId: goal.id
    })
  })

  rows.push({
    key: 'free',
    title: 'Свободные траты',
    amount: free,
    accountLabel: '—',
    goalLabel: 'личные траты',
    kind: 'free'
  })

  if (hardDeficit > 0) {
    rows.push({
      key: 'deficit',
      title: 'Дефицит',
      amount: income - mandatoryEffective,
      accountLabel: '—',
      goalLabel: 'доход меньше обязательных',
      kind: 'deficit'
    })
  }

  const sum = rows.reduce((s, r) => s + r.amount, 0)

  return {
    month,
    income,
    incomeActual: actual,
    mandatoryPlan,
    mandatoryFact,
    mandatoryEffective,
    contributions,
    savingsTotal,
    free,
    freeFloor: floor,
    freeUsed,
    freeAllocated,
    freeSpent,
    freeLeft,
    unexpectedTotal,
    deficit,
    hardDeficit,
    desiredSavings,
    rows,
    sum,
    cushionTarget: cushionTarget(data),
    avgExpenses: avgExpenses(data)
  }
}

// ---------- Receipts ----------

export function receiptAllocations(data: AppData, plan: PlanResult): ReceiptAllocation[] {
  const month = plan.month
  const receipts = operationsOfKind(data, month, ['income'])
  const sourceList: { id: string; title: string; amount: number; date?: string }[] =
    receipts.length > 0
      ? receipts.map((o) => ({ id: o.id, title: o.title, amount: o.amount, date: o.date }))
      : incomeSourcesForMonth(data, month).map((i) => ({
          id: i.id,
          title: i.title,
          amount: i.amount,
          date: i.date ?? `${month}-${String(i.day).padStart(2, '0')}`
        }))

  const rows = plan.rows.filter((r) => r.kind !== 'deficit')
  if (plan.income <= 0 || rows.length === 0) return []

  return sourceList.map((r) => {
    let used = 0
    const allocation = rows.map((row, i) => {
      if (i === rows.length - 1) {
        return { title: row.title, amount: Math.max(0, r.amount - used), kind: row.kind }
      }
      const value = Math.floor((row.amount * r.amount) / plan.income)
      used += value
      return { title: row.title, amount: value, kind: row.kind }
    })
    return { id: r.id, title: r.title, amount: r.amount, date: r.date, rows: allocation }
  })
}

// ---------- Transfers ----------

export function transfers(data: AppData, plan: PlanResult) {
  return plan.contributions
    .filter((c) => c.toSend > 0)
    .map((c) => {
      const goal = data.goals.find((g) => g.id === c.goalId)!
      return {
        goalId: goal.id,
        goal: goal.name,
        bank: accountBank(data, goal.accountId),
        account: accountName(data, goal.accountId),
        accountType: getAccount(data, goal.accountId)?.kind ?? '',
        toAccountId: goal.accountId,
        fromAccountId: defaultSourceAccountId(data),
        amount: c.toSend,
        planned: c.amount,
        already: c.already,
        comment:
          goal.rule === 'cushion'
            ? 'Пополнение подушки'
            : goal.rule === 'apartment'
              ? 'Вклад, долгосрок'
              : goal.deadline
                ? `К ${formatDate(goal.deadline)}`
                : 'Пополнение цели'
      }
    })
}

// ---------- Travel ----------

export interface TravelStats {
  goal: Goal
  target: number
  saved: number
  remaining: number
  days: number
  months: number
  perDay: number
  contribution: number
  planned: number
  forecast: number
  gap: number
  gapPct: number
  status: 'green' | 'yellow' | 'red'
  overdue: boolean
  message: string
}

export function travelStats(
  data: AppData,
  goal: Goal,
  reference: Date = new Date(),
  planned?: number
): TravelStats {
  const target = goal.target
  const month = monthKey(reference)
  const saved = goalSaved(data, goal, month)
  const remaining = Math.max(0, target - saved)
  const days = goal.deadline ? Math.max(0, daysUntil(goal.deadline, reference)) : 0
  const months = goal.deadline ? monthsToDeadline(reference, goal.deadline) : 0
  const perDay = days > 0 ? remaining / days : remaining
  const contribution =
    goal.deadline && saved < target
      ? Math.min(ceil500(remaining / Math.max(1, months)), remaining)
      : 0
  const plannedContribution = Math.max(0, planned ?? contribution)
  const already = contributedToGoal(data, month, goal.id)
  const forecast = saved + Math.max(0, plannedContribution * months - already)
  const gap = Math.max(0, target - forecast)
  const gapPct = target > 0 ? (gap / target) * 100 : 0
  const overdue = days <= 0 && remaining > 0
  let status: 'green' | 'yellow' | 'red' = 'green'
  if (overdue || gapPct > 10) status = 'red'
  else if (gapPct > 0) status = 'yellow'

  let message = 'При текущем темпе успеваете'
  if (overdue) message = 'Срок прошёл, цель не закрыта'
  else if (plannedContribution <= 0 && remaining > 0) message = 'Цель не финансируется в плане'
  else if (status === 'yellow') message = 'Небольшой разрыв, успеть можно'
  else if (status === 'red') message = 'При текущем темпе не успеваете'

  return {
    goal,
    target,
    saved,
    remaining,
    days,
    months,
    perDay,
    contribution,
    planned: plannedContribution,
    forecast,
    gap,
    gapPct,
    status,
    overdue,
    message
  }
}

export function isTravelGoal(goal: Goal): boolean {
  return goal.id === 'goal-travel' || /путеш|отпуск|поездк|travel/i.test(goal.name)
}

export function goalProgressPct(saved: number, target: number): number {
  if (target <= 0) return 0
  return Math.min(100, Math.max(0, (saved / target) * 100))
}

export function copyRowsText(plan: PlanResult): string {
  const lines = plan.rows
    .filter((r) => r.kind !== 'deficit')
    .map((r) => `${r.title}: ${rub(r.amount)} — ${r.accountLabel}`)
  lines.push(`Итого: ${rub(plan.income)}`)
  return lines.join('\n')
}

export const OPERATION_LABEL: Record<Operation['kind'], string> = {
  income: 'Доход',
  expense: 'Расход',
  contribution: 'Взнос',
  transfer: 'Перевод',
  correction: 'Корректировка',
  interest: 'Проценты'
}

// ---------- Reminders ----------

export function collectReminders(
  data: AppData,
  plan: PlanResult = computePlan(data, data.settings.month)
): Reminder[] {
  const within = Math.max(1, data.settings.reminderDays)
  const list: Reminder[] = []

  data.goals.forEach((goal) => {
    if (!goal.deadline) return
    const target = goalTarget(data, goal)
    const saved = goalSaved(data, goal)
    if (saved >= target) return
    const days = daysUntil(goal.deadline)
    const missing = Math.max(0, target - saved)
    if (days < 0) {
      list.push({
        id: `goal-late-${goal.id}`,
        kind: 'goal',
        title: `Просрочен дедлайн: ${goal.name}`,
        detail: `Срок ${formatDate(goal.deadline)} прошёл, не хватает ${rub(missing)}.`,
        date: goal.deadline,
        days
      })
    } else if (days <= within) {
      list.push({
        id: `goal-soon-${goal.id}`,
        kind: 'goal',
        title: `Дедлайн цели через ${days} дн.: ${goal.name}`,
        detail: `Нужно ещё ${rub(missing)} к ${formatDate(goal.deadline)}.`,
        date: goal.deadline,
        days
      })
    }
  })

  data.accounts.forEach((account) => {
    if (account.kind !== 'вклад' || !account.endDate) return
    const days = daysUntil(account.endDate)
    if (days < 0 || days > within) return
    list.push({
      id: `deposit-${account.id}`,
      kind: 'deposit',
      title: `Вклад в ${account.bank} заканчивается через ${days} дн.`,
      detail: `${account.name}${account.rate ? ` · ${account.rate}%` : ''}. Решите, куда перевести деньги.`,
      date: account.endDate,
      days
    })
  })

  const pending = plan.contributions.filter((c) => c.toSend > 0)
  if (pending.length > 0) {
    const total = pending.reduce((s, c) => s + c.toSend, 0)
    list.push({
      id: `contribution-${plan.month}`,
      kind: 'contribution',
      title: `Осталось перевести взносы: ${rub(total)}`,
      detail: `По плану распределения за ${plan.month}.`,
      days: 0
    })
  }

  return list
}
