import { describe, expect, test } from 'bun:test'
import { bestRound, recordRound } from './records'
import { createMetaStore, defaultSave, memoryBackend, migrate } from './save'

describe('round records', () => {
  test('go up, never down, one per difficulty', async () => {
    const store = createMetaStore(memoryBackend())
    await store.load()
    expect(bestRound(store, 'normal')).toBe(0)
    expect(recordRound(store, 'normal', 7)).toBe(true)
    expect(recordRound(store, 'normal', 7)).toBe(false)
    expect(recordRound(store, 'normal', 3)).toBe(false)
    expect(recordRound(store, 'hard', 2)).toBe(true)
    for (const bad of [0, -1, 2.5, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(recordRound(store, 'easy', bad)).toBe(false)
    }
    expect(store.data.bestRounds).toEqual({ normal: 7, hard: 2 })
  })

  test('are still there after loading the save again', async () => {
    const backend = memoryBackend()
    const a = createMetaStore(backend)
    await a.load()
    recordRound(a, 'ultra', 12)
    await a.save({ playerName: 'Ana' })
    const b = createMetaStore(backend)
    await b.load()
    expect(bestRound(b, 'ultra')).toBe(12)
  })

  test('a v9 save keeps everything and starts with no records', () => {
    const { bestRounds: _, ...v9 } = { ...defaultSave(), playerName: 'Ana', walletCoins: 40 }
    const s = migrate({ ...v9, version: 9 })
    expect(s).toEqual({ ...defaultSave(), playerName: 'Ana', walletCoins: 40 })
    expect(s.bestRounds).toEqual({})
  })

  test('broken values are dropped one by one', () => {
    const raw = { easy: 4, normal: -2, hard: 'x', ultra: 9.8, nightmare: 5 }
    expect(migrate({ bestRounds: raw }).bestRounds).toEqual({ easy: 4, ultra: 9 })
    expect(migrate({ bestRounds: [1, 2] }).bestRounds).toEqual({})
  })
})
