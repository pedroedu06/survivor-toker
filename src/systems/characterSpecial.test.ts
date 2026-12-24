import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputRecorder, formatRunText, parseRunText, runCharacter } from '../core/inputLog'
import { replayRun } from '../core/replay'
import { createWorld, resetWorld, setCharacter } from '../core/world'
import { getCharacter } from '../data/characters'
import {
  assaultRifle,
  axe,
  cutlass,
  katana,
  knife,
  m60,
  pistol,
  revolver,
  shotgun,
  shotgunShort,
  shotgunTactical,
  sniper,
  springfield,
} from '../data/weapons'
import {
  characterMultiplier,
  effectiveBlastDamage,
  effectiveDamage,
  effectiveFireRate,
} from './weaponStats'

const soldierDef = getCharacter('soldier')
if (!soldierDef) throw new Error('missing soldier definition')
const soldier = soldierDef

function def(id: 'ninja' | 'cowboy' | 'pirate' | 'mystic' | 'miner' | 'gunner') {
  const d = getCharacter(id)
  if (!d) throw new Error(`missing ${id}`)
  return d
}

describe('new characters specials (+30%)', () => {
  const mult = (id: Parameters<typeof def>[0], weapon: typeof pistol) =>
    characterMultiplier(createWorld({ weapon, character: def(id) }))

  test('ninja: katana only', () => {
    expect(mult('ninja', katana)).toBeCloseTo(1.3)
    expect(mult('ninja', knife)).toBe(1)
    expect(mult('ninja', assaultRifle)).toBe(1)
  })

  test('cowboy: revolver only', () => {
    expect(mult('cowboy', revolver)).toBeCloseTo(1.3)
    expect(mult('cowboy', pistol)).toBe(1)
  })

  test('mystic: every sniper', () => {
    for (const w of [sniper, springfield]) expect(mult('mystic', w)).toBeCloseTo(1.3)
    expect(mult('mystic', pistol)).toBe(1)
  })

  test('miner: axe only', () => {
    expect(mult('miner', axe)).toBeCloseTo(1.3)
    expect(mult('miner', katana)).toBe(1)
  })

  test('gunner: light machine guns only', () => {
    expect(mult('gunner', m60)).toBeCloseTo(1.3)
    expect(mult('gunner', assaultRifle)).toBe(1)
    expect(mult('gunner', pistol)).toBe(1)
    // Ryan's bonus is for rifles, not for these.
    expect(characterMultiplier(createWorld({ weapon: m60, character: soldier }))).toBe(1)
  })

  test('pirate: every shotgun and his cutlass', () => {
    for (const w of [shotgun, shotgunTactical, shotgunShort, cutlass])
      expect(mult('pirate', w)).toBeCloseTo(1.3)
    expect(mult('pirate', assaultRifle)).toBe(1)
    expect(mult('pirate', knife)).toBe(1)
  })
})

describe('character special', () => {
  test('soldier + assault_rifle deals base * 1.1 damage (no cards/upgrades)', () => {
    const world = createWorld({ weapon: assaultRifle, character: soldier })
    expect(characterMultiplier(world)).toBeCloseTo(1.1)
    expect(effectiveDamage(world)).toBeCloseTo(assaultRifle.damage * 1.1)
    expect(effectiveFireRate(world)).toBeCloseTo(assaultRifle.fireRate)
    expect(effectiveBlastDamage(world)).toBeCloseTo(assaultRifle.blastDamage)
  })

  test('soldier + pistol deals base damage (no bonus)', () => {
    const world = createWorld({ weapon: pistol, character: soldier })
    expect(characterMultiplier(world)).toBe(1)
    expect(effectiveDamage(world)).toBeCloseTo(pistol.damage)
  })

  test('character null deals base damage on assault_rifle', () => {
    const world = createWorld({ weapon: assaultRifle })
    expect(world.character).toBeNull()
    expect(characterMultiplier(world)).toBe(1)
    expect(effectiveDamage(world)).toBeCloseTo(assaultRifle.damage)
  })

  test('setCharacter survives resetWorld', () => {
    const world = createWorld({ weapon: assaultRifle })
    setCharacter(world, soldier)
    resetWorld(world, 9)
    expect(world.character).toBe(soldier)
    expect(effectiveDamage(world)).toBeCloseTo(assaultRifle.damage * 1.1)
  })

  test('inputLog: log without character gives runCharacter null and replays with no bonus', () => {
    const baseWorld = createWorld({ seed: 13 })
    const rec = createInputRecorder(13)
    const log = rec.export(0, worldChecksum(baseWorld), 'test')
    expect(log.character).toBeUndefined()
    expect(runCharacter(log)).toBeNull()
    const replay = replayRun(log)
    expect(replay.world.character).toBeNull()
    expect(replay.matches).toBe(true)
  })

  test('inputLog: round trip keeps soldier and replays to matching checksum', () => {
    const a = createWorld({ seed: 13 })
    const b = createWorld({ seed: 13, character: soldier })
    expect(worldChecksum(a)).not.toBe(worldChecksum(b))

    const rec = createInputRecorder(13)
    rec.character = 'soldier'
    const log = rec.export(0, worldChecksum(b), 'test')
    const parsed = parseRunText(formatRunText(log, []))
    expect(parsed.v).toBe(9)
    expect(parsed.character).toBe('soldier')
    expect(runCharacter(parsed)).toBe('soldier')

    const replay = replayRun(parsed)
    expect(replay.world.character?.id).toBe('soldier')
    expect(replay.matches).toBe(true)

    expect(() => parseRunText(JSON.stringify({ ...log, character: 'locked7' }))).toThrow()
    expect(() => parseRunText(JSON.stringify({ ...log, character: 'ghost' }))).toThrow()
  })
})
