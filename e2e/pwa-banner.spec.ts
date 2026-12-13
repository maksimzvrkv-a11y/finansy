import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

const swPath = path.join(process.cwd(), 'dist', 'sw.js')

test.use({ serviceWorkers: 'allow' })

test('PWA: новая сборка → баннер «Обновить» → перезагрузка', async ({ page }) => {
  expect(fs.existsSync(swPath)).toBe(true)

  await page.goto('/')
  const active = await page.evaluate(async () => {
    const registration = await navigator.serviceWorker.ready
    return registration.active !== null
  })
  expect(active).toBe(true)

  const original = fs.readFileSync(swPath, 'utf8')
  fs.writeFileSync(swPath, `${original}\n// e2e-update-${Date.now()}\n`)

  try {
    await page.getByRole('link', { name: 'Настройки' }).click()
    await page.evaluate(() => sessionStorage.setItem('pwa-reloaded', '0'))

    await page.getByRole('button', { name: 'Проверить обновление' }).click()
    await expect(page.getByTestId('pwa-update-banner')).toBeVisible({ timeout: 30_000 })

    await page.evaluate(() => sessionStorage.setItem('pwa-reloaded', '1'))
    const reloaded = page.waitForEvent('load', { timeout: 30_000 })
    await page.getByTestId('pwa-update-button').click()
    await reloaded

    await expect(page.getByTestId('pwa-update-banner')).toHaveCount(0)
    expect(await page.evaluate(() => sessionStorage.getItem('pwa-reloaded'))).toBe('1')
  } finally {
    fs.writeFileSync(swPath, original)
  }
})
