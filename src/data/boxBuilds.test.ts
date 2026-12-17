import { describe, expect, test } from 'bun:test'
import { dailyBoxPool } from '../core/boxPool'
import { createRng } from '../core/rng'
import { RARITIES, RARITY_ORDER } from './box'
import {
  BOX_BUILD_LEVELS,
  BOX_BUILD_SIZE,
  boxBuildCount,
  boxBuildFor,
  boxBuilds,
  boxBuildsById,
  boxWeapon,
} from './boxBuilds'
import { classMods, getMod, weaponOwnMods } from './weaponMods'
import { getWeapon, weaponIds, weaponList } from './weapons'

const COUNTS = { common: 4, rare: 3, epic: 3, legendary: 2, mythic: 1 }
/** Melee: only 3 of a weapon's 5 mods fit the common level range. */
const MELEE_COUNTS = { common: 3, rare: 3, epic: 3, legendary: 2, mythic: 1 }

describe('box builds: rules', () => {
  const sets = [
    ...Object.entries(boxBuilds).map(
      ([k, b]) => [k, b, classMods[k as keyof typeof classMods], COUNTS] as const,
    ),
    ...Object.entries(boxBuildsById).map(
      ([k, b]) => [k, b, weaponOwnMods[k as keyof typeof weaponOwnMods], MELEE_COUNTS] as const,
    ),
  ]
  for (const [cls, builds, mods, counts] of sets) {
    test(`${cls}: sizes, counts, own mods, no repeats, one magazine, level ranges`, () => {
      const own = new Set(mods?.map((m) => m.id))
      for (const rarity of RARITY_ORDER) {
        const list = builds?.[rarity] ?? []
        expect(list).toHaveLength(counts[rarity])
        const [lo, hi] = BOX_BUILD_LEVELS[rarity]
        for (const ids of list) {
          expect(ids).toHaveLength(BOX_BUILD_SIZE[rarity])
          expect(new Set(ids).size).toBe(ids.length)
          let mags = 0
          for (const id of ids) {
            expect(own.has(id)).toBe(true)
            const mod = getMod(id)
            expect(mod).toBeDefined()
            expect(mod?.level ?? 0).toBeGreaterThanOrEqual(lo)
            expect(mod?.level ?? 99).toBeLessThanOrEqual(hi)
            if (mod?.group === 'mag') mags++
          }
          expect(mags).toBeLessThanOrEqual(1)
        }
      }
    })
  }

  test('every weapon has builds; a mythic gets 5 mods, melee too (over the equip limit)', () => {
    for (const w of weaponList) {
      expect(boxBuildFor(w, 'mythic', 0)).toHaveLength(5)
      expect(boxWeapon(w, 'mythic', 0)).not.toBe(w)
    }
    const knife = getWeapon('knife')
    if (!knife) throw new Error('knife')
    expect(boxWeapon(knife, 'mythic', 0).damage).toBeCloseTo(10)
    expect(boxWeapon(knife, 'mythic', 0).special?.bleedShare).toBeGreaterThan(0)
  })

  test('mythic is the max damage build of each class', () => {
    const dmg = (id: string) => {
      const def = getWeapon(id)
      if (!def) throw new Error(id)
      return boxWeapon(def, 'mythic', 0).damage
    }
    expect(dmg('assault_rifle')).toBeCloseTo(8)
    expect(dmg('ak47')).toBeCloseTo(10.4)
    expect(dmg('shotgun')).toBeCloseTo(10.125)
    expect(dmg('smg')).toBeCloseTo(9.8)
    expect(dmg('sniper')).toBeCloseTo(25)
    expect(dmg('pistol')).toBeCloseTo(10.08)
  })
})

describe('box builds: daily pick', () => {
  /** The pool as it was before builds existed (weapons and rarities only). */
  function oldPool(day: number) {
    const rng = createRng(Math.imul(Math.trunc(day) | 0, 0x9e3779b1) ^ 0x5bd1e995)
    const out: string[] = []
    for (const rarity of RARITY_ORDER) {
      const left = [...weaponIds]
      for (let i = 0; i < RARITIES[rarity].perPool && left.length > 0; i++) {
        const [weapon] = left.splice(rng.int(0, left.length - 1), 1)
        if (weapon) out.push(`${rarity}:${weapon}`)
      }
    }
    return out
  }

  test('the weapons of each day did not change', () => {
    for (let d = 20000; d < 20060; d++) {
      expect(dailyBoxPool(d).map((e) => `${e.rarity}:${e.weapon}`)).toEqual(oldPool(d))
    }
  })

  test('same day, same builds; builds stay in range', () => {
    expect(dailyBoxPool(20500)).toEqual(dailyBoxPool(20500))
    for (let d = 20000; d < 20060; d++) {
      for (const e of dailyBoxPool(d)) {
        const def = getWeapon(e.weapon)
        if (!def) throw new Error(e.weapon)
        const n = Math.max(1, boxBuildCount(def, e.rarity))
        expect(e.build).toBeGreaterThanOrEqual(0)
        expect(e.build).toBeLessThan(n)
      }
    }
  })

  test('over many days the common builds vary', () => {
    const seen = new Set<number>()
    for (let d = 20000; d < 20200; d++) {
      for (const e of dailyBoxPool(d))
        if (e.rarity === 'common' && getWeapon(e.weapon)?.kind === 'gun') seen.add(e.build)
    }
    expect(seen.size).toBe(4)
  })
})
