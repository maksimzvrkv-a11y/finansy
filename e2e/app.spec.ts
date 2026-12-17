import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

async function reset(page: Page) {
  await page.goto('/')
  await page.evaluate(() => localStorage.clear())
  await page.reload()
  await page.getByText('Личный план').waitFor({ timeout: 15_000 })
}

test('контрольный план 150 000 отображается и сходится', async ({ page }) => {
  await reset(page)

  await expect(page.getByText(/150\s*000\s*₽/).first()).toBeVisible()
  await expect(page.getByText(/14\s*700\s*₽/).first()).toBeVisible()
  await expect(page.getByText(/59\s*300\s*₽/).first()).toBeVisible()
  await expect(page.getByText('Сумма строк равна доходу')).toBeVisible()
})

test('у подушки цель считается, а не вводится вручную', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('button', { name: 'Изменить: Подушка безопасности' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Цель подушки')).toBeVisible()
  await expect(dialog.getByText('44 100 ₽')).toBeVisible()
  await expect(dialog.getByLabel('Сумма цели')).toHaveCount(0)
})

test('добавление «Лекарства 3 000» уменьшает свободные', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Обязательные' }).click()
  await page.getByRole('button', { name: 'Добавить расход' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByPlaceholder('Лекарства').fill('Лекарства')
  await dialog.getByLabel('Сумма расхода').fill('3000')
  await dialog.getByRole('button', { name: 'Добавить расход' }).click()

  await expect(page.getByText('сверх плана').first()).toBeVisible()
  await page.getByRole('link', { name: 'Обзор' }).click()
  await expect(page.getByText(/56\s*300\s*₽/).first()).toBeVisible()
})

test('разовый доход получает дату', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Источник' }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Аванс')
  await dialog.getByLabel('Сумма дохода').fill('5000')
  await dialog.getByRole('checkbox').uncheck()
  await dialog.getByRole('button', { name: 'Добавить источник' }).click()

  await page.waitForFunction(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return false
    const incomes = JSON.parse(raw).state.incomes as { title?: string }[]
    return incomes.some((income) => income.title === 'Аванс')
  })

  const income = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return null
    const incomes = JSON.parse(raw).state.incomes as {
      title?: string
      date?: string
      month?: string
    }[]
    return incomes.find((item) => item.title === 'Аванс') ?? null
  })

  expect(income?.date).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  expect(income?.month).toMatch(/^\d{4}-\d{2}$/)
})

test('дата расхода следует за выбранным месяцем', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByLabel('Следующий месяц').click()

  const next = new Date()
  next.setDate(1)
  next.setMonth(next.getMonth() + 1)
  const expected = `${next.getFullYear()}-${String(next.getMonth() + 1).padStart(2, '0')}`

  await page.getByRole('button', { name: 'Обязательные' }).click()
  await page.getByRole('button', { name: 'Добавить расход' }).click()
  const dialog = page.getByRole('dialog')

  await expect(dialog.getByLabel('Дата')).toHaveValue(new RegExp(`^${expected}-`))
  await dialog.getByPlaceholder('Лекарства').fill('Январский тест')
  await dialog.getByLabel('Сумма расхода').fill('100')
  await dialog.getByRole('button', { name: 'Добавить расход' }).click()

  await expect(page.getByText('Январский тест')).toBeVisible()
})

test('доход можно отредактировать', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Изменить доход Зарплата' }).click()

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText(/применятся ко всем месяцам/)).toBeVisible()
  await dialog.getByLabel('Сумма дохода').fill('200000')
  page.once('dialog', (confirm) => confirm.accept())
  await dialog.getByRole('button', { name: 'Сохранить' }).click()

  await expect(page.getByText('200 000 ₽').first()).toBeVisible()
})

