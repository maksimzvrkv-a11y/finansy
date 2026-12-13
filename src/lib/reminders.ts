import type { AppData, PlanResult, Reminder } from '../types'
import { collectReminders } from './engine'
import { todayISO } from './dates'

const SENT_KEY = 'finansy-reminders-sent'
let showing = false

type SentMap = Record<string, string>

function todayKey(): string {
  return todayISO()
}

function readSent(): SentMap {
  if (typeof window === 'undefined') return {}
  try {
    const raw = window.localStorage.getItem(SENT_KEY)
    if (!raw) return {}
    const parsed = JSON.parse(raw) as SentMap
    const today = todayKey()
    const fresh: SentMap = {}
    Object.entries(parsed).forEach(([key, date]) => {
      if (date === today) fresh[key] = date
    })
    return fresh
  } catch {
    return {}
  }
}

function writeSent(sent: SentMap): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(SENT_KEY, JSON.stringify(sent))
  } catch {
    /* пусто */
  }
}

export function markRemindersSent(reminders: Reminder[]): void {
  const sent = readSent()
  const today = todayKey()
  reminders.forEach((r) => {
    sent[r.id] = today
  })
  writeSent(sent)
}

export function unseenReminders(data: AppData, plan?: PlanResult): Reminder[] {
  const sent = readSent()
  const all = collectReminders(data, plan)
  return all.filter((r) => sent[r.id] !== todayKey())
}

export function notificationSupport(): 'granted' | 'denied' | 'default' | 'unsupported' {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  return Notification.permission
}

export async function requestNotificationPermission(): Promise<
  'granted' | 'denied' | 'default' | 'unsupported'
> {
  if (typeof window === 'undefined' || !('Notification' in window)) return 'unsupported'
  try {
    const permission = await Notification.requestPermission()
    return permission
  } catch {
    return 'unsupported'
  }
}

export async function showLocalNotification(reminder: Reminder): Promise<boolean> {
  if (typeof window === 'undefined' || !('Notification' in window)) return false
  if (Notification.permission !== 'granted') return false

  const options: NotificationOptions = {
    body: reminder.detail,
    tag: reminder.id,
    icon: './icon-192.png'
  }

  try {
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration()
      if (registration) {
        try {
          await registration.showNotification(reminder.title, options)
          return true
        } catch {
          /* попробуем обычное уведомление */
        }
      }
    }
    new Notification(reminder.title, options)
    return true
  } catch {
    return false
  }
}

export async function showDueReminders(data: AppData): Promise<Reminder[]> {
  if (!data.settings.remindersEnabled || showing) return []
  const due = unseenReminders(data)
  if (due.length === 0) return []

  showing = true
  try {
    const shown: Reminder[] = []
    for (const reminder of due) {
      if (await showLocalNotification(reminder)) shown.push(reminder)
    }
    if (shown.length > 0) markRemindersSent(shown)
    return shown
  } finally {
    showing = false
  }
}
