import { describe, expect, it } from 'vitest'
import { backupAgeLabel, backupStatusAt } from './backup'

const NOW = new Date('2026-12-13T12:00:00.000Z')

describe('резервные копии', () => {
  it('считает копию нужной, если её ещё не было', () => {
    const status = backupStatusAt(null, NOW)
    expect(status).toEqual({ last: null, days: null, due: true })
    expect(backupAgeLabel(status)).toBe('Копий ещё не было')
  })

  it('не напоминает раньше недели', () => {
    const status = backupStatusAt('2026-12-07T12:00:00.000Z', NOW)
    expect(status.days).toBe(6)
    expect(status.due).toBe(false)
    expect(backupAgeLabel(status)).toBe('6 дн. назад')
  })

  it('напоминает через неделю', () => {
    const status = backupStatusAt('2026-12-06T12:00:00.000Z', NOW)
    expect(status.days).toBe(7)
    expect(status.due).toBe(true)
  })

  it('понимает сегодняшнюю и вчерашнюю копию', () => {
    expect(backupAgeLabel(backupStatusAt(NOW.toISOString(), NOW))).toBe('сегодня')
    expect(backupAgeLabel(backupStatusAt('2026-12-12T12:00:00.000Z', NOW))).toBe('вчера')
  })

  it('считает битую дату отсутствием копии', () => {
    const status = backupStatusAt('not-a-date', NOW)
    expect(status.last).toBeNull()
    expect(status.due).toBe(true)
  })
})
