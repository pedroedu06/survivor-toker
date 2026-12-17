import { describe, expect, test } from 'bun:test'
import { dailyBoxPool } from '../core/boxPool'
import { createRng } from '../core/rng'
import { RARITIES, RARITY_ORDER } from './box'
import { BOX_BUILD_LEVELS, BOX_BUILD_SIZE, boxBuildFor, boxBuilds, boxWeapon } from './boxBuilds'
import { classMods, getMod } from './weaponMods'
import { getWeapon, weaponIds, weaponList } from './weapons'

const COUNTS = { common: 4, rare: 3, epic: 3, legendary: 2, mythic: 1 }

describe('box builds: rules', () => {
  for (const [cls, builds] of Object.entries(boxBuilds)) {
    test(`${cls}: sizes, counts, own mods, no repeats, one magazine, level ranges`, () => {
      const own = new Set(classMods[cls as keyof typeof classMods]?.map((m) => m.id))
      for (const rarity of RARITY_ORDER) {
        const list = builds?.[rarity] ?? []
        expect(list).toHaveLength(COUNTS[rarity])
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

  test('every gun class has builds; melee has none and comes unchanged', () => {
    for (const w of weaponList) {
      const box = boxWeapon(w, 'mythic', 0)
      if (w.kind === 'melee') expect(box).toBe(w)
      else expect(boxBuildFor(w, 'mythic', 0)).toHaveLength(5)
    }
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
        const n = boxBuilds[def.weaponClass]?.[e.rarity].length ?? 1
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
