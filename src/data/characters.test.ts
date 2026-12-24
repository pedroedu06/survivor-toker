import { describe, expect, it } from 'bun:test'
import { CHARACTER_PORTRAIT, CHARACTERS, DEFAULT_CHARACTER } from './characters'

describe('characters data', () => {
  it('has unique ids', () => {
    const ids = CHARACTERS.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
  })

  it('includes DEFAULT_CHARACTER and marks it available', () => {
    const def = CHARACTERS.find((c) => c.id === DEFAULT_CHARACTER)
    expect(def).toBeDefined()
    expect(def?.available).toBe(true)
  })

  it('has 6 characters for sale and 1 locked placeholder', () => {
    for (const id of ['ninja', 'cowboy', 'pirate', 'mystic', 'miner', 'gunner']) {
      const def = CHARACTERS.find((c) => c.id === id)
      expect(def?.available).toBe(true)
      expect(def?.unlockPrice).toBe(1000)
      expect(def?.special?.damageBonus.increased).toBeCloseTo(0.3)
    }
    const locked = CHARACTERS.filter((c) => !c.available)
    expect(locked.map((c) => c.id)).toEqual(['locked7'])
  })

  it('keeps the checksum order (append only)', () => {
    expect(CHARACTERS.map((c) => c.id)).toEqual([
      'soldier',
      'ninja',
      'cowboy',
      'pirate',
      'mystic',
      'miner',
      'gunner',
      'locked7',
    ])
  })

  it('defines valid portrait framing', () => {
    expect(CHARACTER_PORTRAIT.size).toBeGreaterThan(0)
    expect(CHARACTER_PORTRAIT.headHeight).toBeGreaterThan(0)
    expect(CHARACTER_PORTRAIT.fill).toBeGreaterThan(0)
  })
})
