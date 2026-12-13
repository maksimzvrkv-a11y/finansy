import { useEffect, useRef, useState, type ReactNode } from 'react'
import { normalize, useStore, exportJSON } from '../store/useStore'
import {
  accountBalances,
  accountLabel,
  accountUsage,
  collectReminders,
  computePlan,
  cushionTarget,
  DEFAULT_FIXED_CUSHION,
  goalSaved,
  goalTarget
} from '../lib/engine'
import { csvFileName, operationsToCSV } from '../lib/csv'
import { todayISO } from '../lib/dates'
import {
  backupAgeLabel,
  backupStatusAt,
  getLastBackupAt,
  markBackupDone
} from '../lib/backup'
import { downloadFile } from '../lib/download'
import { getStorageInfo, HISTORY_THRESHOLD } from '../lib/storage'
import { checkForAppUpdate } from '../lib/pwa'
import {
  notificationSupport,
  requestNotificationPermission,
  showLocalNotification
} from '../lib/reminders'
import { readImportFile, type ImportIssue } from '../lib/validate'
import { num, rub } from '../lib/format'
import type {
  Accent,
  Account,
  AccountKind,
  AppData,
  Expense,
  FreeLimit,
  Goal,
  GoalRule
} from '../types'
import {
  Badge,
  Button,
  Card,
  EmptyState,
  SectionTitle,
  Segmented,
  Sheet,
  cx,
  useToast
} from '../components/ui'
import { NumericInput } from '../components/NumericInput'
import {
  IconArrowDown,
  IconArrowUp,
  IconDownload,
  IconPencil,
  IconPlus,
  IconTrash,
  IconUpload
} from '../components/icons'
import { SCHEMA_VERSION } from '../data/seed'

const inputCls =
  'h-11 w-full rounded-xl border border-line bg-surface2 px-3 text-[16px] text-ink outline-none focus:border-accent'

const ACCENT_OPTIONS: {
  value: Accent
  label: string
  light: string
  dark: string
  lightBg: string
  darkBg: string
}[] = [
  { value: 'blue', label: 'Синий', light: '#2458d8', dark: '#6f9bff', lightBg: '#f5f7fa', darkBg: '#0e131c' },
  { value: 'pink', label: 'Розовый', light: '#c2185b', dark: '#ff9ec4', lightBg: '#fbf3f7', darkBg: '#1a1016' },
  { value: 'green', label: 'Зелёный', light: '#0b7a4b', dark: '#6fd3a2', lightBg: '#f2f8f4', darkBg: '#0d1713' },
  { value: 'violet', label: 'Фиолетовый', light: '#6b3fd4', dark: '#b79cff', lightBg: '#f6f3fb', darkBg: '#130f1e' },
  { value: 'amber', label: 'Янтарный', light: '#b45309', dark: '#f2c14e', lightBg: '#fdf8f1', darkBg: '#18130c' }
]

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[12px] font-medium text-ink-soft">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-ink-faint">{hint}</span>}
    </label>
  )
}

