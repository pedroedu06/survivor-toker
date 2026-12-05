import { type CharacterId, getCharacter } from '../data/characters'
import type { MetaStore } from './save'

/** Currently selected character id. */
export function selectedCharacter(store: MetaStore): CharacterId {
  return store.data.character
}

/** Selects a known, available character and saves. Returns false (no save) for unknown/locked ids. */
export function selectCharacter(store: MetaStore, id: CharacterId): boolean {
  const def = getCharacter(id)
  if (!def?.available) return false
  void store.save({ character: def.id })
  return true
}
