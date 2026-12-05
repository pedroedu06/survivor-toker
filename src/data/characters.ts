export type CharacterId = 'soldier' | 'locked1' | 'locked2' | 'locked3' | 'locked4' | 'locked5'

export type CharacterDef = {
  id: string
  name: string
  available: boolean
}

/** Playable roster shown in the lobby Personagens tab (Soldado + 5 locked placeholders). */
export const CHARACTERS: readonly CharacterDef[] = [
  { id: 'soldier', name: 'Soldado', available: true },
  { id: 'locked1', name: '???', available: false },
  { id: 'locked2', name: '???', available: false },
  { id: 'locked3', name: '???', available: false },
  { id: 'locked4', name: '???', available: false },
  { id: 'locked5', name: '???', available: false },
]

export const DEFAULT_CHARACTER: CharacterId = 'soldier'

/** Portrait framing: square image, the top `headHeight` metres of the model's bounding box, 3/4 yaw in radians. */
export const CHARACTER_PORTRAIT = {
  size: 256,
  headHeight: 0.64,
  yaw: -0.35,
  fill: 0.86,
} as const
