import { createDefaultSave, migrateSave, type SaveData } from './save'

const DB_NAME = 'survivor-toker'
const DB_VERSION = 1
const STORE_NAME = 'meta'
const SAVE_KEY = 'save'

let dbPromise: Promise<IDBDatabase | null> | null = null
let memoryFallback: SaveData | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null)
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION)
      req.onupgradeneeded = () => {
        const db = req.result
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME)
        }
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

/** Loads the player's persistent save from IndexedDB (never localStorage), running migrations. */
export async function loadSave(): Promise<SaveData> {
  const db = await openDb()
  if (!db) {
    if (!memoryFallback) memoryFallback = createDefaultSave()
    return { ...memoryFallback }
  }
  const raw = await new Promise<unknown>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly')
      const req = tx.objectStore(STORE_NAME).get(SAVE_KEY)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  const migrated = migrateSave(raw)
  memoryFallback = { ...migrated }
  // Persist migrated/default record if nothing was saved or an older version was upgraded.
  const rawVersion =
    raw && typeof raw === 'object' ? (raw as Record<string, unknown>).version : undefined
  if (rawVersion !== migrated.version) {
    await persistSave(migrated)
  }
  return migrated
}

/** Persists the player's save to IndexedDB (never localStorage). */
export async function persistSave(data: SaveData): Promise<void> {
  const clean = migrateSave(data)
  memoryFallback = { ...clean }
  const db = await openDb()
  if (!db) return
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite')
      tx.objectStore(STORE_NAME).put(clean, SAVE_KEY)
      tx.oncomplete = () => resolve()
      tx.onerror = () => resolve()
      tx.onabort = () => resolve()
    } catch {
      resolve()
    }
  })
}
