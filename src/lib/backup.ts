const LAST_BACKUP_KEY = 'finansy-last-backup'
const DAY_MS = 86_400_000

export const BACKUP_INTERVAL_DAYS = 7

export interface BackupStatus {
  last: string | null
  days: number | null
  due: boolean
}

export function backupStatusAt(
  last: string | null,
  now = new Date(),
  intervalDays = BACKUP_INTERVAL_DAYS
): BackupStatus {
  const parsed = last ? new Date(last) : null
  const valid = parsed !== null && !Number.isNaN(parsed.getTime())
  const days = valid
    ? Math.max(0, Math.floor((now.getTime() - parsed.getTime()) / DAY_MS))
    : null

  return {
    last: valid ? last : null,
    days,
    due: days === null || days >= intervalDays
  }
}

export function getLastBackupAt(): string | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage.getItem(LAST_BACKUP_KEY)
  } catch {
    return null
  }
}

export function markBackupDone(now = new Date()): void {
  if (typeof window === 'undefined') return
  try {
    window.localStorage.setItem(LAST_BACKUP_KEY, now.toISOString())
  } catch {
    /* отметка не должна мешать экспорту */
  }
}

export function getBackupStatus(now = new Date()): BackupStatus {
  return backupStatusAt(getLastBackupAt(), now)
}

export function backupAgeLabel(status: BackupStatus): string {
  if (status.last === null) return 'Копий ещё не было'
  if (status.days === 0) return 'сегодня'
  if (status.days === 1) return 'вчера'
  return `${status.days} дн. назад`
}
