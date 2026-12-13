import type { StateStorage } from 'zustand/middleware'

export const STORAGE_KEY = 'finansy-store'
export const HISTORY_THRESHOLD = 2000
const DB_NAME = 'finansy-db'
const STORE_NAME = 'kv'

export type StorageMode = 'indexeddb' | 'localstorage' | 'memory'

interface StorageInfo {
  mode: StorageMode
  bytes: number
  operations: number
  threshold: number
  largeHistory: boolean
  degraded: boolean
  blocked: boolean
  ready: boolean
}

const DB_TIMEOUT = 2500
const TIMED_OUT = Symbol('timed-out')
type TimeoutResult = typeof TIMED_OUT

let mode: StorageMode = 'memory'
let bytes = 0
let operations = 0
let largeHistory = false
let degraded = false
let blocked = false
let ready = false
let dbPromise: Promise<IDBDatabase | null> | null = null
let version = 0
const listeners = new Set<() => void>()

function notify(): void {
  version += 1
  listeners.forEach((listener) => listener())
}

export function subscribeStorage(listener: () => void): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

export function getStorageVersion(): number {
  return version
}

export function getStorageInfo(): StorageInfo {
  return {
    mode,
    bytes,
    operations,
    threshold: HISTORY_THRESHOLD,
    largeHistory,
    degraded,
    blocked,
    ready
  }
}

function withTimeout<T>(
  promise: Promise<T>,
  fallback: T,
  onTimeout?: () => void
): Promise<T | TimeoutResult> {
  return new Promise<T | TimeoutResult>((resolve) => {
    let settled = false
    const timer = setTimeout(() => {
      if (settled) return
      settled = true
      onTimeout?.()
      resolve(TIMED_OUT)
    }, DB_TIMEOUT)

    promise.then(
      (value) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(value)
      },
      () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        resolve(fallback)
      }
    )
  })
}

function hasWindow(): boolean {
  return typeof window !== 'undefined' && typeof document !== 'undefined'
}

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    if (typeof indexedDB === 'undefined') {
      resolve(null)
      return
    }
    try {
      const request = indexedDB.open(DB_NAME, 1)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(STORE_NAME)) db.createObjectStore(STORE_NAME)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => resolve(null)
      request.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

function idbRequest<T>(factory: (store: IDBObjectStore) => IDBRequest<T>): Promise<T | null> {
  return openDb().then(
    (db) =>
      new Promise<T | null>((resolve) => {
        if (!db) {
          resolve(null)
          return
        }
        try {
          const tx = db.transaction(STORE_NAME, 'readwrite')
          const request = factory(tx.objectStore(STORE_NAME))
          request.onsuccess = () => resolve(request.result)
          request.onerror = () => resolve(null)
          tx.onabort = () => resolve(null)
        } catch {
          resolve(null)
        }
      })
  )
}

function idbGet(key: string): Promise<string | null> {
  return idbRequest<string | undefined>((store) => store.get(key) as IDBRequest<string | undefined>).then(
    (value) => (typeof value === 'string' ? value : null)
  )
}

function idbSet(key: string, value: string): Promise<boolean> {
  return idbRequest((store) => store.put(value, key) as IDBRequest<unknown>).then(
    (result) => result !== null
  )
}

function idbRemove(key: string): Promise<boolean> {
  return idbRequest((store) => store.delete(key) as IDBRequest<undefined>).then(
    (result) => result !== null
  )
}

function readLocal(key: string): string | null {
  if (!hasWindow()) return null
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

function writeLocal(key: string, value: string): boolean {
  if (!hasWindow()) return false
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    try {
      window.localStorage.removeItem(key)
    } catch {
      /* пусто */
    }
    return false
  }
}

function removeLocal(key: string): void {
  if (!hasWindow()) return
  try {
    window.localStorage.removeItem(key)
  } catch {
    /* пусто */
  }
}

function countOperations(value: string): number {
  try {
    const parsed = JSON.parse(value) as { state?: { operations?: unknown } }
    return Array.isArray(parsed?.state?.operations) ? parsed.state!.operations!.length : 0
  } catch {
    return 0
  }
}

async function getItem(name: string): Promise<string | null> {
  try {
    const markBlocked = () => {
      if (!blocked) {
        degraded = true
        blocked = true
        notify()
      }
    }
    const db = await withTimeout(openDb(), null, markBlocked)
    if (db === TIMED_OUT) {
      mode = 'memory'
      return null
    }

    const fromDb = await withTimeout(idbGet(name), null, markBlocked)
    if (fromDb === TIMED_OUT) {
      mode = 'memory'
      return null
    }
    if (fromDb !== null) {
      mode = 'indexeddb'
      bytes = fromDb.length
      operations = countOperations(fromDb)
      return fromDb
    }

    const legacy = readLocal(name)
    if (legacy !== null) {
      const migrated = await withTimeout(idbSet(name, legacy), false, markBlocked)
      if (migrated === TIMED_OUT) {
        mode = 'localstorage'
        bytes = legacy.length
        operations = countOperations(legacy)
        return legacy
      }
      mode = migrated ? 'indexeddb' : 'localstorage'
      bytes = legacy.length
      operations = countOperations(legacy)
      return legacy
    }

    mode = db ? 'indexeddb' : 'localstorage'
    return null
  } finally {
    ready = true
    notify()
  }
}

async function setItem(name: string, value: string): Promise<void> {
  try {
    bytes = value.length
    operations = countOperations(value)
    largeHistory = operations > HISTORY_THRESHOLD || value.length > 1_000_000

    if (blocked) {
      mode = 'memory'
      return
    }

    const saved = await withTimeout(idbSet(name, value), false, () => {
      if (!blocked) {
        degraded = true
        blocked = true
        notify()
      }
    })
    if (saved === TIMED_OUT) {
      mode = 'memory'
      return
    }
    if (saved) {
      mode = 'indexeddb'
      if (largeHistory) removeLocal(name)
      else writeLocal(name, value)
      return
    }

    mode = 'localstorage'
    if (!writeLocal(name, value)) mode = 'memory'
  } finally {
    notify()
  }
}

async function removeItem(name: string): Promise<void> {
  try {
    if (blocked) return
    await withTimeout(idbRemove(name), false)
    removeLocal(name)
  } finally {
    notify()
  }
}

export function createAppStorage(): StateStorage {
  return { getItem, setItem, removeItem }
}
