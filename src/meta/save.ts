import { type CardId, DECK_SIZE, sanitizeDeck, starterCards } from '../data/cards'
import {
  type CharacterId,
  DEFAULT_CHARACTER,
  getCharacter,
  STARTER_CHARACTERS,
} from '../data/characters'
import {
  DEFAULT_DIFFICULTY,
  DEFAULT_MENU_MAP,
  DEFAULT_MODE,
  type DifficultyId,
  difficulties,
  type MenuMapId,
  type ModeId,
  menuMaps,
  modes,
} from '../data/modes'
import { CRATE_RARITIES } from '../data/runReward'
import { isWeaponSkinId, STARTER_WEAPONS, type WeaponSkinId } from '../data/unlocks'
import { isModLevel, type ModId, sanitizeEquippedMods } from '../data/weaponMods'
import {
  defaultLoadout,
  getWeapon,
  SLOT_COUNT,
  slotOf,
  type WeaponDef,
  type WeaponId,
} from '../data/weapons'
import { DEFAULT_PLAYER_NAME, sanitizePlayerName } from './profile'
import type { PendingCrate } from './runCrate'

/**
 * Persistent meta save (outside the run): player name and wallet coins. Stored in IndexedDB
 * (browser and Capacitor WebView; never localStorage). Every save has a `version`; `migrate`
 * turns anything older or broken into the current shape.
 */
export const SAVE_VERSION = 12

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
  /** Selected playable character id (always owned and available). */
  character: CharacterId
  /** Characters the player owns (starters always included; others are unlocked with coins). */
  ownedCharacters: CharacterId[]
  /** Bought mod slots per weapon id: the track levels (5, 10, ..., 50), unique and ascending. */
  ownedMods: Partial<Record<WeaponId, number[]>>
  /**
   * Equipped mods per weapon id (MODIFICAR): up to 5 known mods of the weapon's class, one per
   * group. Ownership is checked when a run starts (`equippedModsFor`), so a DEV pick stays harmless.
   */
  equippedMods: Partial<Record<WeaponId, ModId[]>>
  /** Mode, map and difficulty picked in the mode screen (always available ones). */
  mode: ModeId
  menuMap: MenuMapId
  difficulty: DifficultyId
  /** Highest round reached per difficulty (missing = never played). */
  bestRounds: Partial<Record<DifficultyId, number>>
  /** Weapons the player owns (starters always included; others from crates or bought). */
  ownedWeapons: WeaponId[]
  /** Weapon skins the player owns (their looks are not made yet). */
  ownedWeaponSkins: WeaponSkinId[]
  /** Crates of finished runs waiting to be opened in the lobby, oldest first. */
  pendingCrates: PendingCrate[]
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
    ownedCharacters: STARTER_CHARACTERS.slice(),
    ownedMods: {},
    equippedMods: {},
    mode: DEFAULT_MODE,
    menuMap: DEFAULT_MENU_MAP,
    difficulty: DEFAULT_DIFFICULTY,
    bestRounds: {},
    ownedWeapons: STARTER_WEAPONS.slice(),
    ownedWeaponSkins: [],
    pendingCrates: [],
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

/** Known, unique character ids, plus the starters (always owned). */
function migrateOwnedCharacters(raw: unknown): CharacterId[] {
  const out: CharacterId[] = STARTER_CHARACTERS.slice()
  if (!Array.isArray(raw)) return out
  for (const v of raw) {
    const def = typeof v === 'string' ? getCharacter(v) : undefined
    if (def && !out.includes(def.id)) out.push(def.id)
  }
  return out
}

/**
 * Bought mod slots, entry by entry: unknown weapon ids are dropped, and each list keeps only
 * unique track levels (5, 10, ..., 50), sorted. An empty list is dropped.
 */
