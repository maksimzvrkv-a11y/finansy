import { expect, test } from '@playwright/test'

function accentVar(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  )
}

function bgVar(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()
  )
}

test('розовая тема выбирается, применяется и сохраняется', async ({ page }) => {
  await page.goto('/#/settings')

  await page.getByRole('radio', { name: 'Тема: Розовый' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'pink')
  expect(await accentVar(page)).toBe('#c2185b')
  expect(await bgVar(page)).toBe('#fbf3f7')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#fbf3f7')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'pink')
  await expect(page.getByRole('radio', { name: 'Тема: Розовый' })).toHaveAttribute(
    'aria-checked',
    'true'
  )
  expect(await bgVar(page)).toBe('#fbf3f7')

  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  expect(await accentVar(page)).toBe('#ff9ec4')
  expect(await bgVar(page)).toBe('#1a1016')
  await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', '#1a1016')
})

test('доступны несколько тем, включая зелёную и фиолетовую', async ({ page }) => {
  await page.goto('/#/settings')

  for (const [name, id, light, bg] of [
    ['Тема: Синий', 'blue', '#2458d8', '#f5f7fa'],
    ['Тема: Розовый', 'pink', '#c2185b', '#fbf3f7'],
    ['Тема: Зелёный', 'green', '#0b7a4b', '#f2f8f4'],
    ['Тема: Фиолетовый', 'violet', '#6b3fd4', '#f6f3fb'],
    ['Тема: Янтарный', 'amber', '#b45309', '#fdf8f1']
  ] as const) {
    await page.getByRole('radio', { name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-accent', id)
    expect(await accentVar(page)).toBe(light)
    expect(await bgVar(page)).toBe(bg)
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', bg)
  }

  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(360)
})

test('тёмные темы меняют фон', async ({ page }) => {
  await page.goto('/#/settings')
  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)

  for (const [name, id, bg] of [
    ['Тема: Синий', 'blue', '#0e131c'],
    ['Тема: Розовый', 'pink', '#1a1016'],
    ['Тема: Зелёный', 'green', '#0d1713'],
    ['Тема: Фиолетовый', 'violet', '#130f1e'],
    ['Тема: Янтарный', 'amber', '#18130c']
  ] as const) {
    await page.getByRole('radio', { name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-accent', id)
    expect(await bgVar(page)).toBe(bg)
    await expect(page.locator('meta[name="theme-color"]')).toHaveAttribute('content', bg)
  }
})
