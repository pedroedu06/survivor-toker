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
 * [provisional] Zombie types (`Enemy.kind` is the index). Regular zombies share the base def
 * above (radius, damage) and scale life/speed; bosses override radius, fixed HP and contact damage.
 */
export type EnemyKindDef = {
  id: 'walker' | 'knight' | 'brute'
  hpMul: number
  speedMul: number
  /** Armor stops piercing shots (unless the weapon pierces armor). */
  armored: boolean
  /** Collision radius override in world units (defaults to `EnemyDef.radius`). */
  radius?: number
  /** Base fixed HP override (ignores regular zombie round scaling and armor-piercing HP cards). */
  fixedHp?: number
  /** Extra HP added on each boss round after the first (e.g. +50 at rounds 20, 30, 40...). */
  hpPerBossRound?: number
  /** Contact damage override (defaults to `EnemyDef.contactDamage`; 0 = attack-only). */
  contactDamage?: number
  /** True for bosses (separate render pool, reduced melee knockback, boss HUD). */
  boss?: boolean
}

export const enemyKinds: readonly EnemyKindDef[] = [
  { id: 'walker', hpMul: 1, speedMul: 1, armored: false },
  // Armored: 3x life, 15% slower, stops piercing shots. Comes from round 10 (see data/rounds.ts "knights").
  { id: 'knight', hpMul: 3, speedMul: 0.85, armored: true },
  // First boss: 100 HP at round 10 (+50 each boss round: 150 at 20, 200 at 30...), slow, larger radius, attack-only.
  {
    id: 'brute',
    hpMul: 1,
    speedMul: 0.6,
    armored: false,
    radius: 0.85,
    fixedHp: 100,
    hpPerBossRound: 50,
    contactDamage: 0,
    boss: true,
  },
]

/**
 * HP for a fixed-HP / boss kind on `round`: starts at `kind.fixedHp` on the first boss round
 * (`bossEvery`) and adds `kind.hpPerBossRound` on each subsequent boss round (100 at 10, 150 at 20...).
 */
export function bossHpForRound(kind: EnemyKindDef, round: number, bossEvery: number): number {
  const base = kind.fixedHp ?? 0
  const step = kind.hpPerBossRound ?? 0
  if (step <= 0 || bossEvery <= 0) return base
  const tier = Math.max(0, Math.floor(round / bossEvery) - 1)
  return base + tier * step
}

export const KIND_WALKER = 0
export const KIND_KNIGHT = 1
export const KIND_BRUTE = 2

/** Largest explicit per-kind collision radius (for broad-phase hash queries). */
export const MAX_KIND_RADIUS = enemyKinds.reduce((max, k) => Math.max(max, k.radius ?? 0), 0)

/** [provisional] Melee knockback multiplier on bosses (heavier than armored zombies). */
export const BOSS_KNOCKBACK_MUL = 0.2

/** [provisional] Attack tuning for the Zombie Brute boss (`boss_brute`). Tune by playing. */
export type BruteDef = {
  /** Start slam when center distance to player <= this (m). */
  slamRange: number
  /** Impact moment in the slam clip (frame 20 at 24 fps), in seconds. */
  slamWindup: number
  /** Total duration of the slam clip (40 frames at 24 fps), in seconds. */
  slamDuration: number
  slamDamage: number
  /** Player takes the slam if still within this center distance at impact (m). */
  slamHitRange: number
  slamCooldown: number
  /** Start throw when player center distance is between min and max (m). */
  throwMinRange: number
  throwMaxRange: number
  /** Rock release moment in the throw clip (frame 31 at 24 fps), in seconds. */
  throwRelease: number
  /** Total duration of the throw clip (48 frames at 24 fps), in seconds. */
  throwDuration: number
  throwCooldown: number
  /** Thrown boulder speed (m/s), collision radius (m), damage and max flight time (s). */
  rockSpeed: number
  rockRadius: number
  rockDamage: number
  rockLife: number
}

export const brute: BruteDef = {
  // Brute radius (0.85) + player radius (0.45) + ~0.9 m reach.
  slamRange: 2.2,
  slamWindup: 0.833,
  slamDuration: 1.667,
  slamDamage: 60,
  slamHitRange: 2.5,
  slamCooldown: 1.5,
  throwMinRange: 5,
  throwMaxRange: 16,
  throwRelease: 1.292,
  throwDuration: 2.0,
  throwCooldown: 3.5,
  rockSpeed: 11,
  rockRadius: 0.35,
  rockDamage: 50,
  rockLife: 2.0,
}
