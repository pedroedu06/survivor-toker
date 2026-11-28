/** [provisional] Enemy definitions. Tune by playing. */
export type EnemyDef = {
  id: string
  /** World units per second. */
  speed: number
  /** Collision radius in world units. */
  radius: number
  /** Visual height in world units (render only). */
  height: number
  hp: number
  /** Damage dealt to the player on contact (see player hurtCooldown). */
  contactDamage: number
  /** Damage per second to a base wall/door the zombie is pushing against. */
  wallDamage: number
  /** Speed multiplier while wandering (the player is hidden). */
  wanderSpeed: number
}

export const walker: EnemyDef = {
  id: 'walker',
  speed: 2.5,
  radius: 0.42,
  height: 1.0,
  hp: 3,
  contactDamage: 10,
  wallDamage: 10,
  wanderSpeed: 0.4,
}

export const enemies = { walker } as const

/**
 * [provisional] Zombie types (`Enemy.kind` is the index). They share the base def above
 * (radius, damage); each type scales its life and speed. Models: `art/characters/zombie_<id>`.
 */
export type EnemyKindDef = {
  id: 'walker' | 'knight'
  hpMul: number
  speedMul: number
  /** Armor stops piercing shots (unless the weapon pierces armor). */
  armored: boolean
}

export const enemyKinds: readonly EnemyKindDef[] = [
  { id: 'walker', hpMul: 1, speedMul: 1, armored: false },
  // Armored: 3x life, 15% slower, stops piercing shots. Comes from round 10 (see data/rounds.ts "knights").
  { id: 'knight', hpMul: 3, speedMul: 0.85, armored: true },
]

export const KIND_WALKER = 0
export const KIND_KNIGHT = 1
