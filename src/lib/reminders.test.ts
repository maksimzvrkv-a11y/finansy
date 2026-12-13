import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createSeed } from '../data/seed'
import { markRemindersSent, unseenReminders } from './reminders'

const storage = new Map<string, string>()

beforeEach(() => {
  storage.clear()
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value)
    }
  })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('напоминания', () => {
  it('не повторяет отправленные напоминания в тот же день', () => {
    const data = createSeed()
    const first = unseenReminders(data)
    expect(first.length).toBeGreaterThan(0)

    markRemindersSent(first)

    expect(unseenReminders(data)).toHaveLength(0)
  })
})