test('операцию можно отредактировать', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByLabel('Сумма свободной траты').fill('1000')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('button', { name: 'История' }).click()

  await page.getByRole('button', { name: 'Изменить операцию' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Сумма операции').fill('2000')
  await dialog.getByRole('button', { name: 'Сохранить' }).click()

  await expect(page.getByText('2 000 ₽').first()).toBeVisible()
})

test('курсор в поле суммы не прыгает в конец', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByLabel('Сумма свободной траты').fill('1000')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('button', { name: 'История' }).click()
  await page.getByRole('button', { name: 'Изменить операцию' }).first().click()

  const dialog = page.getByRole('dialog')
  const input = dialog.getByLabel('Сумма операции')
  await input.fill('123456')
  await input.press('ArrowLeft')
  await input.press('ArrowLeft')
  await input.press('ArrowLeft')
  await input.press('9')
  await expect(input).toHaveValue(/^1\s239\s456$/)

  await dialog.getByRole('button', { name: 'Закрыть' }).click()
})

test('удаление источника дохода можно отменить', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Удалить доход Зарплата' }).click()
  await page.getByRole('button', { name: 'Отменить' }).click()

  await expect(page.getByText('Зарплата', { exact: true }).first()).toBeVisible()
})

test('удаление операции можно отменить', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByLabel('Сумма свободной траты').fill('1000')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await page.getByRole('button', { name: 'История' }).click()

  await page.getByRole('button', { name: 'Удалить операцию' }).first().click()
  await page.getByRole('button', { name: 'Отменить' }).click()

  await expect(page.getByText('1 000 ₽').first()).toBeVisible()
})

test('можно начать с пустых данных', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  page.on('dialog', (dialog) => dialog.accept())

  await page.getByRole('button', { name: 'Начать с нуля' }).click()
  await page.getByRole('link', { name: 'Цели' }).click()
  await expect(page.getByText('Копилок пока нет')).toBeVisible()
})

test('без счетов цель не создаётся', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  page.on('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Начать с нуля' }).click()

  await page.getByRole('button', { name: 'Цель', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Новая цель')
  await dialog.getByLabel('Правило взноса').selectOption('cushion')

  await expect(dialog.getByRole('button', { name: 'Добавить цель' })).toBeDisabled()
  await expect(dialog.getByText('Сначала добавьте счёт')).toBeVisible()
})

test('новая подушка получает взнос 10 000', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('button', { name: 'Цель', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Новая подушка')
  await dialog.getByLabel('Правило взноса').selectOption('cushion')
  await expect(dialog.getByLabel('Взнос в месяц')).toHaveValue(/^10\s000$/)

  await dialog.getByRole('button', { name: 'Закрыть' }).click()
})

test('поступление привязывается к источнику по названию', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Поступление', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Зарплата')
  await dialog.getByLabel('Сумма поступления').fill('1000')
  await dialog.getByRole('button', { name: 'Добавить поступление' }).click()

  await page.waitForFunction(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return false
    const state = JSON.parse(raw).state as { operations?: { kind?: string; amount?: number }[] }
    return Boolean(
      state.operations?.some((operation) => operation.kind === 'income' && operation.amount === 1000)
    )
  })

  const sourceId = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return null
    const state = JSON.parse(raw).state as {
      operations?: { kind?: string; amount?: number; sourceId?: string }[]
    }
    return (
      state.operations?.find(
        (operation) => operation.kind === 'income' && operation.amount === 1000
      )?.sourceId ?? null
    )
  })

  expect(sourceId).toBe('inc-salary')
})