export function Settings() {
  const s = useStore()
  const toast = useToast()
  const fileRef = useRef<HTMLInputElement>(null)
  const [goalEditing, setGoalEditing] = useState<Goal | 'new' | null>(null)
  const [accountEditing, setAccountEditing] = useState<Account | 'new' | null>(null)
  const [expenseEditing, setExpenseEditing] = useState<Expense | 'new' | null>(null)
  const [limitEditing, setLimitEditing] = useState<FreeLimit | 'new' | null>(null)
  const [dragId, setDragId] = useState<string | null>(null)
  const [importIssues, setImportIssues] = useState<ImportIssue[] | null>(null)
  const [pendingImport, setPendingImport] = useState<{
    data: AppData
    fileName: string
  } | null>(null)
  const [checkingUpdate, setCheckingUpdate] = useState(false)
  const [permission, setPermission] = useState(notificationSupport())
  const [lastBackup, setLastBackup] = useState<string | null>(() => getLastBackupAt())
  const backup = backupStatusAt(lastBackup)

  useEffect(() => {
    const refresh = () => setPermission(notificationSupport())
    document.addEventListener('visibilitychange', refresh)
    window.addEventListener('focus', refresh)
    return () => {
      document.removeEventListener('visibilitychange', refresh)
      window.removeEventListener('focus', refresh)
    }
  }, [])

  const ordered = [...s.goals].sort((a, b) => a.priority - b.priority)
  const plan = computePlan(s, s.settings.month)
  const plannedById = new Map(
    plan.contributions.map((contribution) => [contribution.goalId, contribution.amount])
  )
  const balances = accountBalances(s)
  const balanceById = new Map(balances.map((b) => [b.account.id, b.balance]))
  const accountsTotal = balances.reduce((sum, b) => sum + b.balance, 0)
  const storageInfo = getStorageInfo()
  const reminders = collectReminders(s)
  const freeCategories = [
    ...new Set(
      s.operations
        .filter((o) => o.kind === 'expense' && !o.mandatory)
        .map((o) => o.category ?? o.title)
    )
  ]

  const move = (id: string, dir: -1 | 1) => {
    const ids = ordered.map((g) => g.id)
    const idx = ids.indexOf(id)
    const next = idx + dir
    if (next < 0 || next >= ids.length) return
    ;[ids[idx], ids[next]] = [ids[next], ids[idx]]
    s.reorderGoals(ids)
  }

  const dropOn = (targetId: string) => {
    if (!dragId || dragId === targetId) return
    const ids = ordered.map((g) => g.id)
    const from = ids.indexOf(dragId)
    const to = ids.indexOf(targetId)
    if (from < 0 || to < 0) return
    ids.splice(from, 1)
    ids.splice(to, 0, dragId)
    s.reorderGoals(ids)
    setDragId(null)
  }

  const createBackup = (remember: boolean) => {
    downloadFile(
      `finansy-backup-${todayISO()}.json`,
      exportJSON(),
      'application/json'
    )
    if (remember) {
      markBackupDone()
      setLastBackup(getLastBackupAt())
      toast('Резервная копия сохранена')
    } else {
      toast('Копия перед импортом сохранена')
    }
  }

  const download = () => createBackup(true)

  const downloadCSV = () => {
    downloadFile(csvFileName('operacii'), operationsToCSV(s), 'text/csv;charset=utf-8')
    toast('CSV готов')
  }

  const onImport = async (file: File | undefined) => {
    if (!file) return
    const text = await file.text()
    const result = readImportFile(text)
    if (!result.ok) {
      setImportIssues(result.issues)
      return
    }
    setImportIssues(null)
    setPendingImport({ data: normalize(result.data), fileName: file.name })
  }

  const confirmImport = () => {
    if (!pendingImport) return
    try {
      downloadFile(
        `finansy-before-import-${todayISO()}.json`,
        exportJSON(),
        'application/json'
      )
    } catch {
      /* резервная копия не должна блокировать импорт */
    }
    s.importData(pendingImport.data)
    setPendingImport(null)
    toast('Данные импортированы')
  }

  const checkUpdate = async () => {
    setCheckingUpdate(true)
    const result = await checkForAppUpdate()
    setCheckingUpdate(false)
    if (result === 'available') toast('Найдено обновление — смотрите баннер сверху')
    else if (result === 'none') toast('Обновлений нет')
    else if (result === 'unsupported') toast('Проверка доступна в установленном приложении')
    else toast('Не удалось проверить обновление')
  }

  const permissionLabel =
    permission === 'granted'
      ? 'Уведомления разрешены'
      : permission === 'denied'
        ? 'Уведомления запрещены'
        : permission === 'unsupported'
          ? 'Браузер без уведомлений'
          : 'Разрешить уведомления'

  return (
    <div className="space-y-4">
      <header>
        <h1 className="text-[22px] font-semibold tracking-[-0.02em] text-ink">Настройки</h1>
        <p className="mt-0.5 text-xs text-ink-faint">Правила, цели, счета и данные</p>
      </header>

      <Card className="p-4">
        <SectionTitle title="Внешний вид" subtitle="Светлая или тёмная основа и цвет фона" />
        <Segmented
          value={s.settings.theme}
          options={[
            { value: 'light', label: 'Светлая' },
            { value: 'dark', label: 'Тёмная' }
          ]}
          onChange={(v) => s.setTheme(v)}
        />

        <p className="mb-2 mt-4 text-[12px] font-medium text-ink-soft">Цветовая тема</p>
        <div role="radiogroup" aria-label="Цветовая тема" className="grid grid-cols-2 gap-2">
          {ACCENT_OPTIONS.map((option) => {
            const active = s.settings.accent === option.value
            return (
              <button
                key={option.value}
                type="button"
                role="radio"
                aria-checked={active}
                aria-label={`Тема: ${option.label}`}
                onClick={() => s.setAccent(option.value)}
                className={cx(
                  'flex items-center gap-2 rounded-xl border px-2.5 py-2 text-[12px] font-medium transition-colors',
                  active
                    ? 'border-accent bg-accent-soft text-accent'
                    : 'border-line bg-surface text-ink-soft hover:bg-surface2'
                )}
              >
                <span
                  aria-hidden="true"
                  className="relative h-5 w-5 shrink-0 rounded-full ring-1 ring-black/10"
                  style={{
                    background:
                      s.settings.theme === 'dark' ? option.darkBg : option.lightBg
                  }}
                >
                  <span
                    className="absolute inset-[5px] rounded-full"
                    style={{
                      background: s.settings.theme === 'dark' ? option.dark : option.light
                    }}
                  />
                </span>
                <span>{option.label}</span>
              </button>
            )
          })}
        </div>
        <p className="mt-2 text-[11px] leading-snug text-ink-faint">
          Меняет акцент, фон и поверхности приложения.
        </p>
      </Card>

      <Card className="p-4">
        <SectionTitle title="Неприкосновенный минимум" subtitle="Свободные не опускаются ниже" />
        <Segmented
          value={s.settings.freeFloorMode}
          options={[
            { value: 'percent', label: 'Процент от дохода' },
            { value: 'amount', label: 'Сумма' }
          ]}
          onChange={(v) => s.updateSettings({ freeFloorMode: v })}
          className="mb-3"
        />
        {s.settings.freeFloorMode === 'percent' ? (
          <Field label="Процент от дохода">
            <input
              type="number"
              min={0}
              max={100}
              className={inputCls}
              value={s.settings.freeFloorPercent}
              onChange={(e) =>
                s.updateSettings({
                  freeFloorPercent: Math.min(100, Math.max(0, Number(e.target.value) || 0))
                })
              }
            />
          </Field>
        ) : (
          <Field label="Сумма в рублях">
            <NumericInput
              value={s.settings.freeFloorAmount}
              onChange={(v) => s.updateSettings({ freeFloorAmount: v })}
              ariaLabel="Неприкосновенный минимум"
            />
          </Field>
        )}
      </Card>

      <Card className="p-4">
        <SectionTitle title="Подушка и средние расходы" />
        <div className="grid grid-cols-2 gap-3">
          <Field label="Множитель" hint="минимум 2">
            <input
              type="number"
              min={2}
              max={12}
              className={inputCls}
              value={s.settings.cushionMultiplier}
              onChange={(e) =>
                s.updateSettings({
                  cushionMultiplier: Math.max(2, Number(e.target.value) || 2)
                })
              }
            />
          </Field>
          <Field label="Средние за, мес">
            <input
              type="number"
              min={1}
              max={12}
              className={inputCls}
              value={s.settings.avgMonths}
              onChange={(e) =>
                s.updateSettings({ avgMonths: Math.min(12, Math.max(1, Number(e.target.value) || 1)) })
              }
            />
          </Field>
        </div>
        <p className="mt-2 text-[11px] text-ink-faint">
          Цель подушки = средние расходы × множитель.
        </p>
      </Card>

      <div>
        <SectionTitle
          title="Порядок взносов"
          subtitle="Перетащите или используйте стрелки"
        />
        <Card className="divide-y divide-line">
          {ordered.map((g, i) => (
            <div
              key={g.id}
              draggable
              onDragStart={() => setDragId(g.id)}
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => dropOn(g.id)}
              className={cx(
                'flex items-center gap-2 px-3 py-2.5',
                dragId === g.id && 'opacity-50'
              )}
            >
              <span className="tnum w-5 text-center text-[12px] text-ink-faint">{i + 1}</span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-ink">{g.name}</p>
                <p className="truncate text-[11px] text-ink-faint">
                  {rub(plannedById.get(g.id) ?? 0)} в плане · {accountLabel(s, g.accountId)}
                </p>
              </div>
              <button
                type="button"
                aria-label={`Выше: ${g.name}`}
                disabled={i === 0}
                onClick={() => move(g.id, -1)}
                className="grid h-11 w-11 place-items-center rounded-md text-ink-faint hover:bg-surface2 disabled:opacity-30"
              >
                <IconArrowUp size={14} />
              </button>
              <button
                type="button"
                aria-label={`Ниже: ${g.name}`}
                disabled={i === ordered.length - 1}
                onClick={() => move(g.id, 1)}
                className="grid h-11 w-11 place-items-center rounded-md text-ink-faint hover:bg-surface2 disabled:opacity-30"
              >
                <IconArrowDown size={14} />
              </button>
            </div>
          ))}
        </Card>
      </div>

      <div>
        <SectionTitle
          title="Цели"
          action={
            <Button size="sm" variant="primary" onClick={() => setGoalEditing('new')}>
              <IconPlus size={15} /> Цель
            </Button>
          }
        />
        <Card className="divide-y divide-line">
          {s.goals.length === 0 && (
            <div className="p-4">
              <EmptyState text="Целей нет. Добавьте первую." />
            </div>
          )}
          {ordered.map((g) => (
            <div key={g.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-ink">{g.name}</p>
                <p className="truncate text-[11px] text-ink-faint">
                  {g.rule === 'cushion'
                    ? 'Подушка'
                    : g.rule === 'apartment'
                      ? 'Квартира'
                      : g.rule === 'byDeadline'
                        ? 'Под дату'
                        : 'Фиксированный'}{' '}
                  · цель {num(goalTarget(s, g))} ₽
                </p>
              </div>
              <button
                type="button"
                aria-label={`Изменить: ${g.name}`}
                onClick={() => setGoalEditing(g)}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
              >
                <IconPencil size={15} />
              </button>
              <button
                type="button"
                aria-label={`Удалить: ${g.name}`}
                onClick={() => {
                  if (
                    window.confirm(
                      `Удалить цель «${g.name}»? Взносы и переводы останутся в истории и на счетах, но потеряют привязку к цели.`
                    )
                  ) {
                    s.deleteGoal(g.id)
                    toast('Цель удалена, операции сохранены')
                  }
                }}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
              >
                <IconTrash size={15} />
              </button>
            </div>
          ))}
        </Card>
      </div>

      <div>
        <SectionTitle
          title="Планы расходов"
          subtitle="Ежемесячные статьи и суммы"
          action={
            <Button size="sm" variant="primary" onClick={() => setExpenseEditing('new')}>
              <IconPlus size={15} /> Статья
            </Button>
          }
        />
        <Card className="divide-y divide-line">
          {s.expenses.length === 0 && (
            <div className="p-4">
              <EmptyState text="Плановых статей нет." />
            </div>
          )}
          {s.expenses.map((e) => (
            <div key={e.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <p className="truncate text-[13.5px] font-medium text-ink">{e.category}</p>
                  {e.mandatory && <Badge tone="neutral">обязательная</Badge>}
                </div>
                <p className="tnum mt-0.5 text-[11px] text-ink-faint">план {rub(e.plan)} / мес</p>
              </div>
              <button
                type="button"
                aria-label={`Изменить статью ${e.category}`}
                onClick={() => setExpenseEditing(e)}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
              >
                <IconPencil size={15} />
              </button>
              <button
                type="button"
                aria-label={`Удалить статью ${e.category}`}
                onClick={() => {
                  const removed = { ...e }
                  s.deleteExpense(e.id)
                  toast('Статья удалена, операции остались в истории', {
                    action: { label: 'Отменить', onClick: () => s.restoreExpense(removed) }
                  })
                }}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
              >
                <IconTrash size={15} />
              </button>
            </div>
          ))}
        </Card>
      </div>

      <div>
        <SectionTitle
          title="Лимиты свободных трат"
          subtitle="Месячный лимит по категории"
          action={
            <Button size="sm" variant="primary" onClick={() => setLimitEditing('new')}>
              <IconPlus size={15} /> Лимит
            </Button>
          }
        />
        <Card className="divide-y divide-line">
          {s.freeLimits.length === 0 && (
            <div className="p-4">
              <EmptyState text="Лимитов нет. Добавьте категорию и сумму." />
            </div>
          )}
          {s.freeLimits.map((limit) => (
            <div key={limit.id} className="flex items-center gap-3 px-4 py-3">
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-ink">{limit.category}</p>
                <p className="tnum mt-0.5 text-[11px] text-ink-faint">
                  лимит {rub(limit.limit)} / мес
                </p>
              </div>
              <button
                type="button"
                aria-label={`Изменить лимит ${limit.category}`}
                onClick={() => setLimitEditing(limit)}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
              >
                <IconPencil size={15} />
              </button>
              <button
                type="button"
                aria-label={`Удалить лимит ${limit.category}`}
                onClick={() => {
                  s.deleteFreeLimit(limit.id)
                  toast('Лимит удалён')
                }}
                className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
              >
                <IconTrash size={15} />
              </button>
            </div>
          ))}
        </Card>
      </div>

      <div>
        <SectionTitle
          title="Счета"
          subtitle={`На счетах: ${rub(accountsTotal)}`}
          action={
            <Button size="sm" variant="primary" onClick={() => setAccountEditing('new')}>
              <IconPlus size={15} /> Счёт
            </Button>
          }
        />
        <Card className="divide-y divide-line">
          {s.accounts.map((a) => {
            const balance = balanceById.get(a.id) ?? 0
            const usage = accountUsage(s, a.id)
            return (
              <div key={a.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13.5px] font-medium text-ink">
                    {a.bank} · {a.kind}
                  </p>
                  <p className="truncate text-[11px] text-ink-faint">
                    {a.name}
                    {a.rate ? ` · ${a.rate}%` : ''}
                    {a.endDate ? ` · до ${a.endDate}` : ''}
                  </p>
                </div>
                <span
                  className={cx(
                    'tnum shrink-0 text-[13px] font-semibold',
                    balance < 0 ? 'text-bad' : 'text-ink'
                  )}
                >
                  {rub(balance)}
                </span>
                <button
                  type="button"
                  aria-label={`Изменить счёт ${a.bank} · ${a.name}`}
                  onClick={() => setAccountEditing(a)}
                  className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-surface2 hover:text-ink"
                >
                  <IconPencil size={15} />
                </button>
                <button
                  type="button"
                  aria-label={`Удалить счёт ${a.bank} · ${a.name}`}
                  onClick={() => {
                    if (usage.goals.length > 0 || usage.operations > 0) {
                      const goals = usage.goals.length
                        ? `Цели: ${usage.goals.join(', ')}. `
                        : ''
                      const operations = usage.operations
                        ? `Операций: ${usage.operations}. `
                        : ''
                      window.alert(
                        `Счёт нельзя удалить. ${goals}${operations}Сначала переназначьте цели и удалите связанные операции.`
                      )
                      return
                    }
                    if (window.confirm(`Удалить счёт «${a.bank} · ${a.name}»?`)) {
                      s.deleteAccount(a.id)
                      toast('Счёт удалён')
                    }
                  }}
                  className="grid h-11 w-11 place-items-center rounded-lg text-ink-faint hover:bg-bad-soft hover:text-bad"
                >
                  <IconTrash size={15} />
                </button>
              </div>
            )
          })}
        </Card>
        <p className="mt-1.5 px-1 text-[11px] leading-snug text-ink-faint">
          Баланс считается из начального остатка, доходов, расходов и переводов. Сверка доступна во
          вкладке «Переводы».
        </p>
      </div>

      <Card className="p-4">
        <SectionTitle title="Напоминания" subtitle="Вклад, дедлайны и взносы" />
        <label className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-3">
          <span className="text-[13px] text-ink-soft">Показывать напоминания</span>
          <input
            type="checkbox"
            checked={s.settings.remindersEnabled}
            onChange={(e) => s.updateSettings({ remindersEnabled: e.target.checked })}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
        <div className="mt-3 grid grid-cols-2 gap-3">
          <Field label="За сколько дней">
            <input
              type="number"
              min={1}
              max={60}
              className={inputCls}
              value={s.settings.reminderDays}
              onChange={(e) =>
                s.updateSettings({
                  reminderDays: Math.min(60, Math.max(1, Number(e.target.value) || 1))
                })
              }
            />
          </Field>
          <div className="flex items-end">
            <Button
              className="w-full"
              variant="secondary"
              disabled={permission !== 'default'}
              onClick={async () => {
                const next = await requestNotificationPermission()
                setPermission(next)
                toast(next === 'granted' ? 'Уведомления разрешены' : 'Разрешение не получено')
              }}
            >
              {permissionLabel}
            </Button>
          </div>
        </div>

        <p className="mt-2 text-[11px] leading-snug text-ink-faint">
          Проверяем при открытии и возврате в приложение. В фоне системные уведомления зависят от
          телефона; на iPhone — после установки на экран «Домой».
        </p>

        {reminders.length === 0 ? (
          <p className="mt-3 text-[11.5px] text-ink-faint">Срочных напоминаний нет.</p>
        ) : (
          <div className="mt-3 space-y-2">
            {reminders.map((reminder) => (
              <div key={reminder.id} className="rounded-xl bg-surface2 px-3 py-2">
                <p className="text-[12.5px] font-medium leading-snug text-ink">{reminder.title}</p>
                <p className="mt-0.5 text-[11px] leading-snug text-ink-faint">{reminder.detail}</p>
              </div>
            ))}
            <Button
              variant="ghost"
              size="sm"
              className="w-full"
              onClick={async () => {
                const shown = await showLocalNotification(reminders[0])
                toast(shown ? 'Уведомление показано' : 'Сначала разрешите уведомления')
              }}
            >
              Проверить уведомление
            </Button>
          </div>
        )}
      </Card>

      <div>
        <SectionTitle title="Данные" />
        <Card className="p-4">
          <div className="mb-3 rounded-xl bg-surface2 px-3 py-2.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[12px] text-ink-soft">Резервная копия</span>
              <Badge tone={backup.due ? 'warn' : 'ok'}>
                {backup.due ? 'пора обновить' : 'актуальна'}
              </Badge>
            </div>
            <p className="mt-1 text-[11.5px] leading-snug text-ink-faint">
              {backupAgeLabel(backup)}. Напоминаем раз в 7 дней; данные хранятся только на этом
              устройстве.
            </p>
          </div>
          <div className="space-y-2">
            <Button variant="secondary" className="w-full justify-start" onClick={download}>
              <IconDownload size={16} /> Скачать резервную копию
            </Button>
            <Button variant="secondary" className="w-full justify-start" onClick={downloadCSV}>
              <IconDownload size={16} /> Экспорт операций в CSV
            </Button>
            <Button
              variant="secondary"
              className="w-full justify-start"
              onClick={() => fileRef.current?.click()}
            >
              <IconUpload size={16} /> Импорт JSON
            </Button>
            <input
              ref={fileRef}
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                void onImport(e.target.files?.[0])
                e.target.value = ''
              }}
            />
            {import.meta.env.VITE_EMPTY_START !== '1' && (
              <Button
                variant="danger"
                className="w-full justify-start"
                onClick={() => {
                  if (window.confirm('Сбросить все данные к демо-набору?')) {
                    s.resetData()
                    toast('Данные сброшены')
                  }
                }}
              >
                <IconTrash size={16} /> Вернуть демо-данные
              </Button>
            )}
            <Button
              variant="danger"
              className="w-full justify-start"
              onClick={() => {
                if (
                  window.confirm(
                    'Удалить все данные и начать с пустого списка? Это действие нельзя отменить.'
                  )
                ) {
                  s.resetEmpty()
                  toast('Данные очищены')
                }
              }}
            >
              <IconTrash size={16} /> Начать с нуля
            </Button>
          </div>
          <Button
            variant="secondary"
            className="mt-2 w-full justify-start"
            onClick={() => void checkUpdate()}
            disabled={checkingUpdate}
          >
            <IconDownload size={16} /> {checkingUpdate ? 'Проверяем…' : 'Проверить обновление'}
          </Button>
          <p className="mt-2 text-[11px] leading-snug text-ink-faint">
            «Начать с нуля» удаляет счета, цели и операции. Перед очисткой сделайте экспорт JSON.
          </p>

          {importIssues && (
            <div className="mt-3 rounded-xl bg-bad-soft px-3 py-2">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[12px] font-medium text-bad">Файл не импортирован</p>
                <button
                  type="button"
                  onClick={() => setImportIssues(null)}
                  className="text-[11px] font-medium text-bad underline"
                >
                  Скрыть
                </button>
              </div>
              <ul className="mt-1 space-y-1 text-[11px] leading-snug text-bad">
                {importIssues.map((issue, index) => (
                  <li key={`${issue.path}-${index}`}>
                    {issue.path}: {issue.message}
                  </li>
                ))}
              </ul>
            </div>
          )}

          <p className="mt-3 text-[11px] leading-snug text-ink-faint">
            Версия схемы {SCHEMA_VERSION}. Операций: {s.operations.length}. Хранилище:{' '}
            {storageInfo.mode === 'indexeddb'
              ? 'IndexedDB'
              : storageInfo.mode === 'localstorage'
                ? 'localStorage'
                : 'память'}
            . Основные данные — в IndexedDB, localStorage работает как резерв и отключается после{' '}
            {HISTORY_THRESHOLD} операций. Сетевых запросов нет.
          </p>
        </Card>
      </div>

      <Card className="p-4">
        <SectionTitle title="О приложении" />
        <p className="text-[12px] leading-relaxed text-ink-soft">
          «Финансы» планирует месяц: доход → обязательные → копилки → свободные. Приложение считает,
          показывает и напоминает, но не даёт инвестиционных рекомендаций и не переводит деньги.
        </p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          <Badge tone="neutral">офлайн</Badge>
          <Badge tone="neutral">рубли</Badge>
          <Badge tone="neutral">
            {storageInfo.mode === 'indexeddb' ? 'IndexedDB' : 'локальное хранилище'}
          </Badge>
        </div>
      </Card>

      <GoalEditSheet
        editing={goalEditing}
        onClose={() => setGoalEditing(null)}
      />
      <AccountEditSheet
        editing={accountEditing}
        onClose={() => setAccountEditing(null)}
      />
      <ExpensePlanSheet
        editing={expenseEditing}
        onClose={() => setExpenseEditing(null)}
      />
      <FreeLimitSheet
        editing={limitEditing}
        onClose={() => setLimitEditing(null)}
        categories={freeCategories}
      />
      <ImportPreviewSheet
        pending={pendingImport}
        onCancel={() => setPendingImport(null)}
        onConfirm={confirmImport}
        onBackup={() => createBackup(false)}
      />
    </div>
  )
}

