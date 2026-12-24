import { describe, expect, test } from 'bun:test'
import { cardIds } from '../data/cards'
import {
  CRATE_ITEM_COUNT,
  CRATE_RARITIES,
  CRATE_RARITY_ODDS,
  crateReward,
  DUPLICATE_COINS,
  DUPLICATE_GEMS,
} from '../data/runReward'
import { STARTER_WEAPONS, WEAPON_TIER, weaponPrice } from '../data/unlocks'
import { type WeaponId, weaponIds } from '../data/weapons'
import { chestRng } from './chestRoll'
import { equipCard, equippedDeck, ownedCards, setUnlockAllCards } from './deck'
import { equippedLoadout, setEquippedSlot } from './loadout'
import { hasPendingCrate, openNextCrate, queueCrate, rollRunCrate } from './runCrate'
import { createMetaStore, type MetaSave, memoryBackend, migrate } from './save'
import { buyWeapon, ownsWeapon, setUnlockAllWeapons } from './weaponsOwned'

async function storeWith(raw: Partial<MetaSave> = {}) {
  const backend = memoryBackend({ version: 11, ...raw })
  const store = createMetaStore(backend)
  await store.load()
  return { store, backend }
}

describe('what a run earns', () => {
  test('1 coin per 5 XP, 1 gem per 80 zombies, nothing for a short run', () => {
    expect(crateReward('normal', 20, 513)).toEqual({ rarity: 'uncommon', coins: 142, gems: 6 })
    expect(crateReward('normal', 10, 79)).toEqual({ rarity: 'common', coins: 35, gems: 0 })
    expect(crateReward('normal', 10, 80)?.gems).toBe(1)
    expect(crateReward('normal', 10, 80, 3)?.gems).toBe(4) // + the ones zombies dropped
    expect(crateReward('normal', 1, 0)).toBeNull()
    expect(crateReward('normal', 5, 49)).toBeNull()
    expect(crateReward('normal', 5, 50)).toEqual({ rarity: 'common', coins: 20, gems: 0 })
  })
})

describe('crate roll', () => {
  test('odds add up to 100 for every crate', () => {
    for (const r of CRATE_RARITIES) {
      const sum = Object.values(CRATE_RARITY_ODDS[r]).reduce((a, b) => a + b, 0)
      expect(sum).toBeCloseTo(100)
    }
  })

  test('right count, only common weapons and cards of the rolled rarity, one mythic at most, sorted', () => {
    const order = ['common', 'uncommon', 'rare', 'epic', 'legendary', 'mythic']
    for (const rarity of CRATE_RARITIES) {
      const kinds = new Set<string>()
      for (let seed = 1; seed <= 1500; seed++) {
        const items = rollRunCrate(rarity, chestRng(seed))
        expect(items.length).toBe(CRATE_ITEM_COUNT[rarity])
        expect(items.filter((i) => i.rarity === 'mythic').length).toBeLessThanOrEqual(1)
        const ranks = items.map((i) => order.indexOf(i.rarity))
        expect(ranks).toEqual([...ranks].sort((a, b) => a - b))
        for (const i of items) {
          kinds.add(i.kind)
          const rolled = i.kind === 'weapon' ? WEAPON_TIER[i.weapon] : i.rarity
          expect(CRATE_RARITY_ODDS[rarity][rolled ?? 'common']).toBeGreaterThan(0)
          if (i.kind === 'weapon') expect(i.rarity).toBe('common')
        }
      }
      expect([...kinds].sort()).toEqual(['card', 'weapon'])
    }
  })

  test('the rates match the table', () => {
    const n = 20_000
    let commons = 0
    for (let seed = 0; seed < n; seed++) {
      const item = rollRunCrate('common', chestRng(seed))[0]
      if (item?.kind === 'card' && item.rarity === 'common') commons++
    }
    expect(commons / n).toBeCloseTo(0.55, 1)
  })

  test('every weapon that is not a starter and every card can come out', () => {
    const seen = new Set<string>()
    for (const rarity of CRATE_RARITIES)
      for (let seed = 0; seed < 4000; seed++)
        for (const i of rollRunCrate(rarity, chestRng(seed)))
          seen.add(i.kind === 'card' ? i.card : i.weapon)
    const all = [...weaponIds.filter((id) => !STARTER_WEAPONS.includes(id)), ...cardIds]
    expect([...seen].sort()).toEqual([...all].sort())
  })
})

