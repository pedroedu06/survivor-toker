import { describe, expect, test } from 'bun:test'
import { cardIds, DECK_SIZE } from '../data/cards'
import { type CharacterId, DEFAULT_CHARACTER } from '../data/characters'
import type { WeaponId } from '../data/weapons'
import { selectCharacter, selectedCharacter } from './character'
import { equipCard, equippedDeck, unequipCard } from './deck'
import { equippedLoadout, setEquippedSlot } from './loadout'
import { DEFAULT_PLAYER_NAME, PLAYER_NAME_MAX, sanitizePlayerName } from './profile'
import { createMetaStore, defaultSave, memoryBackend, migrate, SAVE_VERSION } from './save'
import { setWalletCoins, setWalletGems, walletCoins, walletGems } from './wallet'
import { addWeaponXp, allWeaponXp, weaponXp } from './weaponXp'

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
      walletGems: 0,
      loadout: ['assault_rifle', 'pistol', 'knife'] as WeaponId[],
      weaponXp: {},
      ownedCards: ['damage_common'],
      deck: [],
      character: DEFAULT_CHARACTER,
      ownedCharacters: ['soldier'],
      ownedMods: {},
      equippedMods: {},
      mode: 'infinity',
      menuMap: 'forest',
      difficulty: 'normal',
      bestRounds: {},
      ownedWeapons: ['assault_rifle', 'pistol', 'knife'],
      ownedWeaponSkins: [],
      pendingCrates: [],
    })
  })

  test('bad values are fixed', () => {
    const s = migrate({ version: 1, playerName: '   ', walletCoins: -5, walletGems: -2 })
    expect(s.playerName).toBe(DEFAULT_PLAYER_NAME)
    expect(s.walletCoins).toBe(0)
    expect(s.walletGems).toBe(0)
    expect(migrate({ walletCoins: Number.NaN }).walletCoins).toBe(0)
    expect(migrate({ walletCoins: 9.7 }).walletCoins).toBe(9)
    expect(migrate({ walletGems: Number.NaN }).walletGems).toBe(0)
    expect(migrate({ walletGems: 4.9 }).walletGems).toBe(4)
    expect(migrate({ playerName: 7 }).playerName).toBe(DEFAULT_PLAYER_NAME)
  })
})