function GoalEditSheet({
  editing,
  onClose
}: {
  editing: Goal | 'new' | null
  onClose: () => void
}) {
  const s = useStore()
  const toast = useToast()
  const isNew = editing === 'new'
  const goal = editing && editing !== 'new' ? editing : null
  const currentSaved = goal ? goalSaved(s, goal) : 0
  const computedCushionTarget = cushionTarget(s)

  const [name, setName] = useState('')
  const [target, setTarget] = useState(0)
  const [saved, setSaved] = useState(0)
  const [deadline, setDeadline] = useState('')
  const [accountId, setAccountId] = useState(s.accounts[0]?.id ?? '')
  const [rule, setRule] = useState<GoalRule>('byDeadline')
  const [fixedAmount, setFixedAmount] = useState(0)

  useEffect(() => {
    if (editing === 'new') {
      setName('')
      setTarget(0)
      setSaved(0)
      setDeadline('')
      setAccountId(s.accounts[0]?.id ?? '')
      setRule('byDeadline')
      setFixedAmount(0)
    } else if (goal) {
      setName(goal.name)
      setTarget(goalTarget(s, goal))
      setSaved(goalSaved(s, goal))
      setDeadline(goal.deadline ?? '')
      setAccountId(
        s.accounts.some((a) => a.id === goal.accountId)
          ? goal.accountId
          : s.accounts[0]?.id ?? ''
      )
      setRule(goal.rule)
      setFixedAmount(
        goal.rule === 'cushion'
          ? goal.fixedAmount || DEFAULT_FIXED_CUSHION
          : goal.fixedAmount ?? 0
      )
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const effectiveTarget = rule === 'cushion' ? computedCushionTarget : target

  const save = () => {
    if (!name.trim() || effectiveTarget <= 0 || !accountId) return
    const payload = {
      name: name.trim(),
      target: effectiveTarget,
      deadline: deadline || undefined,
      accountId,
      rule,
      fixedAmount: rule === 'fixed' || rule === 'cushion' ? fixedAmount : fixedAmount || undefined
    }
    if (isNew) {
      s.addGoal({ ...payload, openingSaved: saved })
    } else if (goal) {
      s.updateGoal(goal.id, payload)
      if (saved !== currentSaved) s.adjustGoalSaved(goal.id, saved)
    }
    toast(isNew ? 'Цель добавлена' : 'Цель обновлена')
    onClose()
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'Новая цель' : 'Изменить цель'}
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!name.trim() || effectiveTarget <= 0 || !accountId}
        >
          {isNew ? 'Добавить цель' : 'Сохранить'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Название">
          <input
            className={inputCls}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Отпуск, техника"
            autoFocus
          />
        </Field>
        {rule === 'cushion' ? (
          <div className="space-y-3">
            <div className="rounded-xl bg-surface2 px-3 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <span className="text-[12px] text-ink-soft">Цель подушки</span>
                <span className="tnum text-[15px] font-semibold text-ink">
                  {rub(computedCushionTarget)}
                </span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-ink-faint">
                Средние расходы × множитель из настроек. Меняется автоматически.
              </p>
            </div>
            <Field
              label="Накоплено"
              hint={isNew ? undefined : 'Изменение создаст корректировку'}
            >
              <NumericInput value={saved} onChange={setSaved} ariaLabel="Накоплено" />
            </Field>
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3">
            <Field label="Цель">
              <NumericInput value={target} onChange={setTarget} ariaLabel="Сумма цели" />
            </Field>
            <Field
              label="Накоплено"
              hint={isNew ? undefined : 'Изменение создаст корректировку'}
            >
              <NumericInput value={saved} onChange={setSaved} ariaLabel="Накоплено" />
            </Field>
          </div>
        )}
        <Field label="Правило взноса">
          <select
            className={inputCls}
            value={rule}
            onChange={(e) => {
              const next = e.target.value as GoalRule
              setRule(next)
              if (next === 'cushion' && fixedAmount <= 0) {
                setFixedAmount(DEFAULT_FIXED_CUSHION)
              }
            }}
          >
            <option value="byDeadline">Под дату</option>
            <option value="fixed">Фиксированный взнос</option>
            <option value="cushion">Подушка</option>
            <option value="apartment">Квартира / фикс</option>
          </select>
        </Field>
        {rule === 'byDeadline' && (
          <Field label="Дедлайн" hint="Для расчёта взноса под дату">
            <input
              type="date"
              className={inputCls}
              value={deadline}
              onChange={(e) => setDeadline(e.target.value)}
            />
          </Field>
        )}
        {(rule === 'fixed' || rule === 'cushion' || rule === 'apartment') && (
          <Field label="Взнос в месяц, ₽">
            <NumericInput value={fixedAmount} onChange={setFixedAmount} ariaLabel="Взнос в месяц" />
          </Field>
        )}
        <Field
          label="Счёт"
          hint={s.accounts.length === 0 ? 'Сначала добавьте счёт в разделе «Счета»' : undefined}
        >
          <select
            className={inputCls}
            value={accountId}
            onChange={(e) => setAccountId(e.target.value)}
            disabled={s.accounts.length === 0}
          >
            {s.accounts.length === 0 && <option value="">Нет счетов</option>}
            {s.accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {a.bank} · {a.name}
              </option>
            ))}
          </select>
        </Field>
      </div>
    </Sheet>
  )
}