test('редактирование взноса сверх остатка просит подтверждение', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByRole('button', { name: /Распределить остаток/ }).click()

  const distribute = page.getByRole('dialog')
  await distribute.getByLabel('Сумма для Путешествия').fill('20000')
  await distribute.getByRole('button', { name: /Распределить/ }).click()

  await page.getByRole('button', { name: 'История' }).click()
  await page.getByRole('button', { name: 'Изменить операцию' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма операции')).toHaveValue(/^20\s000$/)
  await dialog.getByLabel('Сумма операции').fill('500000')

  let message = ''
  page.once('dialog', async (confirm) => {
    message = confirm.message()
    await confirm.dismiss()
  })
  await dialog.getByRole('button', { name: 'Сохранить' }).click()
  await expect.poll(() => message).toContain('не хватает')

  await dialog.getByRole('button', { name: 'Закрыть' }).click()
})

test('отрицательная корректировка редактируется со знаком минус', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('button', { name: 'Изменить: Путешествия' }).click()
  const goalDialog = page.getByRole('dialog')
  await goalDialog.getByLabel(/Накоплено/).fill('30000')
  await goalDialog.getByRole('button', { name: 'Сохранить' }).click()

  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'История' }).click()
  await expect(page.getByText(/−4\s*000\s*₽/).first()).toBeVisible()

  await page.getByRole('button', { name: 'Изменить операцию' }).first().click()
  const dialog = page.getByRole('dialog')
  await expect(dialog.getByLabel('Сумма операции')).toHaveValue(/^4\s000$/)
  await expect(dialog.getByRole('button', { name: 'Минус' })).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await dialog.getByRole('button', { name: 'Сохранить' }).click()

  await expect(page.getByText(/−4\s*000\s*₽/).first()).toBeVisible()
})

test('отметка перевода уменьшает сумму к переводу', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Переводы' }).click()

  await expect(page.getByText(/76\s*000\s*₽/).first()).toBeVisible()
  await page.getByRole('button', { name: 'Отметить выполненным' }).first().click()
  await expect(page.getByText(/66\s*000\s*₽/).first()).toBeVisible()
  await expect(page.getByText('Перевод отмечен')).toBeVisible()
})

test('удаление операции пересчитывает свободные', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()

  await page.getByLabel('Сумма свободной траты').fill('1000')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()
  await expect(page.getByText(/58\s*300\s*₽/).first()).toBeVisible()

  await page.getByRole('button', { name: 'История' }).click()
  await page.getByRole('button', { name: 'Удалить операцию' }).first().click()
  await page.getByRole('button', { name: 'Свободные' }).click()

  await expect(page.getByText(/58\s*300\s*₽/)).toHaveCount(0)
  await expect(page.getByText(/59\s*300\s*₽/).first()).toBeVisible()
})

test('после распределения остатка свободные сходятся', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByRole('button', { name: /Распределить остаток/ }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Сумма для Путешествия').fill('20000')
  await dialog.getByRole('button', { name: /Распределить/ }).click()

  await expect(page.getByText('59 300 ₽').first()).toBeVisible()
  await expect(page.getByText('20 000 ₽').first()).toBeVisible()
  await expect(page.getByText('39 300 ₽').first()).toBeVisible()
  await expect(page.getByText('0 ₽').first()).toBeVisible()
})

test('при зависании IndexedDB старый localStorage не затирается', async ({ page }) => {
  await reset(page)
  await page.evaluate(() => localStorage.setItem('finansy-store', 'SENTINEL'))
  await page.addInitScript(() => {
    const fake = {
      onsuccess: null,
      onerror: null,
      onblocked: null,
      onupgradeneeded: null,
      result: null
    }
    ;(window as unknown as { __fakeIDB: unknown }).__fakeIDB = fake
    ;(indexedDB as unknown as { open: () => unknown }).open = () => fake
  })
  await page.reload()

  await expect(page.getByText(/Не удалось загрузить или сохранить данные/)).toBeVisible({
    timeout: 15_000
  })
  expect(await page.evaluate(() => localStorage.getItem('finansy-store'))).toBe('SENTINEL')
})

test('напоминание о резервной копии исчезает после скачивания', async ({ page }) => {
  await reset(page)

  await expect(page.getByText('Пора сохранить резервную копию')).toBeVisible()
  await page.getByRole('button', { name: 'Скачать копию' }).click()
  await expect(page.getByText('Резервная копия сохранена')).toBeVisible()
  await expect(page.getByText('Пора сохранить резервную копию')).toHaveCount(0)

  const lastBackup = await page.evaluate(() => localStorage.getItem('finansy-last-backup'))
  expect(lastBackup).toBeTruthy()
})