describe('loadout migration', () => {
  const DEFAULT: WeaponId[] = ['assault_rifle', 'pistol', 'knife']

  test('v1 save (no loadout) gets the default loadout', () => {
    const s = migrate({ version: 1, playerName: 'Ana', walletCoins: 5 })
    expect(s.loadout).toEqual(DEFAULT)
    expect(s.playerName).toBe('Ana')
    expect(s.version).toBe(SAVE_VERSION)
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
    await a.save({ ownedWeapons: ['sniper', 'axe'] })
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

describe('weapon XP migration', () => {
  test('v1 and v2 saves migrate to zero XP', () => {
    expect(migrate({ version: 1, playerName: 'Ana' }).weaponXp).toEqual({})
    const v2 = migrate({ version: 2, loadout: ['shotgun', 'pistol', 'katana'] })
    expect(v2.weaponXp).toEqual({})
    expect(v2.version).toBe(SAVE_VERSION)
    expect(v2.loadout).toEqual(['shotgun', 'pistol', 'katana'])
  })

  test('valid XP map round-trips', () => {
    const weaponXp = { shotgun: 120, knife: 5.5 }
    const s = migrate({ version: 3, weaponXp })
    expect(s.weaponXp).toEqual(weaponXp)
    expect(migrate(s)).toEqual(s)
  })

  test('unknown id is dropped without losing the others', () => {
    expect(migrate({ weaponXp: { nope: 10, shotgun: 7 } }).weaponXp).toEqual({ shotgun: 7 })
  })

  test('bad value becomes 0 without losing the others', () => {
    const bad = {
      shotgun: -1,
      knife: Number.NaN,
      axe: '5',
      smg: Number.POSITIVE_INFINITY,
      sniper: null,
      pistol: 40,
    }
    expect(migrate({ weaponXp: bad }).weaponXp).toEqual({
      shotgun: 0,
      knife: 0,
      axe: 0,
      smg: 0,
      sniper: 0,
      pistol: 40,
    })
  })

  test('non-object weaponXp gives an empty map', () => {
    for (const v of [7, 'x', null, [1, 2]]) expect(migrate({ weaponXp: v }).weaponXp).toEqual({})
  })

  test('addWeaponXp accumulates, persists and ignores bad amounts', async () => {
    const backend = memoryBackend()
    const a = createMetaStore(backend)
    await a.load()
    addWeaponXp(a, 'shotgun', 10)
    addWeaponXp(a, 'shotgun', 5)
    addWeaponXp(a, 'knife', 1)
    for (const bad of [0, -3, Number.NaN, Number.POSITIVE_INFINITY]) addWeaponXp(a, 'axe', bad)
    expect(weaponXp(a, 'shotgun')).toBe(15)
    expect(weaponXp(a, 'axe')).toBe(0)
    expect(allWeaponXp(a)).toEqual({ shotgun: 15, knife: 1 })
    await a.save({})
    const b = createMetaStore(backend)
    await b.load()
    expect(allWeaponXp(b)).toEqual({ shotgun: 15, knife: 1 })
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
    await setWalletGems(a, 12)
    const b = createMetaStore(backend)
    await b.load()
    expect(b.data.playerName).toBe('Zé')
    expect(walletCoins(b)).toBe(50)
    expect(walletGems(b)).toBe(12)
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

describe('deck cards', () => {
  test('v3 save gets every starter card and an empty deck', () => {
    const s = migrate({ version: 3, playerName: 'Ana' })
    expect(s.ownedCards).toEqual(['damage_common'])
    expect(s.deck).toEqual([])
  })

  test('deck drops unknown, repeated and extra ids, keeps order', () => {
    const s = migrate({
      version: 4,
      deck: [
        'damage_rare',
        'nope',
        'damage_rare',
        'damage_epic',
        7,
        'fire_rate_common',
        'shotgun_area_common',
        'melee_speed_rare',
        'damage_common',
      ],
    })
    expect(s.deck).toEqual([
      'damage_rare',
      'damage_epic',
      'fire_rate_common',
      'shotgun_area_common',
      'melee_speed_rare',
    ])
    expect(s.deck.length).toBe(DECK_SIZE)
  })

  test('equip / unequip through the store', async () => {
    const b = createMetaStore(memoryBackend())
    await b.load()
    await b.save({ ownedCards: [...cardIds] })
    expect(equipCard(b, 'damage_common')).toBe('equipped')
    expect(equipCard(b, 'damage_common')).toBe('already')
    for (const id of [
      'damage_rare',
      'damage_epic',
      'damage_legendary',
      'ignore_armor_mythic',
    ] as const)
      expect(equipCard(b, id)).toBe('equipped')
    expect(equipCard(b, 'smg_damage_legendary')).toBe('full')
    expect(unequipCard(b, 'damage_rare')).toBe(true)
    expect(unequipCard(b, 'damage_rare')).toBe(false)
    expect(equippedDeck(b)).toEqual([
      'damage_common',
      'damage_epic',
      'damage_legendary',
      'ignore_armor_mythic',
    ])
  })
})

describe('character selection', () => {
  test('v5 save (no character) gets soldier', () => {
    const s = migrate({ version: 5, playerName: 'Ana', walletGems: 10 })
    expect(s.version).toBe(SAVE_VERSION)
    expect(s.character).toBe('soldier')
  })

  test('locked or unknown character id falls back to default', () => {
    expect(migrate({ version: 6, character: 'locked6' }).character).toBe('soldier')
    expect(migrate({ version: 6, character: 'ghost' }).character).toBe('soldier')
    expect(migrate({ version: 6, character: 42 }).character).toBe('soldier')
    expect(migrate({ version: 6, character: 'soldier' }).character).toBe('soldier')
  })

  test('selectCharacter saves available ids and rejects locked or unknown ids', async () => {
    const backend = memoryBackend()
    let writes = 0
    const tracked = {
      read: () => backend.read(),
      write: async (v: Parameters<typeof backend.write>[0]) => {
        writes++
        await backend.write(v)
      },
    }
    const store = createMetaStore(tracked)
    await store.load()
    expect(selectedCharacter(store)).toBe('soldier')
    expect(selectCharacter(store, 'locked6')).toBe(false)
    expect(selectCharacter(store, 'unknown' as CharacterId)).toBe(false)
    expect(writes).toBe(0)
    expect(selectCharacter(store, 'soldier')).toBe(true)
    await store.save({})
    expect(writes).toBeGreaterThan(0)
    const reloaded = createMetaStore(backend)
    await reloaded.load()
    expect(selectedCharacter(reloaded)).toBe('soldier')
  })
})
