import { describe, expect, test } from 'bun:test'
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
