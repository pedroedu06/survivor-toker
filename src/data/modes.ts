/**
 * Game modes (see "Modes and rewards" and "Lobby" in DESIGN.md). [provisional] Today the game
 * only has endless rounds on start_base = Infinity without the difficulty choice, so it is the
 * only mode that can be picked. Story and Rush show locked ("Em breve").
 */
export type ModeId = 'story' | 'rush' | 'infinity'

export type GameMode = {
  id: ModeId
  /** Name shown in the lobby (Portuguese UI text). */
  name: string
  /** Short extra line in the list. */
  detail: string
  available: boolean
}

export const modes: readonly GameMode[] = [
  { id: 'story', name: 'História', detail: 'Missões e chefes', available: false },
  { id: 'rush', name: 'Rush', detail: '100 rodadas', available: false },
  { id: 'infinity', name: 'Infinito', detail: 'Rodadas sem fim', available: true },
]

export const DEFAULT_MODE: ModeId = 'infinity'

export function getMode(id: ModeId): GameMode {
  return modes.find((m) => m.id === id) ?? (modes[modes.length - 1] as GameMode)
}

/** Difficulty picked in the mode screen. [open] What each one changes in the run (next step). */
export type DifficultyId = 'easy' | 'normal' | 'hard' | 'ultra'

export type Difficulty = { id: DifficultyId; name: string }

export const difficulties: readonly Difficulty[] = [
  { id: 'easy', name: 'Fácil' },
  { id: 'normal', name: 'Médio' },
  { id: 'hard', name: 'Difícil' },
  { id: 'ultra', name: 'Ultra difícil' },
]

export const DEFAULT_DIFFICULTY: DifficultyId = 'normal'

export function getDifficulty(id: DifficultyId): Difficulty {
  return difficulties.find((d) => d.id === id) ?? (difficulties[1] as Difficulty)
}

/** Maps listed in the mode screen (5 at launch; only the Forest exists today). */
export type MenuMapId = 'forest' | 'snow' | 'map3' | 'map4' | 'map5'

export type MenuMap = {
  id: MenuMapId
  name: string
  available: boolean
  /** Key in `maps` (data/maps.ts) the run loads; null while the map is not made. */
  mapId: string | null
}

export const menuMaps: readonly MenuMap[] = [
  { id: 'forest', name: 'Floresta', available: true, mapId: 'startBase' },
  { id: 'snow', name: 'Gelo', available: true, mapId: 'snowBase' },
  { id: 'map3', name: '???', available: false, mapId: null },
  { id: 'map4', name: '???', available: false, mapId: null },
  { id: 'map5', name: '???', available: false, mapId: null },
]

export const DEFAULT_MENU_MAP: MenuMapId = 'forest'

export function getMenuMap(id: MenuMapId): MenuMap {
  return menuMaps.find((m) => m.id === id) ?? (menuMaps[0] as MenuMap)
}
