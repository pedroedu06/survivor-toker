import { type PlayerDef, player } from './player'
import type { WeaponId } from './weapons'

export type CharacterId = 'soldier' | 'locked1' | 'locked2' | 'locked3' | 'locked4' | 'locked5'

/** [provisional] Passive special bonus for a character (damage bonus on listed weapons). */
export type CharacterSpecial = {
  name: string
  description: string
  damageBonus: {
    weapons: readonly WeaponId[]
    increased: number
  }
}

export type CharacterDef = {
  id: CharacterId
  name: string
  /** Playable content exists. Placeholders ("???") stay false until the character is made. */
  available: boolean
  /** [provisional] Wallet coins to unlock it. 0 = a starter, owned from the first save. */
  unlockPrice: number
  role: string
  description: string
  playerDef: PlayerDef
  special: CharacterSpecial | null
}

/** [provisional] Wallet coins to unlock a character (user request 2026-12-06: characters cost coins). */
export const LOCKED_CHARACTER_PRICE = 1000

/** [provisional] Playable roster shown in the lobby Personagens tab (Soldado + 5 locked placeholders). */
export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'soldier',
    name: 'Soldado',
    available: true,
    unlockPrice: 0,
    role: 'Atirador',
    description: 'Veterano da linha de frente. Segura a horda com o fuzil e não recua.',
    playerDef: player,
    special: {
      name: 'Mão firme',
      description: '+10% de dano com o fuzil de assalto',
      damageBonus: { weapons: ['assault_rifle'], increased: 0.1 },
    },
  },
  {
    id: 'locked1',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
  },
  {
    id: 'locked2',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
  },
  {
    id: 'locked3',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
  },
  {
    id: 'locked4',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
  },
  {
    id: 'locked5',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
  },
]

export const DEFAULT_CHARACTER: CharacterId = 'soldier'

/** Characters every save owns (price 0). */
export const STARTER_CHARACTERS: readonly CharacterId[] = CHARACTERS.filter(
  (c) => c.unlockPrice === 0,
).map((c) => c.id)

/** [provisional] Bar scale maxima on the character detail screen. */
export const CHARACTER_STAT_MAX = {
  maxHp: 200,
  speed: 10,
} as const

const byId = new Map<string, CharacterDef>(CHARACTERS.map((c) => [c.id, c]))

export function getCharacter(id: string): CharacterDef | undefined {
  return byId.get(id)
}

/** Stable index in `CHARACTERS` (checksum order: append, never reorder). */
export function characterIndex(id: CharacterId): number {
  return CHARACTERS.findIndex((c) => c.id === id)
}

/** Portrait framing: square image, the top `headHeight` metres of the model's bounding box, 3/4 yaw in radians. */
export const CHARACTER_PORTRAIT = {
  size: 256,
  headHeight: 0.64,
  yaw: -0.35,
  fill: 0.86,
} as const
