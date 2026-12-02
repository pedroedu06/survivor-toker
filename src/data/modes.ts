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
