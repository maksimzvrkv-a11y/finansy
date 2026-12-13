import { describe, expect, it } from 'vitest'
import { monthReference, todayISO } from './dates'

describe('todayISO', () => {
  it('берёт локальную дату, а не UTC', () => {
    const local = new Date(2026, 11, 13, 0, 30)
    expect(todayISO(local)).toBe('2026-12-13')
  })

  it('не перескакивает на предыдущий день сразу после полуночи', () => {
    const local = new Date(2026, 0, 1, 0, 5)
    expect(todayISO(local)).toBe('2026-01-01')
  })
})

describe('monthReference', () => {
  it('для текущего месяца возвращает текущий момент', () => {
    const now = new Date(2026, 11, 13, 12, 0)
    expect(monthReference('2026-12', now).getTime()).toBe(now.getTime())
  })

  it('для другого месяца возвращает его начало', () => {
    const now = new Date(2026, 11, 13, 12, 0)
    expect(todayISO(monthReference('2027-06', now))).toBe('2027-06-01')
  })
})
