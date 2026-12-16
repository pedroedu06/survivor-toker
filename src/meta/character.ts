import { type CharacterId, DEFAULT_CHARACTER, getCharacter } from '../data/characters'
import type { MetaStore } from './save'

let unlockAll = false
/** DEV pick of a character the save does not own (kept in memory only). */
let devPick: CharacterId | null = null

/**
 * DEV (`?debug=1`): every available character counts as owned, without spending coins or writing
 * the save, so the save stays honest once debug is off. Set by `main.ts`.
 */
export function setUnlockAllCharacters(on: boolean) {
  unlockAll = on
  devPick = null
}

/** Currently selected character id (the default one if it is not owned, e.g. picked in DEV). */
export function selectedCharacter(store: MetaStore): CharacterId {
  const id = devPick ?? store.data.character
  return ownsCharacter(store, id) ? id : DEFAULT_CHARACTER
}

/** True when the player owns `id` (starters always; others after `unlockCharacter`; all in DEV). */
export function ownsCharacter(store: MetaStore, id: CharacterId): boolean {
  if (unlockAll && getCharacter(id)?.available) return true
  return store.data.ownedCharacters.includes(id)
}

/**
 * Selects a known, available and owned character and saves. Returns false (no save) for unknown,
 * placeholder or not yet unlocked ids.
 */
export function selectCharacter(store: MetaStore, id: CharacterId): boolean {
  const def = getCharacter(id)
  if (!def?.available || !ownsCharacter(store, def.id)) return false
  if (!store.data.ownedCharacters.includes(def.id)) {
    devPick = def.id // DEV unlock-all: the save never gets an unbought character
    return true
  }
  devPick = null
  void store.save({ character: def.id })
  return true
}

export type UnlockResult = 'ok' | 'owned' | 'unavailable' | 'insufficient'

/**
 * Unlocks a character with wallet coins (price and ownership saved together, so a crash can never
 * take the coins without the character). Placeholders ("???") are 'unavailable' until they exist.
 */
export function unlockCharacter(store: MetaStore, id: CharacterId): UnlockResult {
  const def = getCharacter(id)
  if (!def?.available) return 'unavailable'
  if (ownsCharacter(store, def.id)) return 'owned'
  const coins = store.data.walletCoins
  if (coins < def.unlockPrice) return 'insufficient'
  void store.save({
    walletCoins: coins - def.unlockPrice,
    ownedCharacters: [...store.data.ownedCharacters, def.id],
  })
  return 'ok'
}
