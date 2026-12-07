import { type CharacterId, getCharacter } from '../data/characters'
import type { MetaStore } from './save'

/** Currently selected character id. */
export function selectedCharacter(store: MetaStore): CharacterId {
  return store.data.character
}

/** True when the player owns `id` (starters always; others after `unlockCharacter`). */
export function ownsCharacter(store: MetaStore, id: CharacterId): boolean {
  return store.data.ownedCharacters.includes(id)
}

/**
 * Selects a known, available and owned character and saves. Returns false (no save) for unknown,
 * placeholder or not yet unlocked ids.
 */
export function selectCharacter(store: MetaStore, id: CharacterId): boolean {
  const def = getCharacter(id)
  if (!def?.available || !ownsCharacter(store, def.id)) return false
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
