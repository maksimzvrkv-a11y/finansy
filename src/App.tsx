import { lazy, Suspense, useEffect, useState } from 'react'
import { HashRouter, Route, Routes, useLocation } from 'react-router-dom'
import { useStore } from './store/useStore'
import { showDueReminders } from './lib/reminders'
import { ToastProvider } from './components/ui'
import { TabBar } from './components/TabBar'
import { PwaStatus } from './components/PwaStatus'
import { Overview } from './pages/Overview'
import { Finances } from './pages/Finances'
import { Goals } from './pages/Goals'
import { Settings } from './pages/Settings'

const Analytics = lazy(() =>
  import('./pages/Analytics').then((module) => ({ default: module.Analytics }))
)

function ScrollToTop() {
  const { pathname } = useLocation()
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [pathname])
  return null
}

function useHydrated(): boolean {
  const [hydrated, setHydrated] = useState(() => useStore.persist.hasHydrated())

  useEffect(() => {
    const unsubscribe = useStore.persist.onFinishHydration(() => setHydrated(true))
    setHydrated(useStore.persist.hasHydrated())
    return unsubscribe
  }, [])

  return hydrated
}

export function App() {
  const theme = useStore((s) => s.settings.theme)
  const accent = useStore((s) => s.settings.accent)
  const hydrated = useHydrated()

  useEffect(() => {
    const root = document.documentElement
    root.classList.toggle('dark', theme === 'dark')
    root.dataset.accent = accent
    const meta = document.querySelector('meta[name="theme-color"]')
    const bg = getComputedStyle(root).getPropertyValue('--bg').trim()
    meta?.setAttribute('content', bg || (theme === 'dark' ? '#0e131c' : '#f5f7fa'))
  }, [theme, accent])

  useEffect(() => {
    if (!hydrated) return
    let active = true

    const check = () => {
      if (!active) return
      void showDueReminders(useStore.getState())
    }

    check()

    useStore.getState().accrueAllInterest()
    const interval = window.setInterval(check, 15 * 60 * 1000)
    const onVisible = () => {
      if (document.visibilityState === 'visible') check()
    }

    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('focus', onVisible)

    return () => {
      active = false
      window.clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('focus', onVisible)
    }
  }, [hydrated])

  if (!hydrated) {
    return (
      <div className="grid min-h-[60vh] place-items-center px-6 text-center">
        <p className="text-[13px] text-ink-faint" role="status">
          Загружаем данные с устройства…
        </p>
      </div>
    )
  }

  return (
    <ToastProvider>
      <HashRouter>
        <ScrollToTop />
        <div className="mx-auto min-h-full w-full max-w-[480px] px-4 pb-[calc(88px+env(safe-area-inset-bottom))] pt-[calc(14px+env(safe-area-inset-top))]">
          <PwaStatus />
          <Suspense
            fallback={
              <div className="grid min-h-[40vh] place-items-center px-6 text-center">
                <p className="text-[13px] text-ink-faint" role="status">
                  Загружаем аналитику…
                </p>
              </div>
            }
          >
            <Routes>
              <Route path="/" element={<Overview />} />
              <Route path="/finances" element={<Finances />} />
              <Route path="/goals" element={<Goals />} />
              <Route path="/analytics" element={<Analytics />} />
              <Route path="/settings" element={<Settings />} />
              <Route path="*" element={<Overview />} />
            </Routes>
          </Suspense>
        </div>
        <TabBar />
      </HashRouter>
    </ToastProvider>
  )
}
