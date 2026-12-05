import { type CardId, DECK_SIZE, sanitizeDeck, starterCards } from '../data/cards'
import { type CharacterId, DEFAULT_CHARACTER, getCharacter } from '../data/characters'
import {
  defaultLoadout,
  getWeapon,
  SLOT_COUNT,
  slotOf,
  type WeaponDef,
  type WeaponId,
} from '../data/weapons'
import { DEFAULT_PLAYER_NAME, sanitizePlayerName } from './profile'

/**
 * Persistent meta save (outside the run): player name and wallet coins. Stored in IndexedDB
 * (browser and Capacitor WebView; never localStorage). Every save has a `version`; `migrate`
 * turns anything older or broken into the current shape.
 */
export const SAVE_VERSION = 6

export type MetaSave = {
  version: typeof SAVE_VERSION
  playerName: string
  /** Persistent coins (lobby wallet). Not the run coins (`world.coins`). */
  walletCoins: number
  /** Persistent gems (lobby premium currency). */
  walletGems: number
  /** Equipped weapon ids, always 3 entries in slot order [primary, secondary, melee]. */
  loadout: WeaponId[]
  /** Total accumulated XP per weapon id (plain numbers; the level is derived, never stored). */
  weaponXp: Partial<Record<WeaponId, number>>
  /** Card ids the player owns (unique, known ids). */
  ownedCards: CardId[]
  /** Equipped deck: up to `DECK_SIZE` unique owned card ids, in slot order. */
  deck: CardId[]
  /** Selected playable character id. */
  character: CharacterId
}

export function defaultSave(): MetaSave {
  return {
    version: SAVE_VERSION,
    playerName: DEFAULT_PLAYER_NAME,
    walletCoins: 0,
    walletGems: 0,
    loadout: defaultLoadout.map((w) => w.id),
    weaponXp: {},
    ownedCards: starterCards.slice(),
    deck: [],
    character: DEFAULT_CHARACTER,
  }
}

/**
 * Validates a stored loadout slot by slot: each entry must be a known weapon id whose `slotOf`
 * equals its index. A bad entry (or a missing one, or a non-array value) takes that slot's
 * default; the other slots keep their value. Entries past index 2 are ignored.
 */
function migrateLoadout(raw: unknown): WeaponId[] {
  const stored = Array.isArray(raw) ? (raw as unknown[]) : []
  return Array.from({ length: SLOT_COUNT }, (_, slot) => {
    const v = stored[slot]
    const def = typeof v === 'string' ? getWeapon(v) : undefined
    return def && slotOf(def) === slot ? def.id : (defaultLoadout[slot] as WeaponDef).id
  })
}

/**
 * Validates stored weapon XP entry by entry: an unknown weapon id is dropped, a value that is not
 * a finite number >= 0 becomes 0. One bad entry never discards the others; a non-object value
 * gives an empty map.
 */
function migrateWeaponXp(raw: unknown): Partial<Record<WeaponId, number>> {
  const out: Partial<Record<WeaponId, number>> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const def = getWeapon(key)
    if (!def) continue
    out[def.id] = typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : 0
  }
  return out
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
  // v4 -> v5: `walletGems` added; older saves start at 0.
  const gems = r.walletGems
  if (typeof gems === 'number' && Number.isFinite(gems)) {
    out.walletGems = Math.max(0, Math.floor(gems))
  }
  // v1 -> v2: `loadout` added; a v1 save has none and gets the default.
  out.loadout = migrateLoadout(r.loadout)
  // v2 -> v3: `weaponXp` added; a v1 or v2 save has none and gets an empty map. Still one
  // IndexedDB key, so the database version does not change.
  out.weaponXp = migrateWeaponXp(r.weaponXp)
  // v3 -> v4: `ownedCards` and `deck` added. Unknown or repeated ids are dropped one by one; an
  // older save gets the starter cards and an empty deck. Starter cards are always owned (test
  // grant until cards can be obtained), and the deck only keeps owned cards.
  const owned = sanitizeDeck(r.ownedCards, undefined, Number.POSITIVE_INFINITY)
  for (const id of starterCards) if (!owned.includes(id)) owned.push(id)
  out.ownedCards = owned
  out.deck = sanitizeDeck(r.deck, owned, DECK_SIZE)
  // v5 -> v6: `character` added; keep only a known and available character id, else default.
  if (typeof r.character === 'string') {
    const def = getCharacter(r.character)
    if (def?.available) out.character = def.id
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
      // The save is a single key, so bumping SAVE_VERSION (handled by `migrate`) is enough: the
      // IndexedDB database version stays 1 and no schema upgrade is needed for new fields.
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
