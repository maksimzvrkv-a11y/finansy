import { expect, test } from '@playwright/test'

function accentVar(page: import('@playwright/test').Page): Promise<string> {
  return page.evaluate(() =>
    getComputedStyle(document.documentElement).getPropertyValue('--accent').trim()
  )
}

test('розовая тема выбирается, применяется и сохраняется', async ({ page }) => {
  await page.goto('/#/settings')

  await page.getByRole('radio', { name: 'Тема: Розовый' }).click()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'pink')
  expect(await accentVar(page)).toBe('#c2185b')

  await page.reload()
  await expect(page.locator('html')).toHaveAttribute('data-accent', 'pink')
  await expect(page.getByRole('radio', { name: 'Тема: Розовый' })).toHaveAttribute(
    'aria-checked',
    'true'
  )

  await page.getByRole('tab', { name: 'Тёмная' }).click()
  await expect(page.locator('html')).toHaveClass(/dark/)
  expect(await accentVar(page)).toBe('#ff9ec4')
})

test('доступны несколько тем, включая зелёную и фиолетовую', async ({ page }) => {
  await page.goto('/#/settings')

  for (const [name, id, light] of [
    ['Тема: Синий', 'blue', '#2458d8'],
    ['Тема: Розовый', 'pink', '#c2185b'],
    ['Тема: Зелёный', 'green', '#0b7a4b'],
    ['Тема: Фиолетовый', 'violet', '#6b3fd4'],
    ['Тема: Янтарный', 'amber', '#b45309']
  ] as const) {
    await page.getByRole('radio', { name }).click()
    await expect(page.locator('html')).toHaveAttribute('data-accent', id)
    expect(await accentVar(page)).toBe(light)
  }

  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  expect(width).toBeLessThanOrEqual(360)
})
