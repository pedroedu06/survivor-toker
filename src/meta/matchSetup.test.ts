import { describe, expect, test } from 'bun:test'
import { selectedSetup, selectSetup } from './matchSetup'
import { createMetaStore, memoryBackend, migrate, SAVE_VERSION } from './save'

async function store(raw?: unknown) {
  const s = createMetaStore(memoryBackend(raw))
  await s.load()
  return s
}

describe('match setup (mode screen)', () => {
  test('defaults: Infinito, Floresta, Médio', async () => {
    expect(selectedSetup(await store())).toEqual({
      mode: 'infinity',
      map: 'forest',
      difficulty: 'normal',
    })
  })

  test('saves an available setup', async () => {
    const s = await store()
    expect(selectSetup(s, { mode: 'infinity', map: 'forest', difficulty: 'ultra' })).toBe(true)
    expect(selectedSetup(s).difficulty).toBe('ultra')
    expect(selectSetup(s, { mode: 'infinity', map: 'snow', difficulty: 'normal' })).toBe(true)
    expect(selectedSetup(s).map).toBe('snow')
  })

  test('refuses locked modes and maps without saving', async () => {
    const s = await store()
    expect(selectSetup(s, { mode: 'story', map: 'forest', difficulty: 'hard' })).toBe(false)
    expect(selectSetup(s, { mode: 'infinity', map: 'map3', difficulty: 'hard' })).toBe(false)
    expect(selectedSetup(s).difficulty).toBe('normal')
  })

  test('migration v7 -> v8: defaults, junk and locked ids dropped', () => {
    const old = migrate({ version: 7, playerName: 'Ana' })
    expect(old.version).toBe(SAVE_VERSION)
    expect([old.mode, old.menuMap, old.difficulty]).toEqual(['infinity', 'forest', 'normal'])
    const bad = migrate({ version: 8, mode: 'rush', menuMap: 'map3', difficulty: 'insane' })
    expect([bad.mode, bad.menuMap, bad.difficulty]).toEqual(['infinity', 'forest', 'normal'])
    expect(migrate({ version: 8, difficulty: 'hard' }).difficulty).toBe('hard')
  })
})
