import type { AppData, Operation } from '../types'
import { accountFullLabel, OPERATION_LABEL } from './engine'
import { todayISO } from './dates'

const HEADER = [
  'Дата',
  'Месяц',
  'Тип',
  'Статья',
  'Сумма',
  'Со счёта',
  'На счёт',
  'Цель',
  'Источник',
  'Комментарий',
  'Автоматически'
]

function escapeCell(value: string | number): string {
  const text = String(value)
  if (/[";\n\r]/.test(text)) return `"${text.replace(/"/g, '""')}"`
  return text
}

function accountsFor(data: AppData, op: Operation): { from: string; to: string } {
  const fromId =
    op.kind === 'expense'
      ? op.fromAccountId ?? op.accountId
      : op.kind === 'income'
        ? undefined
        : op.fromAccountId
  const goal = op.goalId ? data.goals.find((g) => g.id === op.goalId) : undefined
  const toId =
    op.kind === 'income'
      ? op.toAccountId ?? op.accountId
      : op.kind === 'expense'
        ? undefined
        : op.toAccountId ?? goal?.accountId
  return {
    from: fromId ? accountFullLabel(data, fromId) : '',
    to: toId ? accountFullLabel(data, toId) : ''
  }
}

export function operationsToCSV(data: AppData, operations: Operation[] = data.operations): string {
  const sorted = [...operations].sort((a, b) =>
    a.date === b.date ? a.id.localeCompare(b.id) : a.date.localeCompare(b.date)
  )

  const lines = [HEADER.join(';')]

  sorted.forEach((op) => {
    const accounts = accountsFor(data, op)
    const goal = op.goalId ? data.goals.find((g) => g.id === op.goalId) : undefined
    const source = op.sourceId ? data.incomes.find((i) => i.id === op.sourceId) : undefined
    lines.push(
      [
        op.date,
        op.month,
        OPERATION_LABEL[op.kind],
        op.category ?? op.title,
        op.amount,
        accounts.from,
        accounts.to,
        goal?.name ?? '',
        source?.title ?? '',
        op.comment ?? '',
        op.auto ? 'да' : ''
      ]
        .map(escapeCell)
        .join(';')
    )
  })

  return `\uFEFF${lines.join('\r\n')}\r\n`
}

export function csvFileName(prefix = 'operacii'): string {
  return `finansy-${prefix}-${todayISO()}.csv`
}
