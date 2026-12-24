import {
  type DifficultyId,
  difficulties,
  type MenuMapId,
  type ModeId,
  menuMaps,
  modes,
} from '../data/modes'
import type { MetaStore } from './save'

/** What the mode screen picks: mode, map and difficulty (saved; read by JOGAR). */
export type MatchSetup = { mode: ModeId; map: MenuMapId; difficulty: DifficultyId }

export function selectedSetup(store: MetaStore): MatchSetup {
  const d = store.data
  return { mode: d.mode, map: d.menuMap, difficulty: d.difficulty }
}

/** Saves a setup. False (no save) if the mode or map is locked or an id is unknown. */
export function selectSetup(store: MetaStore, setup: MatchSetup): boolean {
  const mode = modes.find((m) => m.id === setup.mode)
  const map = menuMaps.find((m) => m.id === setup.map)
  const diff = difficulties.find((x) => x.id === setup.difficulty)
  if (!mode?.available || !map?.available || !diff) return false
  void store.save({ mode: mode.id, menuMap: map.id, difficulty: diff.id })
  return true
}
