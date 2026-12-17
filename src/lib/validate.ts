import { isValid, parseISO } from 'date-fns'
import { z } from 'zod'
import type { AppData } from '../types'
import { SCHEMA_VERSION } from '../data/seed'

export interface ImportIssue {
  path: string
  message: string
}

export type ImportResult =
  | { ok: true; data: AppData }
  | { ok: false; issues: ImportIssue[] }

const money = z.number().finite()
const nonNegative = money.min(0)
const dateString = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => isValid(parseISO(value)), { message: 'несуществующая дата' })
const monthString = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/)

const accountSchema = z
  .object({
    id: z.string().min(1),
    bank: z.string().min(1),
    kind: z.enum(['накопительный', 'вклад', 'текущий', 'карта']),
    name: z.string().min(1),
    openingBalance: money.optional(),
    rate: money.optional(),
    termMonths: money.optional(),
    endDate: dateString.optional(),
    interestMode: z.enum(['manual', 'auto']).optional()
  })
  .passthrough()

const incomeSchema = z
  .object({
    id: z.string().min(1),
    title: z.string().min(1),
    amount: nonNegative,
    day: z.number().int().min(1).max(31),
    date: dateString.optional(),
    recurring: z.boolean(),
    month: monthString.optional()
  })
  .passthrough()
  .superRefine((value, ctx) => {
    if (!value.recurring && value.date && value.month && value.month !== value.date.slice(0, 7)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['month'],
        message: 'не совпадает с датой'
      })
    }
  })

const expenseSchema = z
  .object({
    id: z.string().min(1),
    category: z.string().min(1),
    plan: nonNegative,
    mandatory: z.boolean()
  })
  .passthrough()

const goalSchema = z
  .object({
    id: z.string().min(1),
    name: z.string().min(1),
    target: nonNegative,
    openingSaved: money.optional(),
    saved: money.optional(),
    deadline: dateString.optional(),
    accountId: z.string().min(1),
    priority: money,
    rule: z.enum(['cushion', 'apartment', 'byDeadline', 'fixed']),
    fixedAmount: nonNegative.optional(),
    cushionMonths: nonNegative.optional(),
    note: z.string().optional()
  })
  .passthrough()

const operationSchema = z
  .object({
    id: z.string().min(1),
    kind: z.enum(['income', 'expense', 'contribution', 'transfer', 'correction', 'interest']),
    date: dateString,
    month: monthString,
    amount: money,
    title: z.string(),
    category: z.string().optional(),
    goalId: z.string().optional(),
    accountId: z.string().optional(),
    fromAccountId: z.string().optional(),
    toAccountId: z.string().optional(),
    comment: z.string().optional(),
    mandatory: z.boolean().optional(),
    sourceId: z.string().optional(),
    allocation: z.boolean().optional(),
    auto: z.boolean().optional(),
    unexpected: z.boolean().optional()
  })
  .passthrough()
  .superRefine((value, ctx) => {
    if (value.kind !== 'correction' && value.amount < 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['amount'],
        message: 'сумма не может быть отрицательной'
      })
    }
    if (value.month !== value.date.slice(0, 7)) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ['month'],
        message: 'не совпадает с датой'
      })
    }
  })

const freeLimitSchema = z
  .object({
    id: z.string().min(1),
    category: z.string().min(1),
    limit: nonNegative
  })
  .passthrough()

const settingsSchema = z
  .object({
    month: monthString,
    theme: z.enum(['light', 'dark']),
    accent: z.enum(['blue', 'pink', 'green', 'violet', 'amber']),
    freeFloorMode: z.enum(['percent', 'amount']),
    freeFloorPercent: money.min(0).max(100),
    freeFloorAmount: nonNegative,
    avgMonths: nonNegative,
    cushionMultiplier: nonNegative,
    cushionMinMonths: nonNegative,
    remindersEnabled: z.boolean(),
    reminderDays: nonNegative
  })
  .partial()
  .passthrough()

