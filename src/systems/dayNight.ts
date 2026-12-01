import type { RoundState } from '../core/world'
import { DAY_NIGHT_ROUNDS } from '../data/dayNight'

/**
 * Whether it is night (pure, derived from the round, so it is as deterministic as the sim).
 * Rounds 1-10 are day, 11-20 night, and so on; the switch happens when a round ends, so the
 * intermission after round 10 is already night and the one after round 20 is day again.
 */
export function isNight(round: Pick<RoundState, 'number' | 'phase'>): boolean {
  const index = round.phase === 'intermission' ? round.number : round.number - 1
  if (index < 0) return false
  return Math.floor(index / DAY_NIGHT_ROUNDS) % 2 === 1
}