function ExpensePlanSheet({
  editing,
  onClose
}: {
  editing: Expense | 'new' | null
  onClose: () => void
}) {
  const s = useStore()
  const toast = useToast()
  const isNew = editing === 'new'
  const expense = editing && editing !== 'new' ? editing : null

  const [category, setCategory] = useState('')
  const [plan, setPlan] = useState(0)
  const [mandatory, setMandatory] = useState(true)

  useEffect(() => {
    if (editing === 'new') {
      setCategory('')
      setPlan(0)
      setMandatory(true)
    } else if (expense) {
      setCategory(expense.category)
      setPlan(expense.plan)
      setMandatory(expense.mandatory)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const save = () => {
    if (!category.trim()) return
    const payload = { category: category.trim(), plan, mandatory }
    if (isNew) s.addExpense(payload)
    else if (expense) s.updateExpense(expense.id, payload)
    toast(isNew ? 'Статья добавлена' : 'Статья обновлена')
    onClose()
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'Новая статья' : 'Изменить статью'}
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!category.trim()}
        >
          {isNew ? 'Добавить статью' : 'Сохранить'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Категория">
          <input
            className={inputCls}
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            placeholder="Связь и тариф"
            autoFocus
          />
        </Field>
        <Field label="План в месяц">
          <NumericInput value={plan} onChange={setPlan} ariaLabel="План статьи" />
        </Field>
        <label className="flex items-center justify-between rounded-xl bg-surface2 px-3 py-3">
          <span className="text-[13px] text-ink-soft">Обязательная статья</span>
          <input
            type="checkbox"
            checked={mandatory}
            onChange={(e) => setMandatory(e.target.checked)}
            className="h-5 w-5 accent-[var(--accent)]"
          />
        </label>
      </div>
    </Sheet>
  )
}

function AccountEditSheet({
  editing,
  onClose
}: {
  editing: Account | 'new' | null
  onClose: () => void
}) {
  const s = useStore()
  const toast = useToast()
  const isNew = editing === 'new'
  const account = editing && editing !== 'new' ? editing : null

  const [bank, setBank] = useState('')
  const [kind, setKind] = useState<AccountKind>('накопительный')
  const [name, setName] = useState('')
  const [openingBalance, setOpeningBalance] = useState(0)
  const [rate, setRate] = useState(0)
  const [endDate, setEndDate] = useState('')
  const [interestMode, setInterestMode] = useState<'manual' | 'auto'>('manual')

  useEffect(() => {
    if (editing === 'new') {
      setBank('')
      setKind('накопительный')
      setName('Накопительный счёт')
      setOpeningBalance(0)
      setRate(0)
      setEndDate('')
      setInterestMode('manual')
    } else if (account) {
      setBank(account.bank)
      setKind(account.kind)
      setName(account.name)
      setOpeningBalance(account.openingBalance ?? 0)
      setRate(account.rate ?? 0)
      setEndDate(account.endDate ?? '')
      setInterestMode(account.interestMode === 'auto' ? 'auto' : 'manual')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const save = () => {
    if (!bank.trim()) return
    const payload = {
      bank: bank.trim(),
      kind,
      name: name.trim() || 'Счёт',
      openingBalance,
      rate: rate || undefined,
      endDate: endDate || undefined,
      interestMode: kind === 'вклад' ? interestMode : undefined
    }
    if (isNew) s.addAccount(payload)
    else if (account) s.updateAccount(account.id, payload)
    toast(isNew ? 'Счёт добавлен' : 'Счёт обновлён')
    onClose()
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'Новый счёт' : 'Изменить счёт'}
      footer={
        <Button variant="primary" className="h-12 w-full" onClick={save} disabled={!bank.trim()}>
          {isNew ? 'Добавить счёт' : 'Сохранить'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Банк">
          <input
            className={inputCls}
            value={bank}
            onChange={(e) => setBank(e.target.value)}
            placeholder="Альфа-Банк"
            autoFocus
          />
        </Field>
        <Field label="Тип">
          <select
            className={inputCls}
            value={kind}
            onChange={(e) => setKind(e.target.value as AccountKind)}
          >
            <option value="накопительный">Накопительный</option>
            <option value="вклад">Вклад</option>
            <option value="текущий">Текущий</option>
            <option value="карта">Карта</option>
          </select>
        </Field>
        <Field label="Название счёта">
          <input className={inputCls} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field
          label="Начальный остаток, ₽"
          hint="Сколько было на счёте до первой операции в приложении"
        >
          <NumericInput
            value={openingBalance}
            onChange={setOpeningBalance}
            ariaLabel="Начальный остаток"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Ставка, % годовых" hint="14 означает 14% годовых">
            <input
              type="number"
              className={inputCls}
              value={rate}
              onChange={(e) => setRate(Number(e.target.value) || 0)}
            />
          </Field>
          <Field label="Окончание вклада">
            <input
              type="date"
              className={inputCls}
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
            />
          </Field>
        </div>
        {kind === 'вклад' && rate > 0 && (
          <Field label="Начисление процентов" hint="Доход = баланс × ставка / 12 в месяц">
            <div role="radiogroup" aria-label="Начисление процентов" className="grid grid-cols-2 gap-2">
              {(
                [
                  ['manual', 'Вручную'],
                  ['auto', 'Автоматически']
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  type="button"
                  role="radio"
                  aria-checked={interestMode === value}
                  aria-label={`Начисление: ${label}`}
                  onClick={() => setInterestMode(value)}
                  className={cx(
                    'h-11 rounded-xl border px-3 text-[13px] font-medium transition-colors',
                    interestMode === value
                      ? 'border-accent bg-accent-soft text-accent'
                      : 'border-line bg-surface text-ink-soft hover:bg-surface2'
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </Field>
        )}
      </div>
    </Sheet>
  )
}

function FreeLimitSheet({
  editing,
  onClose,
  categories
}: {
  editing: FreeLimit | 'new' | null
  onClose: () => void
  categories: string[]
}) {
  const s = useStore()
  const toast = useToast()
  const isNew = editing === 'new'
  const limit = editing && editing !== 'new' ? editing : null

  const [category, setCategory] = useState('')
  const [value, setValue] = useState(0)

  useEffect(() => {
    if (editing === 'new') {
      setCategory('')
      setValue(0)
    } else if (limit) {
      setCategory(limit.category)
      setValue(limit.limit)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [editing])

  const save = () => {
    const next = category.trim()
    if (!next || value <= 0) return
    if (isNew) s.addFreeLimit({ category: next, limit: value })
    else if (limit) s.updateFreeLimit(limit.id, { category: next, limit: value })
    toast(isNew ? 'Лимит добавлен' : 'Лимит обновлён')
    onClose()
  }

  return (
    <Sheet
      open={!!editing}
      onClose={onClose}
      title={isNew ? 'Новый лимит' : 'Изменить лимит'}
      footer={
        <Button
          variant="primary"
          className="h-12 w-full"
          onClick={save}
          disabled={!category.trim() || value <= 0}
        >
          {isNew ? 'Добавить лимит' : 'Сохранить'}
        </Button>
      }
    >
      <div className="space-y-3">
        <Field label="Категория свободных трат" hint="Например: Кафе и доставка">
          <input
            className={inputCls}
            list="limit-categories"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            autoFocus
          />
          <datalist id="limit-categories">
            {categories.map((item) => (
              <option key={item} value={item} />
            ))}
          </datalist>
        </Field>
        <Field label="Лимит в месяц">
          <NumericInput value={value} onChange={setValue} ariaLabel="Лимит категории" quick />
        </Field>
        <p className="text-[11px] leading-snug text-ink-faint">
          При 80% лимита появится предупреждение, при превышении — метка «превышен».
        </p>
      </div>
    </Sheet>
  )
}

function ImportPreviewSheet({
  pending,
  onCancel,
  onConfirm,
  onBackup
}: {
  pending: { data: AppData; fileName: string } | null
  onCancel: () => void
  onConfirm: () => void
  onBackup: () => void
}) {
  const count = (value: unknown) => (Array.isArray(value) ? value.length : 0)
  const rows = pending
    ? [
        { label: 'Месяц', value: pending.data.settings?.month ?? '—' },
        { label: 'Счета', value: String(count(pending.data.accounts)) },
        { label: 'Цели', value: String(count(pending.data.goals)) },
        { label: 'Операции', value: String(count(pending.data.operations)) },
        { label: 'Источники дохода', value: String(count(pending.data.incomes)) }
      ]
    : []

  return (
    <Sheet
      open={!!pending}
      onClose={onCancel}
      title="Импорт данных"
      footer={
        <div className="flex gap-2">
          <Button variant="secondary" className="h-12 flex-1" onClick={onCancel}>
            Отмена
          </Button>
          <Button variant="primary" className="h-12 flex-1" onClick={onConfirm}>
            Импортировать
          </Button>
        </div>
      }
    >
      {pending && (
        <div className="space-y-3">
          <p className="truncate text-[12px] text-ink-faint">Файл: {pending.fileName}</p>
          <p className="rounded-xl bg-warn-soft px-3 py-2 text-[12px] leading-snug text-warn">
            Текущие данные будут заменены. Сначала скачайте резервную копию — это надёжнее
            автоматического сохранения.
          </p>
          <div className="space-y-1.5 text-[13px]">
            {rows.map((row) => (
              <div key={row.label} className="flex items-center justify-between gap-3">
                <span className="text-ink-faint">{row.label}</span>
                <span className="tnum font-medium text-ink">{row.value}</span>
              </div>
            ))}
          </div>
          <Button variant="secondary" className="w-full justify-start" onClick={onBackup}>
            <IconDownload size={16} /> Скачать текущую копию
          </Button>
        </div>
      )}
    </Sheet>
  )
}
