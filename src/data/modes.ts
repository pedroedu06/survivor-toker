/**
 * [provisional] Game modes selectable from the lobby (see agents/DESIGN.md "Lobby" and
 * "Modes and rewards"). Today only Infinity (endless rounds on start_base) is playable;
 * Story and Rush (100 rounds) stay locked until their rules exist.
 */
export type ModeId = 'story' | 'rush' | 'infinity'

export type ModeDef = {
  id: ModeId
  /** Mode display name. */
  name: string
  /** True when the player can select and launch this mode in the current build. */
  available: boolean
}

export const modes: readonly ModeDef[] = [
  { id: 'story', name: 'Story', available: false },
  { id: 'rush', name: 'Rush', available: false },
  { id: 'infinity', name: 'Infinity', available: true },
]

export const DEFAULT_MODE_ID: ModeId = 'infinity'

export function getMode(id: ModeId): ModeDef {
  return modes.find((m) => m.id === id) ?? (modes[modes.length - 1] as ModeDef)
}
