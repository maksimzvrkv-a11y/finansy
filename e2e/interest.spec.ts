import { expect, test } from '@playwright/test'

test('вклад 14% годовых: автоначисление и подпись', async ({ page }) => {
  await page.goto('/#/goals')
  await expect(page.getByText('14% годовых').first()).toBeVisible()
  await expect(page.getByText('Проценты начисляются автоматически').first()).toBeVisible()

  await page.getByRole('link', { name: 'Финансы' }).click()
  await page.getByRole('button', { name: 'Предыдущий месяц' }).first().click()
  await page.getByRole('button', { name: 'История' }).click()
  await expect(page.getByText('Проценты', { exact: true }).first()).toBeVisible()
  await expect(page.getByText('Проценты по вкладу').first()).toBeVisible()
})