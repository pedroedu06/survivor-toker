import { roundsFor } from './difficulty'
import type { DifficultyId } from './modes'

/**
 * [provisional] Crate of the end screen (user request 2026-12-22): the further the run went and
 * the more zombies it killed, the better the crate. Two kinds of XP fill its bar, one after the
 * other: zombies killed, then rounds. For now it is only SHOWN: nothing is given (see "End of
 * run" in DESIGN.md).
 */
export type CrateRarity = 'common' | 'uncommon' | 'epic' | 'legendary' | 'mythic'

export const CRATE_XP_PER_KILL = 1
export const CRATE_XP_PER_ROUND = 10

export type CrateTier = { rarity: CrateRarity; xp: number; color: string }

/**
 * XP each crate needs, worst first, and its color (the edges of `art/props/reward_crate_<r>.glb`).
 * With every zombie killed in Infinity that is about round 19, 40 and 65 on normal (sooner on
 * harder ones: more zombies).
 */
const BASE_TIERS: readonly CrateTier[] = [
  { rarity: 'common', xp: 0, color: '#9aa3ad' },
  { rarity: 'uncommon', xp: 700, color: '#3ecf6e' },
  { rarity: 'epic', xp: 2250, color: '#b45cff' },
  { rarity: 'legendary', xp: 5300, color: '#ffd21a' },
]

/** The best crate exists only on these difficulties, for who reaches this round (Rush has 100). */
export const MYTHIC_DIFFICULTIES: readonly DifficultyId[] = ['hard', 'ultra']
export const MYTHIC_ROUND = 100
const MYTHIC_COLOR = '#ff5a1a'

/** Every crate there is, worst first. */
export const CRATE_RARITIES: readonly CrateRarity[] = [...BASE_TIERS.map((t) => t.rarity), 'mythic']

/** XP of who has just reached `round`, with every zombie of the rounds before it killed. */
export function xpOnReaching(round: number, difficulty: DifficultyId): number {
  const def = roundsFor(difficulty)
  let kills = 0
  for (let n = 1; n < round; n++) kills += Math.floor(def.baseCount + def.countPerRound * n)
  const xp = crateXp(round, kills)
  return xp.kills + xp.rounds
}

/** The crates of a difficulty (null = tools: no mythic), worst first. */
export function crateTiers(difficulty: DifficultyId | null): readonly CrateTier[] {
  if (!difficulty || !MYTHIC_DIFFICULTIES.includes(difficulty)) return BASE_TIERS
  const xp = xpOnReaching(MYTHIC_ROUND, difficulty)
  return [...BASE_TIERS, { rarity: 'mythic', xp, color: MYTHIC_COLOR }]
}

/** XP of the run by source. */
export function crateXp(round: number, kills: number): { kills: number; rounds: number } {
  return {
    kills: Math.max(0, kills) * CRATE_XP_PER_KILL,
    rounds: Math.max(0, round) * CRATE_XP_PER_ROUND,
  }
}

/** Index in `tiers` of the crate that `xp` reaches. */
export function crateTier(tiers: readonly CrateTier[], xp: number): number {
  let tier = 0
  while (tier + 1 < tiers.length && xp >= (tiers[tier + 1]?.xp ?? 0)) tier++
  return tier
}

/** 0..1 of the way from crate `tier` to the next one (1 at the best crate). */
export function crateFraction(tiers: readonly CrateTier[], tier: number, xp: number): number {
  const at = tiers[tier]
  const next = tiers[tier + 1]
  if (!at || !next) return 1
  return Math.min(1, Math.max(0, (xp - at.xp) / (next.xp - at.xp)))
}

export type CrateStep = {
  source: 'kills' | 'rounds'
  /** Crate shown while this step fills its bar. */
  tier: number
  from: number
  to: number
  /** The bar gets full at the end: the crate becomes the next one. */
  evolves: boolean
}

/** The bar's way through the run's XP: kills first, then rounds, cut wherever the crate evolves. */
export function crateSteps(tiers: readonly CrateTier[], round: number, kills: number): CrateStep[] {
  const xp = crateXp(round, kills)
  const steps: CrateStep[] = []
  let from = 0
  for (const source of ['kills', 'rounds'] as const) {
    const end = from + xp[source]
    while (from < end) {
      const tier = crateTier(tiers, from)
      const next = tiers[tier + 1]?.xp ?? Number.POSITIVE_INFINITY
      const to = Math.min(end, next)
      steps.push({ source, tier, from, to, evolves: to === next })
      from = to
    }
  }
  return steps
}