export const appDataSchema = z
  .object({
    version: money.optional(),
    settings: settingsSchema.optional(),
    accounts: z.array(accountSchema).optional(),
    incomes: z.array(incomeSchema).optional(),
    expenses: z.array(expenseSchema).optional(),
    goals: z.array(goalSchema).optional(),
    operations: z.array(operationSchema).optional(),
    freeLimits: z.array(freeLimitSchema).optional()
  })
  .passthrough()
  .refine(
    (value) =>
      ['settings', 'accounts', 'incomes', 'expenses', 'goals', 'operations', 'freeLimits'].some(
        (key) => key in value
      ),
    { message: 'в файле нет данных приложения' }
  )

const labels: Record<string, string> = {
  settings: 'настройки',
  accounts: 'счета',
  incomes: 'источники дохода',
  expenses: 'планы расходов',
  goals: 'цели',
  operations: 'операции',
  freeLimits: 'лимиты',
  version: 'версия',
  month: 'месяц',
  theme: 'тема',
  accent: 'акцент',
  id: 'идентификатор',
  bank: 'банк',
  kind: 'тип',
  name: 'название',
  title: 'название',
  amount: 'сумма',
  day: 'день',
  date: 'дата',
  recurring: 'повторение',
  category: 'категория',
  plan: 'план',
  mandatory: 'обязательность',
  target: 'цель',
  openingSaved: 'начальное накопление',
  saved: 'накоплено',
  accountId: 'счёт',
  priority: 'приоритет',
  rule: 'правило',
  deadline: 'дедлайн',
  limit: 'лимит',
  openingBalance: 'начальный остаток'
}

const typeNames: Record<string, string> = {
  string: 'строка',
  number: 'число',
  boolean: 'логическое значение',
  object: 'объект',
  array: 'массив'
}

function pathLabel(path: (string | number)[]): string {
  if (path.length === 0) return 'корень'
  return path
    .map((part) => {
      if (typeof part === 'number') return `№${part + 1}`
      return labels[part] ?? part
    })
    .join(' → ')
}

function issueMessage(issue: z.ZodIssue): string {
  switch (issue.code) {
    case z.ZodIssueCode.invalid_type:
      return `ожидается ${typeNames[issue.expected] ?? String(issue.expected)}`
    case z.ZodIssueCode.invalid_enum_value:
      return `недопустимое значение; допустимо: ${issue.options.join(', ')}`
    case z.ZodIssueCode.invalid_string:
      return 'неверный формат'
    case z.ZodIssueCode.too_small:
      return `значение слишком маленькое (минимум ${issue.minimum})`
    case z.ZodIssueCode.too_big:
      return `значение слишком большое (максимум ${issue.maximum})`
    default:
      return issue.message || 'некорректное значение'
  }
}

function duplicateIssues(data: unknown): ImportIssue[] {
  const issues: ImportIssue[] = []

  const check = (value: unknown, field: string, path: string) => {
    if (!Array.isArray(value)) return
    const seen = new Map<string, number>()
    value.forEach((item, index) => {
      if (!item || typeof item !== 'object') return
      const id = (item as Record<string, unknown>)[field]
      if (typeof id !== 'string' || !id) return
      const first = seen.get(id)
      if (first === undefined) {
        seen.set(id, index)
        return
      }
      issues.push({
        path: `${path} → №${index + 1} → идентификатор`,
        message: `повторяется значение «${id}» (впервые в №${first + 1})`
      })
    })
  }

  check((data as { accounts?: unknown }).accounts, 'id', 'счета')
  check((data as { incomes?: unknown }).incomes, 'id', 'источники дохода')
  check((data as { expenses?: unknown }).expenses, 'id', 'планы расходов')
  check((data as { goals?: unknown }).goals, 'id', 'цели')
  check((data as { operations?: unknown }).operations, 'id', 'операции')
  check((data as { freeLimits?: unknown }).freeLimits, 'id', 'лимиты')

  return issues.slice(0, 12)
}

function idSet(value: unknown): Set<string> {
  return new Set(
    (Array.isArray(value) ? value : [])
      .map((item) =>
        item && typeof item === 'object' ? (item as Record<string, unknown>).id : undefined
      )
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
  )
}

