import fs from 'node:fs'
import path from 'node:path'
import { expect, test } from '@playwright/test'

test('PWA: манифест и service worker собраны', () => {
  const dist = path.join(process.cwd(), 'dist')
  const manifestPath = path.join(dist, 'manifest.webmanifest')
  const swPath = path.join(dist, 'sw.js')

  expect(fs.existsSync(manifestPath)).toBe(true)
  expect(fs.existsSync(swPath)).toBe(true)

  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8')) as {
    name: string
    display: string
    theme_color: string
    icons: { src: string }[]
  }
  expect(manifest.name).toBe('Финансы')
  expect(manifest.display).toBe('standalone')
  expect(manifest.theme_color).toBe('#f5f7fa')
  expect(manifest.icons.length).toBeGreaterThanOrEqual(3)

  const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  expect(html).toContain('apple-mobile-web-app-capable')
  expect(html).toContain('apple-mobile-web-app-status-bar-style')

  const sw = fs.readFileSync(swPath, 'utf8')
  expect(sw.length).toBeGreaterThan(1000)
})