test('импорт JSON сохраняет операции и меняет цель', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await page.waitForFunction(() => localStorage.getItem('finansy-store') !== null)

  const data = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    return raw ? JSON.parse(raw).state : null
  })
  expect(data).not.toBeNull()
  data.goals[0].name = 'Подушка Импорт'

  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data))
  })

  await expect(page.getByText('Текущие данные будут заменены')).toBeVisible()
  await page.getByRole('button', { name: 'Импортировать' }).click()
  await expect(page.getByText('Данные импортированы')).toBeVisible()
  await page.getByRole('link', { name: 'Цели' }).click()
  await expect(page.getByText('Подушка Импорт')).toBeVisible()
})

test('предпросмотр частичного импорта учитывает демо-данные', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.locator('input[type=file]').setInputFiles({
    name: 'partial.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify({ version: 5, operations: [] }))
  })

  const dialog = page.getByRole('dialog')
  await expect(dialog.getByText('Текущие данные будут заменены')).toBeVisible()
  await expect(dialog.getByText('Скачать текущую копию')).toBeVisible()
  await expect(dialog.getByText('Счета', { exact: true }).locator('..')).toContainText('5')
  await expect(dialog.getByText('Цели', { exact: true }).locator('..')).toContainText('4')
  await expect(
    dialog.getByText('Источники дохода', { exact: true }).locator('..')
  ).toContainText('1')

  await dialog.getByRole('button', { name: 'Отмена' }).click()
})

test('миграция v4 и корректировка накоплений', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await page.waitForFunction(() => localStorage.getItem('finansy-store') !== null)

  const v4 = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return null
    const state = JSON.parse(raw).state
    const contributed = (goalId: string) =>
      state.operations
        .filter(
          (o: { goalId?: string; kind: string }) =>
            o.goalId === goalId &&
            ['contribution', 'transfer', 'correction'].includes(o.kind)
        )
        .reduce((s: number, o: { amount: number }) => s + o.amount, 0)
    const goals = state.goals.map(
      (g: { id: string; openingSaved: number }, i: number) => {
        const { openingSaved, ...rest } = g as {
          openingSaved: number
        } & Record<string, unknown>
        return {
          ...rest,
          saved: openingSaved + contributed(g.id) + (i === 0 ? 5000 : 0)
        }
      }
    )
    return { ...state, version: 4, goals, freeLimits: undefined }
  })
  expect(v4).not.toBeNull()

  await page.locator('input[type=file]').setInputFiles({
    name: 'v4-backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(v4))
  })
  await expect(page.getByText('Текущие данные будут заменены')).toBeVisible()
  await page.getByRole('button', { name: 'Импортировать' }).click()
  await expect(page.getByText('Данные импортированы')).toBeVisible()

  await page.getByRole('link', { name: 'Цели' }).click()
  await expect(page.getByText(/25\s*000\s*₽/).first()).toBeVisible()

  await page.getByRole('link', { name: 'Настройки' }).click()
  await page.getByRole('button', { name: 'Изменить: Подушка безопасности' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Накоплено/).fill('30000')
  await dialog.getByRole('button', { name: 'Сохранить' }).click()

  await page.getByRole('link', { name: 'Цели' }).click()
  await expect(page.getByText(/30\s*000\s*₽/).first()).toBeVisible()

  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'История' }).click()
  await expect(page.getByText('Корректировка').first()).toBeVisible()
  await expect(page.getByText(/\+5\s*000\s*₽/).first()).toBeVisible()
})

