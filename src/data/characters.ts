import { type PlayerDef, player } from './player'
import {
  bombUlt,
  bulletsUlt,
  burstUlt,
  cardsUlt,
  dashUlt,
  rageUlt,
  spinUlt,
  type UltDef,
} from './ults'
import type { WeaponClass, WeaponId } from './weapons'

export type CharacterId =
  | 'soldier'
  | 'ninja'
  | 'cowboy'
  | 'pirate'
  | 'mystic'
  | 'miner'
  | 'gunner'
  | 'locked7'

/** 3D model of a character (`render/characters.ts` loads one `_game.glb` per model). */
export type CharacterModel =
  | 'trooper'
  | 'ninja'
  | 'cowboy'
  | 'pirate'
  | 'mystic'
  | 'miner'
  | 'rambo'

/** [provisional] Passive special bonus for a character (damage bonus on weapon classes). */
export type CharacterSpecial = {
  name: string
  description: string
  /** Applies when the held weapon's class OR its id is listed. */
  damageBonus: {
    classes: readonly WeaponClass[]
    weapons?: readonly WeaponId[]
    increased: number
  }
}

export type CharacterDef = {
  id: CharacterId
  /** The character's own name shown to the player (the id stays the archetype). */
  name: string
  /** Playable content exists. Placeholders ("???") stay false until the character is made. */
  available: boolean
  /** [provisional] Wallet coins to unlock it. 0 = a starter, owned from the first save. */
  unlockPrice: number
  role: string
  description: string
  playerDef: PlayerDef
  special: CharacterSpecial | null
  /** Ultimate, unlocked by kills in the run (`data/ults.ts`). Null = not made yet. */
  ult: UltDef | null
  /** 3D model used in the run, lobby, showcase and portrait. */
  model: CharacterModel
}

/** [provisional] Wallet coins to unlock a character (user request 2026-12-06: characters cost coins). */
export const LOCKED_CHARACTER_PRICE = 1000

/**
 * [provisional] Playable roster shown in the lobby Personagens tab. Append only: the index goes
 * into the checksum (`characterIndex`), so ninja/cowboy/pirate/mystic/miner/gunner took the slots of locked1-6.
 */
export const CHARACTERS: readonly CharacterDef[] = [
  {
    id: 'soldier',
    name: 'Ryan',
    available: true,
    unlockPrice: 0,
    role: 'Atirador',
    description: 'Veterano da linha de frente. Segura a horda com o fuzil e não recua.',
    playerDef: player,
    special: {
      name: 'Mão firme',
      description: '+10% de dano com fuzis',
      damageBonus: { classes: ['rifle'], increased: 0.1 },
    },
    ult: burstUlt,
    model: 'trooper',
  },
  {
    id: 'ninja',
    name: 'Ryu',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Espadachim',
    description: 'Silencioso e rápido. Abre caminho na horda no fio da katana.',
    playerDef: player,
    special: {
      name: 'Lâmina silenciosa',
      description: '+30% de dano com katana',
      damageBonus: { classes: [], weapons: ['katana'], increased: 0.3 },
    },
    ult: dashUlt,
    model: 'ninja',
  },
  {
    id: 'cowboy',
    name: 'John',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Pistoleiro',
    description: 'Saca primeiro e pergunta depois. Nenhum zumbi é mais rápido que ele.',
    playerDef: player,
    special: {
      name: 'Gatilho rápido',
      description: '+30% de dano com revólver',
      damageBonus: { classes: [], weapons: ['revolver'], increased: 0.3 },
    },
    ult: bulletsUlt,
    model: 'cowboy',
  },
  {
    id: 'pirate',
    name: 'Jack',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Saqueador',
    description: 'Capitão sem navio. Varre a horda na base da espingarda.',
    playerDef: player,
    special: {
      name: 'Abordagem',
      description: '+30% de dano com espingardas e sabre',
      damageBonus: { classes: ['shotgun'], weapons: ['cutlass'], increased: 0.3 },
    },
    ult: spinUlt,
    model: 'pirate',
  },
  {
    id: 'mystic',
    name: 'Misty',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Vidente',
    description: 'Lê o futuro nas cartas. Já sabe onde o próximo zumbi vai cair.',
    playerDef: player,
    special: {
      name: 'Terceiro olho',
      description: '+30% de dano com snipers',
      damageBonus: { classes: ['sniper'], increased: 0.3 },
    },
    ult: cardsUlt,
    model: 'mystic',
  },
  {
    id: 'miner',
    name: 'Bombernite',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Mineiro',
    description: 'Passou a vida no escuro da mina. Horda nenhuma assusta esse velho.',
    playerDef: player,
    special: {
      name: 'Braço de mina',
      description: '+30% de dano com machado',
      damageBonus: { classes: [], weapons: ['axe'], increased: 0.3 },
    },
    ult: bombUlt,
    model: 'miner',
  },
  {
    id: 'gunner',
    // [provisional] The user has not picked his name yet (`rambo` is only the model's file name).
    name: 'Rambo',
    available: true,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: 'Metralhador',
    description: 'Um exército de um homem só. Enquanto tiver fita, a horda não passa.',
    playerDef: player,
    special: {
      name: 'Dedo pesado',
      description: '+30% de dano com metralhadoras leves',
      damageBonus: { classes: ['lmg'], increased: 0.3 },
    },
    ult: rageUlt,
    model: 'rambo',
  },
  {
    id: 'locked7',
    name: '???',
    available: false,
    unlockPrice: LOCKED_CHARACTER_PRICE,
    role: '',
    description: '',
    playerDef: player,
    special: null,
    ult: null,
    model: 'trooper',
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
