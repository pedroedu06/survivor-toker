import { describe, expect, test } from 'bun:test'
import { isRaining } from './weather'

describe('isRaining', () => {
  test('only on boss rounds, about 20% of them, same seed + round always the same', () => {
    let rainy = 0
    let total = 0
    for (let seed = 1; seed <= 400; seed++) {
      for (let round = 1; round <= 60; round++) {
        const r = isRaining(seed, round, 10)
        expect(r).toBe(isRaining(seed, round, 10))
        if (round % 10 !== 0) {
          expect(r).toBe(false)
          continue
        }
        total++
        if (r) rainy++
      }
    }
    expect(rainy / total).toBeGreaterThan(0.16)
    expect(rainy / total).toBeLessThan(0.24)
  })

  test('never before round 1, with chance 0 or with boss rounds off', () => {
    expect(isRaining(123, 0, 10)).toBe(false)
    expect(isRaining(123, 10, 10, 0)).toBe(false)
    expect(isRaining(123, 10, 0)).toBe(false)
  })
})
