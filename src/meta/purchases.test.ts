import { describe, expect, test } from 'bun:test'
import { CHARACTERS, type CharacterId } from '../data/characters'
import { modPrice, weaponRewardTrack, xpForLevel } from '../data/weaponMods'
import {
  ownsCharacter,
  selectCharacter,
  selectedCharacter,
  setUnlockAllCharacters,
  unlockCharacter,
} from './character'
import { createMetaStore, memoryBackend, migrate } from './save'
import { buyWeaponMod, ownedMods, ownsMod } from './weaponModsOwned'

async function storeWith(raw: unknown) {
  const backend = memoryBackend(raw)
  const store = createMetaStore(backend)
  await store.load()
  return { store, backend }
}

describe('weapon mod purchases (wallet coins)', () => {
  test('track prices go 100..1000', () => {
    expect(weaponRewardTrack.map((e) => e.price)).toEqual([
      100, 200, 300, 400, 500, 600, 700, 800, 900, 1000,
    ])
    expect(modPrice(5)).toBe(100)
  })

  test('needs the level, then the coins, and saves both together', async () => {
    const { store, backend } = await storeWith({ walletCoins: 150 })
    expect(buyWeaponMod(store, 'pistol', 5)).toBe('locked')
    await store.save({ weaponXp: { pistol: xpForLevel(10) } })
    expect(buyWeaponMod(store, 'pistol', 7)).toBe('invalid')
    expect(buyWeaponMod(store, 'pistol', 10)).toBe('insufficient')
    expect(buyWeaponMod(store, 'pistol', 5)).toBe('ok')
    expect(store.data.walletCoins).toBe(50)
    expect(ownsMod(store, 'pistol', 5)).toBe(true)
    expect(ownsMod(store, 'smg', 5)).toBe(false)
    expect(buyWeaponMod(store, 'pistol', 5)).toBe('owned')
    expect(store.data.walletCoins).toBe(50)
    await store.save({})
    expect((backend.value as { ownedMods: unknown }).ownedMods).toEqual({ pistol: [5] })
  })

  test('migration keeps only known weapons and track levels', () => {
    const s = migrate({
      ownedMods: { pistol: [10, 5, 5, 7, 'x', 55], nope: [5], smg: 'bad', knife: [] },
    })
    expect(s.ownedMods).toEqual({ pistol: [5, 10] })
  })

  test('ownedMods returns a copy', async () => {
    const { store } = await storeWith({ ownedMods: { smg: [5] } })
    ownedMods(store, 'smg').push(10)
    expect(ownedMods(store, 'smg')).toEqual([5])
  })
})

describe('character unlocks (wallet coins)', () => {
  test('starters are owned; placeholders cannot be unlocked yet', async () => {
    const { store } = await storeWith({ walletCoins: 99_999 })
    expect(ownsCharacter(store, 'soldier')).toBe(true)
    expect(unlockCharacter(store, 'soldier')).toBe('owned')
    expect(unlockCharacter(store, 'locked7')).toBe('unavailable')
    expect(store.data.walletCoins).toBe(99_999)
  })

  test('an available character is bought with coins, then can be selected', async () => {
    const def = CHARACTERS.find((c) => c.id === 'ninja')
    if (!def) throw new Error('missing ninja')
    const original = { available: def.available }
    ;(def as { available: boolean }).available = true
    try {
      const { store } = await storeWith({ walletCoins: def.unlockPrice - 1 })
      expect(selectCharacter(store, def.id)).toBe(false)
      expect(unlockCharacter(store, def.id)).toBe('insufficient')
      await store.save({ walletCoins: def.unlockPrice + 5 })
      expect(unlockCharacter(store, def.id)).toBe('ok')
      expect(store.data.walletCoins).toBe(5)
      expect(selectCharacter(store, def.id)).toBe(true)
      expect(store.data.character).toBe(def.id)
    } finally {
      ;(def as { available: boolean }).available = original.available
    }
  })

  test('migration: starters always owned, unknown ids dropped, unowned selection reset', () => {
    const s = migrate({ ownedCharacters: ['ninja', 'ghost', 'ninja'], character: 'cowboy' })
    expect(s.ownedCharacters).toEqual(['soldier', 'ninja'] as CharacterId[])
    expect(s.character).toBe('soldier')
  })

  test('DEV unlock-all: every available character is usable without coins or save writes', async () => {
    const { store, backend } = await storeWith({ walletCoins: 0 })
    setUnlockAllCharacters(true)
    try {
      expect(ownsCharacter(store, 'pirate')).toBe(true)
      expect(ownsCharacter(store, 'locked7')).toBe(false)
      expect(selectCharacter(store, 'pirate')).toBe(true)
      expect(selectedCharacter(store)).toBe('pirate')
      expect(store.data.walletCoins).toBe(0)
      expect(store.data.ownedCharacters).toEqual(['soldier'] as CharacterId[])
      expect(store.data.character).toBe('soldier')
    } finally {
      setUnlockAllCharacters(false)
    }
    // Debug off: not owned, so the selection falls back to the default.
    expect(ownsCharacter(store, 'pirate')).toBe(false)
    expect(selectedCharacter(store)).toBe('soldier')
    void backend
  })
})