function migrateOwnedMods(raw: unknown): Partial<Record<WeaponId, number[]>> {
  const out: Partial<Record<WeaponId, number[]>> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const def = getWeapon(key)
    if (!def || !Array.isArray(v)) continue
    const levels = [
      ...new Set(v.filter((l): l is number => typeof l === 'number' && isModLevel(l, def))),
    ]
    if (levels.length > 0) out[def.id] = levels.sort((a, b) => a - b)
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
  // older save gets the starter cards and an empty deck. Starter cards are always owned; the deck
  // is checked against the owned ones when it is read (`equippedDeck`), so a DEV pick is harmless.
  // v10 -> v11: cards and weapons became unlocks. Before that every save owned all the cards (test
  // grant), so older saves go back to the starters.
  const locked = typeof r.version === 'number' && r.version >= 11
  const owned = sanitizeDeck(locked ? r.ownedCards : [], undefined, Number.POSITIVE_INFINITY)
  for (const id of starterCards) if (!owned.includes(id)) owned.push(id)
  out.ownedCards = owned
  out.deck = sanitizeDeck(r.deck, undefined, DECK_SIZE)
  // v6 -> v7: `ownedCharacters` and `ownedMods` added (bought with wallet coins). Older saves own
  // only the starter characters and no mods.
  out.ownedCharacters = migrateOwnedCharacters(r.ownedCharacters)
  out.ownedMods = migrateOwnedMods(r.ownedMods)
  // v5 -> v6: `character` added; keep only a known, available and owned id, else default.
  if (typeof r.character === 'string') {
    const def = getCharacter(r.character)
    if (def?.available && out.ownedCharacters.includes(def.id)) out.character = def.id
  }
  // v7 -> v8: `mode`, `menuMap` and `difficulty` added (mode screen). Unknown or locked ids
  // fall back to the defaults.
  const mode = modes.find((m) => m.id === r.mode)
  if (mode?.available) out.mode = mode.id
  const map = menuMaps.find((m) => m.id === r.menuMap)
  if (map?.available) out.menuMap = map.id
  const diff = difficulties.find((d) => d.id === r.difficulty)
  if (diff) out.difficulty = diff.id
  // v8 -> v9: `equippedMods` added (weapon mods). Each list is sanitized on its own.
  out.equippedMods = migrateEquippedMods(r.equippedMods)
  // v9 -> v10: `bestRounds` added; older saves have no records.
  out.bestRounds = migrateBestRounds(r.bestRounds)
  // v10 -> v11: `ownedWeapons` and `pendingCrates` added; older saves own only the starters.
  out.ownedWeapons = migrateOwnedWeapons(r.ownedWeapons)
  // v11 -> v12: `ownedWeaponSkins` added; older saves have none.
  out.ownedWeaponSkins = migrateOwnedWeaponSkins(r.ownedWeaponSkins)
  out.pendingCrates = migratePendingCrates(r.pendingCrates)
  return out
}

/** Known, unique weapon ids, plus the starters (always owned). */
function migrateOwnedWeapons(raw: unknown): WeaponId[] {
  const out = STARTER_WEAPONS.slice()
  if (!Array.isArray(raw)) return out
  for (const v of raw) {
    const def = typeof v === 'string' ? getWeapon(v) : undefined
    if (def && !out.includes(def.id)) out.push(def.id)
  }
  return out
}

/** Known, unique weapon skin ids. */
function migrateOwnedWeaponSkins(raw: unknown): WeaponSkinId[] {
  if (!Array.isArray(raw)) return []
  return [
    ...new Set(raw.filter((v): v is WeaponSkinId => typeof v === 'string' && isWeaponSkinId(v))),
  ]
}

/** Crates of a known rarity; bad amounts become 0. */
function migratePendingCrates(raw: unknown): PendingCrate[] {
  if (!Array.isArray(raw)) return []
  const count = (v: unknown) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(0, Math.floor(v)) : 0
  const out: PendingCrate[] = []
  for (const v of raw) {
    if (!v || typeof v !== 'object') continue
    const c = v as Record<string, unknown>
    const rarity = CRATE_RARITIES.find((id) => id === c.rarity)
    if (!rarity) continue
    out.push({ rarity, coins: count(c.coins), gems: count(c.gems), seed: count(c.seed) })
  }
  return out
}

/** Known difficulties with a positive round; anything else is dropped, one by one. */
function migrateBestRounds(raw: unknown): Partial<Record<DifficultyId, number>> {
  const out: Partial<Record<DifficultyId, number>> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const { id } of difficulties) {
    const v = (raw as Record<string, unknown>)[id]
    if (typeof v === 'number' && Number.isFinite(v) && v >= 1) out[id] = Math.floor(v)
  }
  return out
}

/** Per weapon: known mods of its class, unique, one per group, at most 5. Empty lists dropped. */
function migrateEquippedMods(raw: unknown): Partial<Record<WeaponId, ModId[]>> {
  const out: Partial<Record<WeaponId, ModId[]>> = {}
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out
  for (const [key, v] of Object.entries(raw as Record<string, unknown>)) {
    const def = getWeapon(key)
    if (!def || !Array.isArray(v)) continue
    // The cutlass's level 50 mod changed (2026-12-21): whoever had the fury gets the ghost crew.
    const ids = sanitizeEquippedMods(
      def,
      v.map((id) => (id === 'cutlass_fury' ? 'cutlass_crew' : id)),
    )
    if (ids.length) out[def.id] = ids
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
