import { describe, expect, test } from 'bun:test'
import {
  levelProgress,
  MAX_WEAPON_LEVEL,
  weaponLevel,
  weaponRewardTrack,
  xpForLevel,
  xpToNextLevel,
} from './weaponMods'

describe('weapon level curve', () => {
  test('level 1 at 0 XP, and bad input counts as 0', () => {
    expect(weaponLevel(0)).toBe(1)
    expect(weaponLevel(-10)).toBe(1)
    expect(weaponLevel(Number.NaN)).toBe(1)
  })

  test('boundary XP of a few levels', () => {
    for (const level of [2, 3, 5, 8, MAX_WEAPON_LEVEL]) {
      const need = xpForLevel(level)
      expect(weaponLevel(need)).toBe(level)
      expect(weaponLevel(need - 1)).toBe(level - 1)
    }
    expect(MAX_WEAPON_LEVEL).toBe(10)
    expect(xpForLevel(MAX_WEAPON_LEVEL)).toBe(1620)
  })

  test('xpForLevel is strictly increasing and matches the per-level cost', () => {
    expect(xpForLevel(1)).toBe(0)
    for (let l = 1; l < MAX_WEAPON_LEVEL; l++) {
      expect(xpForLevel(l + 1) - xpForLevel(l)).toBe(xpToNextLevel(l))
    }
  })

  test('clamps at the max level', () => {
    expect(weaponLevel(xpForLevel(MAX_WEAPON_LEVEL))).toBe(MAX_WEAPON_LEVEL)
    expect(weaponLevel(1e12)).toBe(MAX_WEAPON_LEVEL)
  })
})

describe('levelProgress', () => {
  test('0 XP: empty bar at level 1', () => {
    const p = levelProgress(0)
    expect(p.level).toBe(1)
    expect(p.xpIntoLevel).toBe(0)
    expect(p.xpForNext).toBe(xpToNextLevel(1))
    expect(p.fraction).toBe(0)
    expect(p.maxed).toBe(false)
  })

  test('mid-level', () => {
    const xp = xpForLevel(5) + 30
    const p = levelProgress(xp)
    expect(p.level).toBe(5)
    expect(p.xpIntoLevel).toBe(30)
    expect(p.xpForNext).toBe(xpToNextLevel(5))
    expect(p.fraction).toBeCloseTo(30 / xpToNextLevel(5))
  })

  test('max level reports a full bar, no division by zero', () => {
    for (const xp of [xpForLevel(MAX_WEAPON_LEVEL), 1e9]) {
      const p = levelProgress(xp)
      expect(p.level).toBe(MAX_WEAPON_LEVEL)
      expect(p.fraction).toBe(1)
      expect(p.xpIntoLevel).toBe(p.xpForNext)
      expect(p.xpForNext).toBeGreaterThan(0)
      expect(p.maxed).toBe(true)
    }
  })
})

describe('weaponRewardTrack', () => {
  test('one placeholder per level, up to the maximum', () => {
    expect(weaponRewardTrack.length).toBe(MAX_WEAPON_LEVEL)
    weaponRewardTrack.forEach((r, i) => {
      expect(r.level).toBe(i + 1)
      expect(r.status).toBe('under_construction')
      expect(r.reward).toBeNull()
    })
  })
})
