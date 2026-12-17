export type Theme = 'light' | 'dark'
export type Accent = 'blue' | 'pink' | 'green' | 'violet' | 'amber'
export type AccountKind = 'накопительный' | 'вклад' | 'текущий' | 'карта'
export type GoalRule = 'cushion' | 'apartment' | 'byDeadline' | 'fixed'
export type InterestMode = 'manual' | 'auto'

export interface Account {
  id: string
  bank: string
  kind: AccountKind
  name: string
  openingBalance?: number
  rate?: number
  termMonths?: number
  endDate?: string
  interestMode?: InterestMode
}

export interface Income {
  id: string
  title: string
  amount: number
  day: number
  date?: string
  recurring: boolean
  month?: string
}

export interface Expense {
  id: string
  category: string
  plan: number
  mandatory: boolean
}

export type OperationKind = 'income' | 'expense' | 'contribution' | 'transfer' | 'correction' | 'interest'

export interface Operation {
  id: string
  kind: OperationKind
  date: string
  month: string
  amount: number
  title: string
  category?: string
  goalId?: string
  accountId?: string
  fromAccountId?: string
  toAccountId?: string
  comment?: string
  mandatory?: boolean
  sourceId?: string
  allocation?: boolean
  auto?: boolean
  unexpected?: boolean
}

export interface Goal {
  id: string
  name: string
  target: number
  openingSaved: number
  deadline?: string
  accountId: string
  priority: number
  rule: GoalRule
  fixedAmount?: number
  cushionMonths?: number
  note?: string
}

export interface FreeLimit {
  id: string
  category: string
  limit: number
}

export interface Settings {
  month: string
  theme: Theme
  accent: Accent
  freeFloorMode: 'percent' | 'amount'
  freeFloorPercent: number
  freeFloorAmount: number
  avgMonths: number
  cushionMultiplier: number
  cushionMinMonths: number
  remindersEnabled: boolean
  reminderDays: number
}

export interface AppData {
  version: number
  settings: Settings
  accounts: Account[]
  incomes: Income[]
  expenses: Expense[]
  goals: Goal[]
  operations: Operation[]
  freeLimits: FreeLimit[]
}

export interface PlanRow {
  key: string
  title: string
  amount: number
  accountLabel: string
  goalLabel: string
  kind: 'mandatory' | 'goal' | 'free' | 'deficit'
  goalId?: string
}

export interface GoalContribution {
  goalId: string
  amount: number
  desired: number
  already: number
  toSend: number
  underfunded: boolean
}

export interface PlanResult {
  month: string
  income: number
  incomeActual: number
  mandatoryPlan: number
  mandatoryFact: number
  mandatoryEffective: number
  contributions: GoalContribution[]
  savingsTotal: number
  free: number
  freeFloor: number
  freeUsed: number
  freeAllocated: number
  freeSpent: number
  freeLeft: number
  unexpectedTotal: number
  deficit: number
  hardDeficit: number
  desiredSavings: number
  rows: PlanRow[]
  sum: number
  cushionTarget: number
  avgExpenses: number
}

export interface ReceiptAllocationRow {
  title: string
  amount: number
  kind: PlanRow['kind']
}

export interface ReceiptAllocation {
  id: string
  title: string
  amount: number
  date?: string
  rows: ReceiptAllocationRow[]
}

export interface AccountBalance {
  account: Account
  opening: number
  inflow: number
  outflow: number
  balance: number
}

export interface AccountReconciliation {
  month: string
  opening: number
  income: number
  expense: number
  transfersIn: number
  transfersOut: number
  transfersNet: number
  computed: number
  accountsTotal: number
  diff: number
  unassignedIncome: number
  unassignedExpense: number
  unassignedTransfer: number
  unassignedCount: number
  ok: boolean
}

export interface FreeLimitUsage {
  id: string
  category: string
  limit: number
  spent: number
  left: number
  pct: number
  status: 'ok' | 'warn' | 'over'
}

export interface PlannedExpense {
  category: string
  plan: number
  fact: number
  remaining: number
}

export interface IncomeReconciliationRow {
  sourceId?: string
  title: string
  plan: number
  actual: number
}

export interface IncomeReconciliation {
  plan: number
  actual: number
  diff: number
  rows: IncomeReconciliationRow[]
  needsAdjustment: boolean
}

export interface Reminder {
  id: string
  kind: 'goal' | 'deposit' | 'contribution'
  title: string
  detail: string
  date?: string
  days?: number
}

export interface MonthlyRolloverResult {
  month: string
  addedIncomes: string[]
  addedExpenses: string[]
  skippedIncomes: string[]
  skippedExpenses: string[]
}
