import { Buffer } from 'node:buffer'
import { expect, test, type Page } from '@playwright/test'

async function addExpense(page: Page, category: string, amount: string) {
  await page.goto('/#/finances')
  await page.getByRole('button', { name: 'Обязательные' }).click()
  await page.getByRole('button', { name: 'Добавить расход' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Категория').fill(category)
  await dialog.getByLabel('Сумма расхода').fill(amount)
  await dialog.getByRole('button', { name: 'Добавить расход' }).click()
  await expect(dialog).toHaveCount(0)
}

test('импорт показывает понятные ошибки валидации', async ({ page }) => {
  await page.goto('/#/settings')

  const input = page.locator('input[type=file]')
  await input.setInputFiles({
    name: 'bad.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      '{"version":5,"accounts":[{"id":"a","bank":1,"kind":"вклад","name":"Счёт"}]}'
    )
  })

  await expect(page.getByText('Файл не импортирован')).toBeVisible()
  await expect(page.getByText('счета → №1 → банк: ожидается строка')).toBeVisible()

  await input.setInputFiles({
    name: 'bad-kind.json',
    mimeType: 'application/json',
    buffer: Buffer.from(
      '{"version":5,"accounts":[{"id":"a","bank":"Банк","kind":"крипта","name":"Счёт"}]}'
    )
  })
  await expect(page.getByText(/недопустимое значение/)).toBeVisible()
})

test('импорт не затирает данные без подтверждения', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await page.waitForFunction(() => localStorage.getItem('finansy-store') !== null)

  const data = await page.evaluate(() => {
    const raw = localStorage.getItem('finansy-store')
    return raw ? JSON.parse(raw).state : null
  })
  expect(data).not.toBeNull()
  data.goals[0].name = 'Не должен появиться'

  await page.locator('input[type=file]').setInputFiles({
    name: 'backup.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(data))
  })

  await expect(page.getByText('Текущие данные будут заменены')).toBeVisible()
  await page.getByRole('button', { name: 'Отмена' }).click()
  await page.getByRole('link', { name: 'Цели' }).click()
  await expect(page.getByText('Не должен появиться')).toHaveCount(0)
})

test('данные сохраняются после перезагрузки в IndexedDB', async ({ page }) => {
  await addExpense(page, 'Аптека', '300')
  await expect(page.getByText('Аптека', { exact: true })).toBeVisible()

  await page.reload()
  await page.getByRole('button', { name: 'Обязательные' }).click()
  await expect(page.getByText('Аптека', { exact: true })).toBeVisible()

  const inIndexedDb = await page.evaluate(async () => {
    const db = await new Promise<IDBDatabase | null>((resolve) => {
      const request = indexedDB.open('finansy-db')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
    })
    if (!db) return false
    return new Promise<boolean>((resolve) => {
      const tx = db.transaction('kv', 'readonly')
      const request = tx.objectStore('kv').get('finansy-store')
      request.onsuccess = () =>
        resolve(typeof request.result === 'string' && request.result.includes('Аптека'))
      request.onerror = () => resolve(false)
    })
  })

  expect(inIndexedDb).toBe(true)
})

test('сверка счетов видна в переводах и сходится', async ({ page }) => {
  await page.goto('/#/finances')
  await page.getByRole('button', { name: 'Переводы' }).click()
  await expect(page.getByText('Проверка разнесения')).toBeVisible()
  await expect(page.getByText('всё разнесено')).toBeVisible()
  await expect(page.getByText('Остатки по счетам')).toBeVisible()
})

test('лимит свободных трат предупреждает о превышении', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('button', { name: 'Лимит', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel(/Категория свободных трат/).fill('Кафе')
  await dialog.getByLabel('Лимит категории').fill('1000')
  await dialog.getByRole('button', { name: 'Добавить лимит' }).click()

  await page.goto('/#/finances')
  await page.getByRole('button', { name: 'Свободные' }).click()
  await page.getByLabel('Категория свободной траты').selectOption('Кафе')
  await page.getByLabel('Сумма свободной траты').fill('1200')
  await page.getByRole('button', { name: 'Добавить', exact: true }).click()

  await expect(page.getByText('Лимиты категорий')).toBeVisible()
  await expect(page.getByText('превышен')).toBeVisible()
})
