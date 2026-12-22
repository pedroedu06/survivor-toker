import { afterEach, describe, expect, test } from 'bun:test'
import {
  classMods,
  MAX_EQUIPPED_MODS,
  maxEquippedFor,
  modList,
  sanitizeEquippedMods,
} from '../data/weaponMods'
import { assaultRifle, knife } from '../data/weapons'
import { createMetaStore, memoryBackend, migrate, SAVE_VERSION } from './save'
import { equippedMods, equippedModsFor, setUnlockAllMods, toggleMod } from './weaponModsOwned'

async function storeWith(raw: unknown) {
  const store = createMetaStore(memoryBackend(raw))
  await store.load()
  return store
}

/** Every rifle mod bought for the M16. */
const allLevels = [5, 10, 15, 20, 25, 30, 35, 40, 45, 50]

afterEach(() => setUnlockAllMods(false))

describe('rifle mod table', () => {
  test('10 rifle mods on levels 5..50, unique ids, two magazines in one group', () => {
    const rifle = classMods.rifle ?? []
    expect(rifle.map((m) => m.level)).toEqual(allLevels)
    expect(new Set(modList.map((m) => m.id)).size).toBe(modList.length)
    expect(rifle.filter((m) => m.group === 'mag').map((m) => m.id)).toEqual([
      'rifle_ext_mag',
      'rifle_drum',
    ])
    expect(MAX_EQUIPPED_MODS).toBe(5)
    expect(maxEquippedFor(assaultRifle)).toBe(5)
    expect(maxEquippedFor(knife)).toBe(3)
  })

  test('sanitize: known, unique, one per group, at most 5', () => {
    expect(
      sanitizeEquippedMods(assaultRifle, [
        'rifle_ext_mag',
        'rifle_drum',
        'nope',
        'rifle_crit',
        'rifle_crit',
        'rifle_laser',
        'rifle_marked',
        'rifle_overload',
        'rifle_heavy_ammo',
      ]),
    ).toEqual(['rifle_ext_mag', 'rifle_crit', 'rifle_laser', 'rifle_marked', 'rifle_overload'])
  })
})

describe('equipping mods (MODIFICAR)', () => {
  test('a mod must be bought first (DEV unlock-all skips it)', async () => {
    const store = await storeWith({})
    expect(toggleMod(store, 'assault_rifle', 'rifle_laser')).toBe('locked')
    setUnlockAllMods(true)
    expect(toggleMod(store, 'assault_rifle', 'rifle_laser')).toBe('equipped')
    // DEV never writes bought levels to the save.
    expect(store.data.ownedMods.assault_rifle).toBeUndefined()
  })

  test('equip, unequip, max 5 and magazine swap', async () => {
    const store = await storeWith({ ownedMods: { assault_rifle: allLevels } })
    const id = 'assault_rifle'
    for (const m of [
      'rifle_ext_mag',
      'rifle_laser',
      'rifle_heavy_ammo',
      'rifle_fast_reload',
      'rifle_crit',
    ] as const) {
      expect(toggleMod(store, id, m)).toBe('equipped')
    }
    expect(toggleMod(store, id, 'rifle_overload')).toBe('full')
    // The drum takes the extended magazine's square, even with 5 on.
    expect(toggleMod(store, id, 'rifle_drum')).toBe('swapped')
    expect(equippedMods(store, id)).toEqual([
      'rifle_drum',
      'rifle_laser',
      'rifle_heavy_ammo',
      'rifle_fast_reload',
      'rifle_crit',
    ])
    expect(toggleMod(store, id, 'rifle_laser')).toBe('unequipped')
    expect(toggleMod(store, id, 'rifle_overload')).toBe('equipped')
    expect(equippedMods(store, id)).toHaveLength(5)
  })

  test('only mods of the weapon class; each weapon has its own list', async () => {
    const store = await storeWith({
      ownedMods: { assault_rifle: allLevels, ak47: allLevels, smg: allLevels },
    })
    expect(toggleMod(store, 'smg', 'rifle_drum')).toBe('invalid')
    toggleMod(store, 'assault_rifle', 'rifle_drum')
    toggleMod(store, 'ak47', 'rifle_crit')
    expect(equippedModsFor(store, ['assault_rifle', 'pistol', 'knife'])).toEqual({
      assault_rifle: ['rifle_drum'],
    })
    expect(equippedModsFor(store, ['ak47', 'pistol', 'knife'])).toEqual({ ak47: ['rifle_crit'] })
  })

  test('a mod no longer owned is not applied to the run', async () => {
    const store = await storeWith({
      ownedMods: { assault_rifle: [5] },
      equippedMods: { assault_rifle: ['rifle_ext_mag', 'rifle_overload'] },
    })
    expect(equippedModsFor(store, ['assault_rifle'])).toEqual({ assault_rifle: ['rifle_ext_mag'] })
  })
})

describe('save v9 (equippedMods)', () => {
  test('v8 save gets an empty map; junk is dropped entry by entry', () => {
    expect(SAVE_VERSION).toBeGreaterThanOrEqual(9)
    expect(migrate({ version: 8 }).equippedMods).toEqual({})
    expect(
      migrate({
        version: 9,
        equippedMods: {
          assault_rifle: ['rifle_drum', 'rifle_ext_mag', 'x'],
          smg: ['rifle_drum'],
          nope: ['rifle_crit'],
          scar: 'rifle_crit',
        },
      }).equippedMods,
    ).toEqual({ assault_rifle: ['rifle_drum'] })
  })
})