describe('opening a crate', () => {
  test('waits in the save, opens oldest first and is granted once', async () => {
    const { store, backend } = await storeWith({ walletCoins: 10 })
    expect(queueCrate(store, 'normal', 1, 0, 1)).toBe(false)
    expect(hasPendingCrate(store)).toBe(false)
    // Gems found in a run too short for a crate are not lost.
    const gems = store.data.walletGems
    expect(queueCrate(store, 'normal', 1, 0, 1, 2)).toBe(false)
    expect(store.data.walletGems).toBe(gems + 2)
    void store.save({ walletGems: gems })
    expect(queueCrate(store, 'normal', 20, 513, 1)).toBe(true)
    expect(queueCrate(store, 'normal', 10, 153, 2)).toBe(true)
    await store.save({})

    // The app was closed before the lobby: the crates are still there.
    const again = createMetaStore(backend)
    await again.load()
    const first = openNextCrate(again)
    expect(first).toMatchObject({ rarity: 'uncommon', coins: 142, gems: 6 })
    const second = openNextCrate(again)
    expect(second).toMatchObject({ rarity: 'common', coins: 50, gems: 1 })
    expect(openNextCrate(again)).toBeNull()

    const items = [...(first?.items ?? []), ...(second?.items ?? [])]
    const refund = items.reduce((sum, i) => sum + i.duplicateCoins, 0)
    expect(again.data.walletCoins).toBe(10 + 142 + 50 + refund)
    expect(again.data.walletGems).toBe(7)
    for (const i of items) {
      if (i.kind === 'weapon') expect(ownsWeapon(again, i.weapon)).toBe(true)
      else if (i.kind === 'card') expect(ownedCards(again)).toContain(i.card)
    }
    await again.save({})
    const last = createMetaStore(backend)
    await last.load()
    expect(last.data).toEqual(again.data)
  })

  test('what is already owned becomes coins, also twice in one crate', async () => {
    const { store } = await storeWith({ ownedWeapons: [...weaponIds], ownedCards: [...cardIds] })
    queueCrate(store, 'hard', 100, 20_000, 3)
    const crate = openNextCrate(store)
    expect(crate?.rarity).toBe('mythic')
    for (const i of crate?.items ?? []) expect(i.duplicateCoins).toBe(DUPLICATE_COINS[i.rarity])

    let repeated = 0
    for (let seed = 0; seed < 300; seed++) {
      const { store: fresh } = await storeWith()
      queueCrate(fresh, 'hard', 100, 20_000, seed)
      const seen = new Set<string>()
      for (const i of openNextCrate(fresh)?.items ?? []) {
        const id = i.kind === 'card' ? i.card : i.weapon
        expect(i.duplicateCoins > 0).toBe(seen.has(id))
        if (seen.has(id)) repeated++
        seen.add(id)
      }
    }
    expect(repeated).toBeGreaterThan(0)
  })

  test('a repeated mythic also gives gems; the other rarities only coins', async () => {
    const { mythic, ...others } = DUPLICATE_GEMS
    expect(mythic).toBeGreaterThan(0)
    expect(Object.values(others).every((n) => n === 0)).toBe(true)

    let mythics = 0
    for (let seed = 0; seed < 60; seed++) {
      const { store } = await storeWith({ ownedWeapons: [...weaponIds], ownedCards: [...cardIds] })
      queueCrate(store, 'hard', 100, 20_000, seed)
      const crate = openNextCrate(store)
      const items = crate?.items ?? []
      const got = items.filter((i) => i.rarity === 'mythic').length
      mythics += got
      for (const i of items) expect(i.duplicateGems).toBe(DUPLICATE_GEMS[i.rarity])
      expect(store.data.walletGems).toBe((crate?.gems ?? 0) + got * mythic)
    }
    expect(mythics).toBeGreaterThan(0)

    // The first one is new: no gems for it.
    const { store } = await storeWith({ ownedCards: cardIds.filter((c) => c !== 'damage_epic') })
    queueCrate(store, 'normal', 45, 2000, 1)
    for (const i of openNextCrate(store)?.items ?? [])
      if (i.duplicateCoins === 0) expect(i.duplicateGems).toBe(0)
  })

  test('DEV unlock-all does not turn new items into coins', async () => {
    const { store } = await storeWith()
    setUnlockAllWeapons(true)
    setUnlockAllCards(true)
    try {
      queueCrate(store, 'normal', 45, 2000, 5)
      expect(openNextCrate(store)?.items[0]?.duplicateCoins).toBe(0)
    } finally {
      setUnlockAllWeapons(false)
      setUnlockAllCards(false)
    }
  })
})

