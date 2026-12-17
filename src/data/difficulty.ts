import type { DifficultyId } from './modes'
import { type RoundsDef, rounds } from './rounds'

/**
 * [provisional] Round rules per difficulty (DESIGN.md "Difficulty"). Tune by playing.
 * Every difficulty grows zombie HP at about the same rate per round (weapons and cards do not
 * keep up with a faster curve); the difference is the flat `hpScale`, the zombie count, how
 * soon armored zombies come and how strong bosses are. Round time and boss rounds stay as today.
 */
export const difficultyRounds: Record<DifficultyId, RoundsDef> = {
  easy: {
    ...rounds,
    contactDamageScale: 0.3,
    baseCount: 4,
    countPerRound: 1,
    hpScale: 0.7,
    hpGrowth: 1.05,
    spawnIntervalStart: 1.3,
    spawnIntervalMin: 0.35,
    knights: { fromRound: 15, startShare: 0.08, sharePerRound: 0.02, maxShare: 0.3 },
    bossHpScale: 0.7,
    bossDamageScale: 0.6,
  },
  normal: {
    ...rounds,
    contactDamageScale: 1,
    baseCount: 7,
    countPerRound: 2,
    hpScale: 1.1,
    hpGrowth: 1.06,
    knights: { fromRound: 10, startShare: 0.1, sharePerRound: 0.02, maxShare: 0.5 },
    bossHpScale: 1,
    bossDamageScale: 1,
  },
  hard: {
    ...rounds,
    contactDamageScale: 1.2,
    baseCount: 8,
    countPerRound: 2.5,
    hpScale: 1.3,
    hpGrowth: 1.06,
    spawnIntervalStart: 0.85,
    spawnIntervalMin: 0.2,
    knights: { fromRound: 5, startShare: 0.12, sharePerRound: 0.02, maxShare: 0.55 },
    bossHpScale: 1.4,
    bossDamageScale: 1.3,
  },
  // [provisional] Heavy on purpose (hardcore, best rewards): steeper HP curve than the others.
  // Being balanced by playing with dev bots (DESIGN.md "Difficulty").
  ultra: {
    ...rounds,
    contactDamageScale: 1.5,
    baseCount: 12,
    countPerRound: 4,
    hpScale: 1.8,
    hpGrowth: 1.075,
    spawnIntervalStart: 0.7,
    spawnIntervalMin: 0.15,
    knights: { fromRound: 1, startShare: 0.15, sharePerRound: 0.02, maxShare: 0.6 },
    bossHpScale: 2,
    bossDamageScale: 1.6,
  },
}

/** Round rules of a difficulty; null (tests, runs logged before difficulties) = today's `rounds`. */
export function roundsFor(id: DifficultyId | null): RoundsDef {
  return id ? difficultyRounds[id] : rounds
}
