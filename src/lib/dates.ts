import {
  addMonths,
  differenceInCalendarDays,
  differenceInCalendarMonths,
  differenceInMonths,
  format,
  isAfter,
  parseISO,
  startOfMonth
} from 'date-fns'
import { ru } from 'date-fns/locale'

export const TODAY = new Date()

export function monthKey(d: Date = new Date()): string {
  return format(d, 'yyyy-MM')
}

export function todayISO(d: Date = new Date()): string {
  return format(d, 'yyyy-MM-dd')
}

export function monthStart(key: string): Date {
  return parseISO(`${key}-01`)
}

export function monthReference(key: string, now: Date = new Date()): Date {
  return key === monthKey(now) ? now : monthStart(key)
}

export function monthLabel(key: string): string {
  const d = parseISO(`${key}-01`)
  return format(d, 'LLLL yyyy', { locale: ru })
}

export function monthLabelShort(key: string): string {
  const d = parseISO(`${key}-01`)
  return format(d, 'LLL yy', { locale: ru })
}

export function monthsBetween(from: Date, to: Date): number {
  return differenceInCalendarMonths(to, from)
}

export function monthsToDeadline(today: Date, deadline: string): number {
  const d = parseISO(deadline)
  const diff = differenceInMonths(d, today)
  return Math.max(1, diff + 1)
}

export function daysUntil(deadline: string, from: Date = new Date()): number {
  return differenceInCalendarDays(parseISO(deadline), from)
}

export function isOverdue(deadline?: string, from: Date = new Date()): boolean {
  if (!deadline) return false
  return isAfter(from, parseISO(deadline)) && differenceInCalendarDays(parseISO(deadline), from) < 0
}

export function formatDate(iso?: string): string {
  if (!iso) return '—'
  try {
    return format(parseISO(iso), 'd MMMM yyyy', { locale: ru })
  } catch {
    return '—'
  }
}

export function formatDayMonth(iso?: string): string {
  if (!iso) return '—'
  try {
    return format(parseISO(iso), 'd MMM', { locale: ru })
  } catch {
    return '—'
  }
}

export function nextMonth(key: string): string {
  return monthKey(addMonths(parseISO(`${key}-01`), 1))
}

export function prevMonth(key: string): string {
  return monthKey(addMonths(parseISO(`${key}-01`), -1))
}

export function prevMonths(key: string, count: number): string[] {
  const base = startOfMonth(parseISO(`${key}-01`))
  return Array.from({ length: count }, (_, i) => monthKey(addMonths(base, -(i + 1))))
}

export function subtractMonths(key: string, count: number): string {
  return monthKey(addMonths(parseISO(`${key}-01`), -count))
}
