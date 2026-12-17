/** [provisional] Round rules. Tune by playing. See "Gameplay" in DESIGN.md. */
export type RoundsDef = {
  /** Time limit of a round, in seconds. Running out with zombies alive = mission failed. */
  duration: number
  /** Break between rounds, in seconds (can be skipped). */
  intermission: number
  /** Zombies in a round: floor(baseCount + countPerRound * round). */
  baseCount: number
  countPerRound: number
  /** Zombie HP: enemy base hp * hpScale * hpGrowth ^ round. */
  hpGrowth: number
  /** Flat zombie HP multiplier (difficulty). Missing = 1. */
  hpScale?: number
  /** Multiplier on zombie contact damage (difficulty; 10 today). Missing = 1. */
  contactDamageScale?: number
  /** Boss HP multiplier (difficulty). Missing = 1. */
  bossHpScale?: number
  /** Multiplier on every boss attack (slam, rock, claw, blow, beam, orb). Missing = 1. */
  bossDamageScale?: number
  /** Seconds between spawns: start - perRound * round, never below min. */
  spawnIntervalStart: number
  spawnIntervalPerRound: number
  spawnIntervalMin: number
  /**
   * Armored zombies (knights): a share of each round's zombies from `fromRound` on:
   * share = min(maxShare, startShare + sharePerRound * (round - fromRound)), at least 1.
   */
  knights: { fromRound: number; startShare: number; sharePerRound: number; maxShare: number }
  /** A boss spawns every N rounds (10, 20, 30...). 0 disables boss rounds. */
  bossEvery: number
}

export const rounds: RoundsDef = {
  duration: 300,
  intermission: 60,
  baseCount: 6,
  countPerRound: 2,
  hpGrowth: 1.06,
  spawnIntervalStart: 1.0,
  spawnIntervalPerRound: 0.05,
  spawnIntervalMin: 0.25,
  knights: { fromRound: 10, startShare: 0.1, sharePerRound: 0.02, maxShare: 0.5 },
  bossEvery: 10,
}

/** True when `round` is a boss round (every `bossEvery` rounds, starting at `bossEvery`). */
export function isBossRound(def: RoundsDef, round: number): boolean {
  return def.bossEvery > 0 && round > 0 && round % def.bossEvery === 0
}

/** Boss HP on `round`: the kind's boss-round HP (`bossHpForRound`) times `bossHpScale`. */
export function scaleBossHp(def: RoundsDef, hp: number): number {
  return Math.round(hp * (def.bossHpScale ?? 1))
}

/** Damage of a boss attack after the difficulty's `bossDamageScale`. */
export function scaleBossDamage(def: RoundsDef, damage: number): number {
  return damage * (def.bossDamageScale ?? 1)
}

/** How many of a round's `total` zombies are knights. */
export function knightCount(def: RoundsDef, round: number, total: number): number {
  const k = def.knights
  if (round < k.fromRound || total <= 0) return 0
  const share = Math.min(k.maxShare, k.startShare + k.sharePerRound * (round - k.fromRound))
  return Math.min(total, Math.max(1, Math.floor(total * share)))
}
