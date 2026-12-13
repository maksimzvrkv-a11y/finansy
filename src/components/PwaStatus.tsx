import { useEffect, useState, useSyncExternalStore } from 'react'
import { useRegisterSW } from 'virtual:pwa-register/react'
import { getStorageInfo, getStorageVersion, subscribeStorage } from '../lib/storage'
import { Button } from './ui'

export function PwaStatus() {
  const [online, setOnline] = useState(
    typeof navigator === 'undefined' ? true : navigator.onLine
  )
  const [hideReady, setHideReady] = useState(false)
  useSyncExternalStore(subscribeStorage, getStorageVersion, getStorageVersion)
  const storage = getStorageInfo()
  const storageWarning =
    storage.ready && (storage.mode === 'memory' || storage.degraded || storage.blocked)

  const {
    needRefresh: [needRefresh],
    offlineReady: [offlineReady],
    updateServiceWorker
  } = useRegisterSW({ immediate: true })

  const applyUpdate = async () => {
    try {
      await updateServiceWorker(false)
    } finally {
      window.setTimeout(() => window.location.reload(), 400)
    }
  }

  useEffect(() => {
    const goOnline = () => setOnline(true)
    const goOffline = () => setOnline(false)
    window.addEventListener('online', goOnline)
    window.addEventListener('offline', goOffline)
    return () => {
      window.removeEventListener('online', goOnline)
      window.removeEventListener('offline', goOffline)
    }
  }, [])

  if (online && !needRefresh && (!offlineReady || hideReady) && !storageWarning) return null

  return (
    <div className="mb-3 space-y-2">
      {storageWarning && (
        <div className="rounded-xl border border-line bg-bad-soft px-3 py-2 text-[11.5px] leading-snug text-bad">
          {storage.blocked
            ? 'Не удалось загрузить или сохранить данные. Изменения сейчас не сохраняются; перезагрузите приложение, чтобы попробовать снова.'
            : storage.mode === 'memory'
              ? 'Данные не сохраняются на устройстве. Сделайте экспорт JSON в настройках.'
              : 'Часть данных не сохраняется. Сделайте экспорт JSON в настройках.'}
        </div>
      )}

      {!online && (
        <div className="rounded-xl border border-line bg-warn-soft px-3 py-2 text-[11.5px] leading-snug text-warn">
          Офлайн-режим. Данные сохраняются на устройстве, сеть не используется.
        </div>
      )}

      {needRefresh && (
        <div
          data-testid="pwa-update-banner"
          className="flex items-center justify-between gap-3 rounded-xl border border-line bg-accent-soft px-3 py-2"
        >
          <span className="text-[11.5px] leading-snug text-accent">
            Доступно обновление приложения
          </span>
          <Button
            size="sm"
            variant="primary"
            data-testid="pwa-update-button"
            onClick={() => void applyUpdate()}
          >
            Обновить
          </Button>
        </div>
      )}

      {offlineReady && !needRefresh && !hideReady && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-line bg-ok-soft px-3 py-2">
          <span className="text-[11.5px] leading-snug text-ok">
            Готово к работе офлайн
          </span>
          <Button size="sm" variant="ghost" onClick={() => setHideReady(true)}>
            Скрыть
          </Button>
        </div>
      )}
    </div>
  )
}
