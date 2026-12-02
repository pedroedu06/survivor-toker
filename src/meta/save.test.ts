import { describe, expect, test } from 'bun:test'
import type { WeaponId } from '../data/weapons'
import { equippedLoadout, setEquippedSlot } from './loadout'
import { DEFAULT_PLAYER_NAME, PLAYER_NAME_MAX, sanitizePlayerName } from './profile'
import { createMetaStore, defaultSave, memoryBackend, migrate, SAVE_VERSION } from './save'
import { setWalletCoins, walletCoins } from './wallet'

describe('meta save migration', () => {
  test('nothing / garbage -> defaults', () => {
    for (const raw of [undefined, null, 42, 'x', [], {}])
      expect(migrate(raw)).toEqual(defaultSave())
  })

  test('v0 (no version) keeps its fields and gets the version', () => {
    expect(migrate({ playerName: 'Pedro', walletCoins: 120 })).toEqual({
      version: SAVE_VERSION,
      playerName: 'Pedro',
      walletCoins: 120,
      loadout: ['assault_rifle', 'pistol', 'knife'] as WeaponId[],
    })
  })

  test('bad values are fixed', () => {
    const s = migrate({ version: 1, playerName: '   ', walletCoins: -5 })
    expect(s.playerName).toBe(DEFAULT_PLAYER_NAME)
    expect(s.walletCoins).toBe(0)
    expect(migrate({ walletCoins: Number.NaN }).walletCoins).toBe(0)
    expect(migrate({ walletCoins: 9.7 }).walletCoins).toBe(9)
    expect(migrate({ playerName: 7 }).playerName).toBe(DEFAULT_PLAYER_NAME)
  })
})

describe('loadout migration', () => {
  const DEFAULT: WeaponId[] = ['assault_rifle', 'pistol', 'knife']

  test('v1 save (no loadout) gets the default loadout', () => {
    const s = migrate({ version: 1, playerName: 'Ana', walletCoins: 5 })
    expect(s.loadout).toEqual(DEFAULT)
    expect(s.playerName).toBe('Ana')
    expect(s.version).toBe(2)
  })

  test('valid loadout round-trips', () => {
    const loadout: WeaponId[] = ['shotgun', 'pistol', 'katana']
    expect(migrate({ version: 2, loadout }).loadout).toEqual(loadout)
    expect(migrate(migrate({ loadout }))).toEqual(migrate({ loadout }))
  })

  test('bad id falls back per slot only', () => {
    expect(migrate({ loadout: ['shotgun', 'nope', 'axe'] }).loadout).toEqual([
      'shotgun',
      'pistol',
      'axe',
    ] as WeaponId[])
    expect(migrate({ loadout: ['shotgun', 'pistol', 7] }).loadout).toEqual([
      'shotgun',
      'pistol',
      'knife',
    ] as WeaponId[])
  })

  test('wrong length falls back per slot / default', () => {
    expect(migrate({ loadout: ['smg'] }).loadout).toEqual(['smg', 'pistol', 'knife'] as WeaponId[])
    expect(migrate({ loadout: ['smg', 'pistol', 'axe', 'knife'] }).loadout).toEqual([
      'smg',
      'pistol',
      'axe',
    ] as WeaponId[])
    expect(migrate({ loadout: 'smg' }).loadout).toEqual(DEFAULT)
    expect(migrate({ loadout: [] }).loadout).toEqual(DEFAULT)
  })

  test('weapon in the wrong slot falls back per slot', () => {
    expect(migrate({ loadout: ['knife', 'shotgun', 'pistol'] }).loadout).toEqual(DEFAULT)
    expect(migrate({ loadout: ['sniper', 'knife', 'katana'] }).loadout).toEqual([
      'sniper',
      'pistol',
      'katana',
    ] as WeaponId[])
  })

  test('setEquippedSlot persists, rejects wrong slot, and does not mutate the read copy', async () => {
    const backend = memoryBackend()
    const a = createMetaStore(backend)
    await a.load()
    setEquippedSlot(a, 0, 'sniper')
    setEquippedSlot(a, 2, 'axe')
    expect(() => setEquippedSlot(a, 1, 'shotgun')).toThrow()
    expect(() => setEquippedSlot(a, 3, 'axe')).toThrow()
    expect(equippedLoadout(a)).toEqual(['sniper', 'pistol', 'axe'])
    await a.save({})
    const b = createMetaStore(backend)
    await b.load()
    expect(equippedLoadout(b)).toEqual(['sniper', 'pistol', 'axe'])
  })
})

describe('player name', () => {
  test('trims, collapses spaces, max 16 characters', () => {
    expect(sanitizePlayerName('  Ana   Maria  ')).toBe('Ana Maria')
    expect(sanitizePlayerName('a'.repeat(30)).length).toBe(PLAYER_NAME_MAX)
    expect(sanitizePlayerName('')).toBe(DEFAULT_PLAYER_NAME)
  })
})

describe('meta store', () => {
  test('saves and loads again (name + wallet)', async () => {
    const backend = memoryBackend()
    const a = createMetaStore(backend)
    await a.load()
    await a.save({ playerName: 'Zé' })
    await setWalletCoins(a, 50)
    const b = createMetaStore(backend)
    await b.load()
    expect(b.data.playerName).toBe('Zé')
    expect(walletCoins(b)).toBe(50)
    expect((backend.value as { version: number }).version).toBe(SAVE_VERSION)
  })

  test('a broken backend gives the defaults', async () => {
    const store = createMetaStore({
      read: () => Promise.reject(new Error('boom')),
      write: () => Promise.resolve(),
    })
    expect(await store.load()).toEqual(defaultSave())
  })
})
