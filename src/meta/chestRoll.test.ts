import { describe, expect, test } from 'bun:test'
import { createRng } from '../core/rng'
import { cardById, cardIds } from '../data/cards'
import {
  CHEST_ITEM_COUNT,
  CHEST_RARITY_ODDS,
  type ChestId,
  ITEM_RARITY_COLORS,
  ITEM_RARITY_ORDER,
  type ItemRarity,
  MAX_MYTHIC_PER_CHEST,
  STORE_CHESTS,
} from '../data/store'
import { weaponIds } from '../data/weapons'
import { type ChestReward, chestRng, rewardColor, rewardRank, rollChest } from './chestRoll'

const CHEST_IDS: readonly ChestId[] = STORE_CHESTS.map((c) => c.id)

describe('chestRoll', () => {
  test('item counts are 3 / 5 / 7 / 9 and match CHEST_ITEM_COUNT', () => {
    expect(CHEST_ITEM_COUNT).toEqual({
      chest_common: 3,
      chest_uncommon: 5,
      chest_epic: 7,
      chest_legendary: 9,
    })
    const rng = createRng(42)
    for (const id of CHEST_IDS) {
      expect(rollChest(id, rng.next).length).toBe(CHEST_ITEM_COUNT[id])
    }
  })

  test('each CHEST_RARITY_ODDS row sums to 100', () => {
    for (const id of CHEST_IDS) {
      const odds = CHEST_RARITY_ODDS[id]
      let sum = 0
      for (const r of ITEM_RARITY_ORDER) sum += odds[r] ?? 0
      expect(sum).toBeCloseTo(100, 6)
    }
  })

  test('is deterministic for the same seed', () => {
    for (const id of CHEST_IDS) {
      const a = rollChest(id, chestRng(12345))
      const b = rollChest(id, chestRng(12345))
      expect(a).toEqual(b)
    }
  })

  test('never rolls a rarity below the crate floor', () => {
    const rng = createRng(314159)
    for (const id of CHEST_IDS) {
      const allowed = new Set<ItemRarity>(
        ITEM_RARITY_ORDER.filter((r) => (CHEST_RARITY_ODDS[id][r] ?? 0) > 0),
      )
      for (let i = 0; i < 400; i++) {
        const items = rollChest(id, rng.next)
        for (const item of items) {
          expect(allowed.has(item.rarity)).toBe(true)
        }
      }
    }
  })

  test('chest_common observed odds match table over ~20000 item rolls', () => {
    const rng = createRng(20261207)
    const chests = 7000 // 21,000 items
    let total = 0
    let commonCount = 0
    let rareCount = 0

    for (let i = 0; i < chests; i++) {
      const items = rollChest('chest_common', rng.next)
      for (const item of items) {
        total++
        if (item.rarity === 'common') commonCount++
        else if (item.rarity === 'rare') rareCount++
      }
    }

    const commonPct = (commonCount / total) * 100
    const rarePct = (rareCount / total) * 100
    expect(Math.abs(commonPct - 55)).toBeLessThanOrEqual(2)
    expect(Math.abs(rarePct - 12)).toBeLessThanOrEqual(1.5)
  })

  test('never more than MAX_MYTHIC_PER_CHEST mythic items in one crate', () => {
    const rng = createRng(4242)
    let crates = 0
    for (let i = 0; i < 3000; i++) {
      const items = rollChest('chest_legendary', rng.next)
      const mythics = items.filter((r) => r.rarity === 'mythic').length
      expect(mythics).toBeLessThanOrEqual(MAX_MYTHIC_PER_CHEST)
      if (mythics > 0) crates++
    }
    // 9 items at 10% each: most legendary crates still get their one mythic.
    expect(crates).toBeGreaterThan(1500)
  })

  test('legendary chest always includes at least one skin', () => {
    const rng = createRng(999)
    for (let i = 0; i < 400; i++) {
      const items = rollChest('chest_legendary', rng.next)
      const skins = items.filter((r) => r.kind === 'weaponSkin' || r.kind === 'characterSkin')
      expect(skins.length).toBeGreaterThanOrEqual(1)
      for (const s of skins) expect(['epic', 'legendary']).toContain(s.rarity)
    }
  })

  test('results are sorted ascending by rewardRank', () => {
    const rng = createRng(777)
    for (let i = 0; i < 200; i++) {
      for (const id of CHEST_IDS) {
        const items = rollChest(id, rng.next)
        for (let k = 1; k < items.length; k++) {
          expect(rewardRank(items[k] as ChestReward)).toBeGreaterThanOrEqual(
            rewardRank(items[k - 1] as ChestReward),
          )
        }
      }
    }
  })

  test('item kinds obey rarity rules, ids exist, and colors/ranks match ITEM_RARITY tables', () => {
    const cardSet = new Set(cardIds)
    const weaponSet = new Set(weaponIds)
    const rng = createRng(2026)
    const seenKinds = new Set<ChestReward['kind']>()

    for (let i = 0; i < 2000; i++) {
      const id = CHEST_IDS[i % CHEST_IDS.length] as ChestId
      const items = rollChest(id, rng.next)
      for (const item of items) {
        seenKinds.add(item.kind)
        expect(rewardRank(item)).toBe(ITEM_RARITY_ORDER.indexOf(item.rarity))
        expect(rewardColor(item)).toBe(ITEM_RARITY_COLORS[item.rarity])

        if (item.kind === 'weapon') {
          expect(weaponSet.has(item.weapon)).toBe(true)
          expect(item.rarity).toBe('uncommon')
        } else if (item.kind === 'card') {
          expect(cardSet.has(item.card)).toBe(true)
          expect(item.rarity).toBe(cardById(item.card).rarity)
        } else if (item.kind === 'weaponSkin') {
          expect(weaponSet.has(item.weapon)).toBe(true)
          expect(item.rarity).not.toBe('rare')
          expect(item.rarity).not.toBe('mythic')
        } else {
          expect(item.rarity).not.toBe('rare')
          expect(item.rarity).not.toBe('mythic')
        }
      }
    }

    expect(seenKinds.has('weapon')).toBe(true)
    expect(seenKinds.has('card')).toBe(true)
    expect(seenKinds.has('weaponSkin')).toBe(true)
    expect(seenKinds.has('characterSkin')).toBe(true)
  })
})
