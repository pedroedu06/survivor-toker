import { describe, expect, test } from 'bun:test'
import { cardIds } from '../data/cards'
import { DUPLICATE_COINS, DUPLICATE_GEMS } from '../data/runReward'
import { type ChestDef, SKIN_RARITIES, type SkinRarity, STORE_CHESTS } from '../data/store'
import { weaponSkinId } from '../data/unlocks'
import { weaponIds } from '../data/weapons'
import { createMetaStore, type MetaSave, memoryBackend } from './save'
import { buyStoreChest } from './storeChest'

const legendary = STORE_CHESTS.find((c) => c.id === 'chest_legendary') as ChestDef

async function storeWith(raw: Partial<MetaSave>) {
  const backend = memoryBackend({ version: 11, ...raw })
  const store = createMetaStore(backend)
  await store.load()
  return { store, backend }
}

describe('store chests', () => {
  test('pay the gems and keep what came out', async () => {
    const { store, backend } = await storeWith({ walletGems: legendary.price + 5 })
    const items = buyStoreChest(store, legendary, false, 7) ?? []
    expect(items.length).toBe(9)
    const sum = (key: 'duplicateCoins' | 'duplicateGems') => items.reduce((n, i) => n + i[key], 0)
    expect(store.data.walletGems).toBe(5 + sum('duplicateGems'))
    expect(store.data.walletCoins).toBe(sum('duplicateCoins'))
    await store.save({})
    const again = createMetaStore(backend)
    await again.load()
    expect(again.data).toEqual(store.data)
    for (const i of items) {
      if (i.kind === 'weapon') expect(again.data.ownedWeapons).toContain(i.weapon)
      else if (i.kind === 'card') expect(again.data.ownedCards).toContain(i.card)
      else expect(again.data.ownedWeaponSkins).toContain(weaponSkinId(i.weapon, i.rarity))
    }
  })

  test('a skin is not the weapon: getting one does not unlock the other', async () => {
    let skins = 0
    for (let seed = 0; seed < 20; seed++) {
      const { store } = await storeWith({ walletGems: legendary.price })
      const items = buyStoreChest(store, legendary, false, seed) ?? []
      const guns = new Set(items.flatMap((i) => (i.kind === 'weapon' ? [i.weapon] : [])))
      expect(store.data.ownedWeapons.length).toBe(3 + guns.size)
      skins += store.data.ownedWeaponSkins.length
    }
    expect(skins).toBeGreaterThan(0)
  })

  test('without enough gems nothing changes, unless it is free (DEV)', async () => {
    const { store } = await storeWith({ walletGems: legendary.price - 1 })
    const before = structuredClone(store.data)
    expect(buyStoreChest(store, legendary)).toBeNull()
    expect(store.data).toEqual(before)
    expect(buyStoreChest(store, legendary, true, 7)?.length).toBe(9)
    expect(store.data.walletGems).toBeGreaterThanOrEqual(legendary.price - 1)
  })

  test('repeated items follow the same tables as the crate of a run', async () => {
    let mythics = 0
    for (let seed = 0; seed < 40; seed++) {
      const { store } = await storeWith({
        walletGems: legendary.price,
        ownedWeapons: [...weaponIds],
        ownedCards: [...cardIds],
        ownedWeaponSkins: weaponIds.flatMap((w) =>
          (Object.keys(SKIN_RARITIES) as SkinRarity[]).map((r) => weaponSkinId(w, r)),
        ),
      })
      for (const i of buyStoreChest(store, legendary, false, seed) ?? []) {
        expect(i.duplicateCoins).toBe(DUPLICATE_COINS[i.rarity])
        expect(i.duplicateGems).toBe(DUPLICATE_GEMS[i.rarity])
        if (i.rarity === 'mythic') mythics++
      }
    }
    expect(mythics).toBeGreaterThan(0)
  })
})
