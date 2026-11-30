import type { WeaponId } from './weapons'

/**
 * Mystery Box (see "Mystery Box" in DESIGN.md): opened with a key in the intermission, rolls one
 * weapon from the daily pool of 10. Rarity is only color + chance for now (test values): the
 * weapons are the default ones, same stats.
 */
export type Rarity = 'common' | 'rare' | 'epic' | 'legendary' | 'mythic'

export const RARITY_ORDER: readonly Rarity[] = ['common', 'rare', 'epic', 'legendary', 'mythic']

export type RarityDef = {
  /** CSS color (roulette cards, weapon bar). */
  color: string
  /** [provisional] Relative weight of rolling this rarity. */
  weight: number
  /** [provisional] Entries of this rarity in the daily pool. */
  perPool: number
}

export const RARITIES: Record<Rarity, RarityDef> = {
  common: { color: '#9aa3ad', weight: 45, perPool: 3 },
  rare: { color: '#3d9bff', weight: 28, perPool: 3 },
  epic: { color: '#b45cff', weight: 16, perPool: 2 },
  legendary: { color: '#ffb300', weight: 8, perPool: 1 },
  mythic: { color: '#ff3b3b', weight: 3, perPool: 1 },
}

export type BoxEntry = { weapon: WeaponId; rarity: Rarity }

/** Weapons in the daily pool. */
export const BOX_POOL_SIZE = 10
/** Seconds the roulette spins (same as the `crate_roulette` clip, 110 frames at 24 fps). */
export const BOX_ROLL_TIME = 110 / 24
/** [provisional] How close the player must be to open the box (m). */
export const BOX_INTERACT_RADIUS = 1.8
/** [provisional] Keys are unlimited until the bosses that drop them exist. */
export const BOX_INFINITE_KEYS = true

/** Day index (UTC) of a timestamp: the daily pool changes when it does. */
export function dayIndex(ms: number): number {
  return Math.floor(ms / 86_400_000)
}