test('перенос на следующий месяц добавляет операции в новый месяц и не трогает текущий', async ({
  page
}) => {
  await reset(page)

  const currentData = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    return raw ? (JSON.parse(raw).state as { settings?: { month?: string } }) : null
  })
  const current = currentData?.settings?.month ?? ''
  const [y, m] = current.split('-').map(Number)
  const d = new Date(Date.UTC(y, m, 1))
  const next = `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`

  await page.getByRole('link', { name: 'Финансы' }).click()
  page.once('dialog', (dialog) => dialog.accept())
  await page.getByRole('button', { name: 'Перейти на следующий месяц' }).click()

  await expect(page.getByText('Перенос:')).toBeVisible()

  const ops = await page.evaluate(
    ([current, next]) => {
      const raw = localStorage.getItem('finansy-store')
      if (!raw) return null
      const state = JSON.parse(raw).state as {
        settings?: { month?: string }
        operations?: { month?: string; kind?: string; sourceId?: string; category?: string }[]
      }
      return {
        currentMonth: state.settings?.month,
        currentCount: state.operations?.filter((o) => o.month === current).length ?? 0,
        nextIncome: state.operations?.filter(
          (o) => o.month === next && o.kind === 'income' && o.sourceId === 'inc-salary'
        ).length ?? 0,
        nextExpense: state.operations?.filter(
          (o) => o.month === next && o.kind === 'expense' && o.category === 'Связь и тариф'
        ).length ?? 0
      }
    },
    [current, next]
  )

  expect(ops).not.toBeNull()
  expect(ops!.currentMonth).toBe(next)
  expect(ops!.currentCount).toBeGreaterThan(0)
  expect(ops!.nextIncome).toBe(1)
  expect(ops!.nextExpense).toBe(1)
})

test('вклад показывает прогноз достижения цели', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Цели' }).click()

  await expect(page.getByText('Квартира')).toBeVisible()
  await expect(page.getByText(/Прогноз/).first()).toBeVisible()
})

test('непредвиденный расход уменьшает свободные и виден в сводке', async ({ page }) => {
  await reset(page)
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByRole('button', { name: 'Непредвиденный', exact: true }).click()

  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Название').fill('Ремонт стиральной машины')
  await dialog.getByLabel('Сумма непредвиденного расхода').fill('8000')
  await dialog.getByRole('button', { name: 'Добавить расход' }).click()

  await page.waitForFunction(() => {
    const raw = localStorage.getItem('finansy-store')
    if (!raw) return false
    const state = JSON.parse(raw).state as {
      settings?: { month?: string }
      operations?: { kind?: string; amount?: number; unexpected?: boolean; title?: string }[]
    }
    return Boolean(
      state.operations?.some(
        (o) => o.kind === 'expense' && o.unexpected && o.amount === 8000
      )
    )
  })

  await page.reload()
  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Свободные' }).click()
  const unexpectedRow = page.getByText('Ремонт стиральной машины')
  await unexpectedRow.scrollIntoViewIfNeeded()
  await expect(unexpectedRow).toBeVisible()
  await expect(page.getByText('непредвиденный', { exact: true })).toBeVisible()

  await page.getByRole('link', { name: 'Обзор' }).click()
  await expect(page.getByText('Непредвиденные расходы за месяц')).toBeVisible()
  await expect(page.getByText(/−8\s*000\s*₽/).first()).toBeVisible()
  await expect(page.getByText(/51\s*300\s*₽/).first()).toBeVisible()
})

test('все экраны помещаются в 360 px', async ({ page }) => {
  const routes: [string, string][] = [
    ['/#/', 'Обзор'],
    ['/#/finances', 'Финансы'],
    ['/#/goals', 'Цели'],
    ['/#/analytics', 'Аналитика'],
    ['/#/settings', 'Настройки']
  ]

  await page.goto('/')
  await page.evaluate(() => localStorage.clear())

  for (const [route, heading] of routes) {
    await page.goto(route)
    await page.getByRole('heading', { name: heading }).waitFor()
    const width = await page.evaluate(() => document.documentElement.scrollWidth)
    expect(width, route).toBeLessThanOrEqual(360)
  }
})
