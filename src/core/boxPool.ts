import { type BoxEntry, RARITIES, RARITY_ORDER } from '../data/box'
import { boxBuildCount } from '../data/boxBuilds'
import { getWeapon, weaponIds } from '../data/weapons'
import { createRng } from './rng'

/**
 * The 10 weapons of a day (same day => same pool): per rarity `perPool` entries, weapons drawn
 * from the existing ones without repeating a weapon within one rarity. Ordered by rarity.
 * A second pass picks each entry's build (so the weapons of a day did not change when builds
 * were added).
 */
export function dailyBoxPool(day: number): BoxEntry[] {
  const rng = createRng(Math.imul(Math.trunc(day) | 0, 0x9e3779b1) ^ 0x5bd1e995)
  const pool: BoxEntry[] = []
  for (const rarity of RARITY_ORDER) {
    const left = [...weaponIds]
    for (let i = 0; i < RARITIES[rarity].perPool && left.length > 0; i++) {
      const [weapon] = left.splice(rng.int(0, left.length - 1), 1)
      if (weapon) pool.push({ weapon, rarity, build: 0 })
    }
  }
  for (const entry of pool) {
    const def = getWeapon(entry.weapon)
    const n = def ? boxBuildCount(def, entry.rarity) : 0
    entry.build = n > 1 ? rng.int(0, n - 1) : 0
  }
  return pool
}

/**
 * Rolls one entry of the pool: first a rarity by weight (only rarities present in the pool),
 * then an entry of that rarity with equal chance. `r1`, `r2` in [0, 1).
 */
export function rollBox(pool: readonly BoxEntry[], r1: number, r2: number): BoxEntry | null {
  let total = 0
  for (const rarity of RARITY_ORDER) {
    if (pool.some((e) => e.rarity === rarity)) total += RARITIES[rarity].weight
  }
  let pick = r1 * total
  for (const rarity of RARITY_ORDER) {
    const entries = pool.filter((e) => e.rarity === rarity)
    if (entries.length === 0) continue
    pick -= RARITIES[rarity].weight
    if (pick < 0)
      return entries[Math.min(entries.length - 1, Math.floor(r2 * entries.length))] ?? null
  }
  return pool[pool.length - 1] ?? null
}