describe('owning weapons and cards', () => {
  test('buying a weapon takes the coins and gives it, once', async () => {
    const { store } = await storeWith({ walletCoins: weaponPrice('ak47') - 1 })
    expect(buyWeapon(store, 'pistol')).toBe('owned')
    expect(buyWeapon(store, 'ak47')).toBe('insufficient')
    expect(() => setEquippedSlot(store, 0, 'ak47')).toThrow()
    await store.save({ walletCoins: weaponPrice('ak47') + 7 })
    expect(buyWeapon(store, 'ak47')).toBe('ok')
    expect(buyWeapon(store, 'ak47')).toBe('owned')
    expect(store.data.walletCoins).toBe(7)
    setEquippedSlot(store, 0, 'ak47')
    expect(equippedLoadout(store)).toEqual(['ak47', 'pistol', 'knife'])
  })

  test('weapon prices did not change when weapons became common', () => {
    expect(['ak47', 'katana', 'sniper', 'scar'].map((id) => weaponPrice(id as WeaponId))).toEqual([
      500, 1000, 1500, 2500,
    ])
  })

  test('only the starters are free', () => {
    for (const id of weaponIds) expect(weaponPrice(id) === 0).toBe(STARTER_WEAPONS.includes(id))
  })

  test('v10 save: weapons and cards go back to the starters, the rest stays', async () => {
    const old = {
      version: 10,
      walletCoins: 300,
      weaponXp: { sniper: 90 },
      loadout: ['sniper', 'revolver', 'katana'],
      ownedCards: [...cardIds],
      deck: ['damage_epic', 'damage_common'],
      bestRounds: { normal: 12 },
    }
    const store = createMetaStore(memoryBackend(old))
    await store.load()
    expect(store.data).toMatchObject({
      walletCoins: 300,
      weaponXp: { sniper: 90 },
      bestRounds: { normal: 12 },
      ownedWeapons: [...STARTER_WEAPONS],
      ownedCards: ['damage_common'],
      pendingCrates: [],
    })
    expect(equippedLoadout(store)).toEqual(['assault_rifle', 'pistol', 'knife'])
    expect(equippedDeck(store)).toEqual(['damage_common'])
    expect(equipCard(store, 'damage_epic')).toBe('not-owned')
  })

  test('bad stored values are dropped one by one', () => {
    const s = migrate({
      version: 11,
      ownedWeapons: ['uzi', 'nope', 'uzi', 4],
      ownedWeaponSkins: ['uzi:epic', 'uzi:rare', 'nope:epic', 'uzi:epic', 'uzi', 3],
      pendingCrates: [
        { rarity: 'epic', coins: 5.9, gems: -1, seed: 7 },
        { rarity: 'golden', coins: 5 },
        null,
      ],
    })
    expect(s.ownedWeapons).toEqual([...STARTER_WEAPONS, 'uzi'])
    expect(s.ownedWeaponSkins).toEqual(['uzi:epic'])
    expect(s.pendingCrates).toEqual([{ rarity: 'epic', coins: 5, gems: 0, seed: 7 }])
  })
})
