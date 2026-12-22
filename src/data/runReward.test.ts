import { describe, expect, test } from 'bun:test'
import { difficulties } from './modes'
import {
  crateFraction,
  crateSteps,
  crateTier,
  crateTiers,
  crateXp,
  xpOnReaching,
} from './runReward'

const best = (id: (typeof difficulties)[number]['id'], xp: number) => {
  const tiers = crateTiers(id)
  return tiers[crateTier(tiers, xp)]?.rarity
}

describe('end screen crate', () => {
  test('each crate starts exactly at its XP, with an empty bar; the last one is full', () => {
    for (const { id } of difficulties) {
      const tiers = crateTiers(id)
      for (const [i, tier] of tiers.entries()) {
        expect(crateTier(tiers, tier.xp)).toBe(i)
        if (i > 0) expect(crateTier(tiers, tier.xp - 1)).toBe(i - 1)
        expect(crateFraction(tiers, i, tier.xp)).toBe(i === tiers.length - 1 ? 1 : 0)
      }
    }
  })

  test('mythic: never on easy and normal, exactly at round 100 on hard and ultra', () => {
    for (const id of ['easy', 'normal'] as const) expect(best(id, 1e9)).toBe('legendary')
    for (const id of ['hard', 'ultra'] as const) {
      expect(best(id, xpOnReaching(100, id))).toBe('mythic')
      // Round 99 cleared, but round 100 not reached.
      expect(best(id, xpOnReaching(100, id) - 10)).toBe('legendary')
    }
  })

  test('the steps go through the kills, then the rounds, without gaps', () => {
    for (const id of ['normal', 'ultra'] as const) {
      const tiers = crateTiers(id)
      for (const [round, kills] of [
        [1, 0],
        [20, 700],
        [40, 2000],
        [110, 26000],
      ] as const) {
        const steps = crateSteps(tiers, round, kills)
        const xp = crateXp(round, kills)
        let at = 0
        for (const s of steps) {
          expect(s.from).toBe(at)
          expect(s.to).toBeGreaterThan(s.from)
          expect(s.tier).toBe(crateTier(tiers, s.from))
          expect(crateTier(tiers, s.to)).toBe(s.evolves ? s.tier + 1 : s.tier)
          expect(s.source).toBe(s.from < xp.kills ? 'kills' : 'rounds')
          at = s.to
        }
        expect(at).toBe(xp.kills + xp.rounds)
        expect(steps.filter((s) => s.evolves)).toHaveLength(crateTier(tiers, at))
      }
    }
  })

  test('no kills and no rounds: nothing to fill', () => {
    expect(crateSteps(crateTiers('hard'), 0, 0)).toEqual([])
  })
})
