import { RAIN } from '../data/weather'

/**
 * Whether round `round` of the run with `seed` has rain: only boss rounds (every `bossEvery`), with
 * `chance` (rain is when the Mage boss comes). Pure (a hash of seed and round, no RNG draw), so it
 * is as deterministic as the sim and does not change existing replays.
 */
export function isRaining(
  seed: number,
  round: number,
  bossEvery: number,
  chance: number = RAIN.chance,
): boolean {
  if (round <= 0 || chance <= 0 || bossEvery <= 0 || round % bossEvery !== 0) return false
  let h = (seed ^ Math.imul(round, 0x9e3779b1)) >>> 0
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0
  h = (h ^ (h >>> 16)) >>> 0
  return h / 4294967296 < chance
}