function referenceIssues(data: unknown): ImportIssue[] {
  const accountIds = idSet((data as { accounts?: unknown }).accounts)
  const goalIds = idSet((data as { goals?: unknown }).goals)
  const incomeIds = idSet((data as { incomes?: unknown }).incomes)

  const issues: ImportIssue[] = []

  const goals = (data as { goals?: unknown }).goals
  if (Array.isArray(goals)) {
    goals.forEach((goal, index) => {
      if (!goal || typeof goal !== 'object') return
      const accountId = (goal as Record<string, unknown>).accountId
      if (typeof accountId === 'string' && accountId && !accountIds.has(accountId)) {
        issues.push({
          path: `цели → №${index + 1} → счёт`,
          message: `счёт «${accountId}» не найден`
        })
      }
    })
  }

  const operations = (data as { operations?: unknown }).operations
  if (Array.isArray(operations)) {
    operations.forEach((operation, index) => {
      if (!operation || typeof operation !== 'object') return
      const record = operation as Record<string, unknown>
      for (const [field, label] of [
        ['accountId', 'счёт'],
        ['fromAccountId', 'счёт списания'],
        ['toAccountId', 'счёт зачисления']
      ] as const) {
        const accountId = record[field]
        if (typeof accountId === 'string' && accountId && !accountIds.has(accountId)) {
          issues.push({
            path: `операции → №${index + 1} → ${label}`,
            message: `счёт «${accountId}» не найден`
          })
        }
      }
      const goalId = record.goalId
      if (typeof goalId === 'string' && goalId && !goalIds.has(goalId)) {
        issues.push({
          path: `операции → №${index + 1} → цель`,
          message: `цель «${goalId}» не найдена`
        })
      }
      const sourceId = record.sourceId
      if (typeof sourceId === 'string' && sourceId && !incomeIds.has(sourceId)) {
        issues.push({
          path: `операции → №${index + 1} → источник`,
          message: `источник «${sourceId}» не найден`
        })
      }
    })
  }

  return issues.slice(0, 12)
}

export function validateImport(input: unknown): ImportResult {
  if (input === null || typeof input !== 'object' || Array.isArray(input)) {
    return { ok: false, issues: [{ path: 'корень', message: 'ожидается объект с данными приложения' }] }
  }

  const parsed = appDataSchema.safeParse(input)
  if (!parsed.success) {
    return {
      ok: false,
      issues: parsed.error.issues.slice(0, 12).map((issue) => ({
        path: pathLabel(issue.path as (string | number)[]),
        message: issueMessage(issue)
      }))
    }
  }

  const version = (input as { version?: unknown }).version
  if (typeof version === 'number' && version > SCHEMA_VERSION) {
    return {
      ok: false,
      issues: [
        {
          path: 'версия',
          message: `файл создан в версии ${version}, приложение поддерживает ${SCHEMA_VERSION}. Обновите приложение.`
        }
      ]
    }
  }

  const duplicates = duplicateIssues(parsed.data)
  if (duplicates.length > 0) {
    return { ok: false, issues: duplicates }
  }

  const references = referenceIssues(parsed.data)
  if (references.length > 0) {
    return { ok: false, issues: references }
  }

  return { ok: true, data: parsed.data as AppData }
}

export function parseImportText(text: string): { ok: true; value: unknown } | { ok: false; issues: ImportIssue[] } {
  if (text.trim().length === 0) {
    return { ok: false, issues: [{ path: 'файл', message: 'файл пустой' }] }
  }
  try {
    return { ok: true, value: JSON.parse(text) }
  } catch (error) {
    const detail = error instanceof Error ? error.message : 'неизвестная ошибка'
    return {
      ok: false,
      issues: [{ path: 'файл', message: `некорректный JSON — ${detail}` }]
    }
  }
}

export function readImportFile(text: string): ImportResult {
  const parsed = parseImportText(text)
  if (!parsed.ok) return { ok: false, issues: parsed.issues }
  return validateImport(parsed.value)
}
