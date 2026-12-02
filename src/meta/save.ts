import { DEFAULT_PLAYER_NAME, sanitizePlayerName } from './profile'

/**
 * Persistent meta save (outside the run): player name and wallet coins. Stored in IndexedDB
 * (browser and Capacitor WebView; never localStorage). Every save has a `version`; `migrate`
 * turns anything older or broken into the current shape.
 */
export const SAVE_VERSION = 1

export type MetaSave = {
  version: typeof SAVE_VERSION
  playerName: string
  /** Persistent coins (lobby wallet). Not the run coins (`world.coins`). */
  walletCoins: number
}

export function defaultSave(): MetaSave {
  return { version: SAVE_VERSION, playerName: DEFAULT_PLAYER_NAME, walletCoins: 0 }
}

/**
 * Any stored value -> a valid current save. Missing / wrong fields get the defaults. Old
 * versions are upgraded step by step here (v0 = saves without `version`, same fields).
 */
export function migrate(raw: unknown): MetaSave {
  const out = defaultSave()
  if (!raw || typeof raw !== 'object') return out
  const r = raw as Record<string, unknown>
  // v0 -> v1: same fields, only the version was added.
  if (typeof r.playerName === 'string') out.playerName = sanitizePlayerName(r.playerName)
  const coins = r.walletCoins
  if (typeof coins === 'number' && Number.isFinite(coins)) {
    out.walletCoins = Math.max(0, Math.floor(coins))
  }
  return out
}

/** Where the save bytes live (IndexedDB in the game, memory in tests). */
export type SaveBackend = {
  read(): Promise<unknown>
  write(value: MetaSave): Promise<void>
}

export type MetaStore = {
  /** Current save (defaults until `load` resolves). */
  readonly data: MetaSave
  load(): Promise<MetaSave>
  /** Merges, validates and writes. Writes are serialized (last one wins). */
  save(patch: Partial<Omit<MetaSave, 'version'>>): Promise<void>
}

export function createMetaStore(backend: SaveBackend): MetaStore {
  let data = defaultSave()
  let queue: Promise<void> = Promise.resolve()
  return {
    get data() {
      return data
    },
    async load() {
      try {
        data = migrate(await backend.read())
      } catch (e) {
        console.error('Save could not be read; using defaults', e)
        data = defaultSave()
      }
      return data
    },
    save(patch) {
      data = migrate({ ...data, ...patch })
      const snapshot = { ...data }
      queue = queue
        .then(() => backend.write(snapshot))
        .catch((e: unknown) => console.error('Save could not be written', e))
      return queue
    },
  }
}

export function memoryBackend(initial?: unknown): SaveBackend & { value: unknown } {
  const b = {
    value: initial,
    read: async () => b.value,
    write: async (v: MetaSave) => {
      b.value = structuredClone(v)
    },
  }
  return b
}

const DB_NAME = 'survivor-toker'
const STORE = 'meta'
const KEY = 'save'

/** IndexedDB backend (one object store, one key). Falls back to memory if IndexedDB is missing. */
export function indexedDbBackend(): SaveBackend {
  if (typeof indexedDB === 'undefined') return memoryBackend()
  let dbPromise: Promise<IDBDatabase> | null = null
  const db = () => {
    dbPromise ??= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE)
      }
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => reject(req.error)
    })
    return dbPromise
  }
  const run = <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>) =>
    db().then(
      (d) =>
        new Promise<T>((resolve, reject) => {
          const req = fn(d.transaction(STORE, mode).objectStore(STORE))
          req.onsuccess = () => resolve(req.result)
          req.onerror = () => reject(req.error)
        }),
    )
  return {
    read: () => run('readonly', (s) => s.get(KEY)),
    write: (value) => run('readwrite', (s) => s.put(value, KEY)).then(() => undefined),
  }
}
