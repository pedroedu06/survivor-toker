import { describe, expect, test } from 'bun:test'
import { dailyBoxPool, rollBox } from '../core/boxPool'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, setBoxDay, type World } from '../core/world'
import { BOX_POOL_SIZE, BOX_ROLL_TIME, RARITIES, RARITY_ORDER } from '../data/box'
import { KIND_BRUTE } from '../data/enemies'
import { startBase } from '../data/maps'
import { getWeapon, slotOf } from '../data/weapons'
import { boxBlock, updateBox } from './box'
import { damageEnemy } from './collision'
import { startRound } from './rounds'
import { effectiveDamage, effectiveFireRate } from './weaponStats'

/** start_base world in the intermission with the player right in front of the box. */
function atBox(day = 7): World {
  const world = createWorld({ seed: 3, map: startBase, boxDay: day })
  startRound(world, 1)
  world.round.phase = 'intermission'
  world.round.timer = 30
  world.player.x = 0
  world.player.z = -3.6
  world.keys = 1
  return world
}

function roll(world: World): void {
  for (let t = 0; t <= Math.ceil(BOX_ROLL_TIME / FIXED_DT) + 1; t++)
    updateBox(world, false, FIXED_DT)
}

describe('daily box pool', () => {
  test('same day, same pool; another day changes it', () => {
    expect(dailyBoxPool(100)).toEqual(dailyBoxPool(100))
    const days = new Set(Array.from({ length: 10 }, (_, d) => JSON.stringify(dailyBoxPool(d))))
    expect(days.size).toBeGreaterThan(1)
  })

  test('10 weapons: 3 common, 3 rare, 2 epic, 1 legendary, 1 mythic, no repeated pair', () => {
    for (let day = 0; day < 50; day++) {
      const pool = dailyBoxPool(day)
      expect(pool.length).toBe(BOX_POOL_SIZE)
      for (const r of RARITY_ORDER) {
        expect(pool.filter((e) => e.rarity === r).length).toBe(RARITIES[r].perPool)
      }
      const pairs = new Set(pool.map((e) => `${e.weapon}|${e.rarity}`))
      expect(pairs.size).toBe(pool.length)
      for (const e of pool) expect(getWeapon(e.weapon)).toBeDefined()
    }
  })

  test('rarer entries come out less often', () => {
    const pool = dailyBoxPool(3)
    const counts: Record<string, number> = {}
    const n = 20_000
    for (let i = 0; i < n; i++) {
      const e = rollBox(pool, (i * 0.618034) % 1, (i * 0.414214) % 1)
      if (e) counts[e.rarity] = (counts[e.rarity] ?? 0) + 1
    }
    expect(counts.common ?? 0).toBeGreaterThan(counts.rare ?? 0)
    expect(counts.rare ?? 0).toBeGreaterThan(counts.epic ?? 0)
    expect(counts.epic ?? 0).toBeGreaterThan(counts.legendary ?? 0)
    expect(counts.legendary ?? 0).toBeGreaterThan(counts.mythic ?? 0)
    expect(counts.mythic ?? 0).toBeGreaterThan(0)
  })
})

describe('opening the box', () => {
  test('only in the intermission and next to the box', () => {
    const world = atBox()
    world.round.phase = 'active'
    expect(boxBlock(world)).toBe('notIntermission')
    updateBox(world, true, FIXED_DT)
    expect(world.box.timer).toBe(0)

    world.round.phase = 'intermission'
    world.player.z = 2
    expect(boxBlock(world)).toBe('far')
    updateBox(world, true, FIXED_DT)
    expect(world.box.timer).toBe(0)

    const noBox = createWorld({ seed: 1 })
    expect(boxBlock(noBox)).toBe('noBox')
  })

  test('rolls a pool weapon; after the roll it is in its slot, equipped, with its rarity', () => {
    const world = atBox()
    expect(boxBlock(world)).toBeNull()
    updateBox(world, true, FIXED_DT)
    const prize = world.box.prize
    expect(prize).not.toBeNull()
    expect(world.box.timer).toBeCloseTo(BOX_ROLL_TIME)
    expect(world.box.opened).toBe(1)
    expect(boxBlock(world)).toBe('rolling')
    if (!prize) return
    expect(world.boxPool).toContainEqual(prize)
    roll(world)
    expect(world.box.timer).toBe(0)
    expect(world.box.prize).toBeNull()
    const def = getWeapon(prize.weapon)
    if (!def) throw new Error('prize weapon missing')
    const slot = slotOf(def)
    expect(world.weapon.id).toBe(prize.weapon)
    expect(world.player.slot).toBe(slot)
    // A copy with the prize's rarity build.
    expect(world.loadout[slot]?.id).toBe(def.id)
    expect(world.slotRarity[slot]).toBe(prize.rarity)
  })

  test('the roll finishes even if the next round starts', () => {
    const world = atBox()
    updateBox(world, true, FIXED_DT)
    const prize = world.box.prize
    world.round.phase = 'active'
    roll(world)
    expect(world.box.timer).toBe(0)
    expect(prize).not.toBeNull()
    expect(world.weapon.id).toBe(prize?.weapon ?? world.initialWeapon.id)
  })

  test('a mythic melee weapon comes with all 5 of its mods (more than a player equips)', () => {
    const world = atBox()
    const def = getWeapon('katana')
    if (!def) throw new Error('katana missing')
    stepWorld(world, { ...createInputState(), dev: 'box:katana:mythic' }, FIXED_DT)
    expect(world.slotRarity[slotOf(def)]).toBe('mythic')
    expect(effectiveDamage(world)).toBeCloseTo(def.damage * 3) // inferno
    expect(world.weapon.meleeArcDeg).toBe(360)
    expect(world.weapon.special?.waveEvery).toBe(4)
    expect(effectiveFireRate(world)).toBe(def.fireRate)
  })

  test('a box prize comes with its rarity build (mythic MP5: 9.8 damage, 80 rounds)', () => {
    const world = atBox()
    world.box.prize = { weapon: 'smg', rarity: 'mythic', build: 0 }
    world.box.timer = FIXED_DT
    updateBox(world, false, FIXED_DT)
    expect(world.weapon.id).toBe('smg')
    expect(world.weapon.damage).toBeCloseTo(9.8)
    expect(world.weapon.magSize).toBe(80)
    expect(world.player.ammo).toBe(80)
  })

  test('dev box command gives the build too (legendary: 4 mods)', () => {
    const world = atBox()
    stepWorld(world, { ...createInputState(), dev: 'box:smg:legendary:1' }, FIXED_DT)
    // Legendary build 1: hollow points, shock, ricochet, drum.
    expect(world.weapon.damage).toBeCloseTo(0.7 * 3.5)
    expect(world.weapon.magSize).toBe(60)
    expect(world.weapon.special?.shockChance).toBeGreaterThan(0)
  })

  test('the daily pool can be changed for a replay', () => {
    const world = atBox(1)
    setBoxDay(world, 2)
    expect(world.boxDay).toBe(2)
    expect(world.boxPool).toEqual(dailyBoxPool(2))
  })
})

describe('box keys', () => {
  test('opening spends a key; without one the box stays shut', () => {
    const world = atBox()
    updateBox(world, true, FIXED_DT)
    expect(world.keys).toBe(0)
    expect(world.box.opened).toBe(1)
    roll(world)
    world.box.openedRound = 0 // as if in another intermission
    expect(boxBlock(world)).toBe('noKey')
    updateBox(world, true, FIXED_DT)
    expect(world.box.opened).toBe(1)
  })

  test('keys pile up, but only one opening per intermission', () => {
    const world = atBox()
    world.keys = 3
    updateBox(world, true, FIXED_DT)
    roll(world)
    expect(boxBlock(world)).toBe('usedThisBreak')
    updateBox(world, true, FIXED_DT)
    expect(world.box.opened).toBe(1)
    expect(world.keys).toBe(2)
    // Next intermission: open again.
    world.round.number++
    expect(boxBlock(world)).toBeNull()
    updateBox(world, true, FIXED_DT)
    expect(world.box.opened).toBe(2)
    expect(world.keys).toBe(1)
  })

  test('DEV boxFree: open as often as wanted', () => {
    const world = atBox()
    stepWorld(world, { ...createInputState(), dev: 'keys:5;boxFree' }, FIXED_DT)
    world.round.phase = 'intermission'
    world.round.timer = 30
    for (let i = 0; i < 3; i++) {
      updateBox(world, true, FIXED_DT)
      roll(world)
    }
    expect(world.box.opened).toBe(3)
  })

  test('a new run starts without keys', () => {
    const world = createWorld({ seed: 1, map: startBase })
    expect(world.keys).toBe(0)
  })

  test('each boss killed drops one key; a normal zombie none', () => {
    const world = createWorld({ seed: 1, map: startBase })
    startRound(world, 1)
    const e = world.enemies[0]
    const b = world.enemies[1]
    if (!e || !b) throw new Error('no slots')
    for (const [z, kind] of [
      [e, 0],
      [b, KIND_BRUTE],
    ] as const) {
      z.active = true
      z.hp = 1
      z.kind = kind
      world.activeEnemies++
    }
    damageEnemy(world, e, 5)
    expect(world.keys).toBe(0)
    damageEnemy(world, b, 5)
    expect(world.keys).toBe(1)
  })
})

describe('box in a recorded run', () => {
  test('opening the box replays to the same state (day and command in the log)', () => {
    const world = createWorld({ seed: 9, map: startBase, boxDay: 321 })
    world.debugGod = true
    const rec = createInputRecorder(9, startBase.id)
    rec.day = 321
    const input = createInputState()
    for (let t = 0; t < 60 * 9; t++) {
      Object.assign(input, createInputState())
      if (t === 1) input.dev = 'round:1;keys:1'
      if (t === 2) input.dev = 'endRound'
      if (t > 3 && t < 70) input.moveZ = -1
      if (t === 90) input.openBox = true
      quantizeInput(input)
      rec.record(t, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.box.opened).toBe(1)
    expect(world.box.timer).toBe(0)
    expect(world.keys).toBe(0)
    const log = rec.export(world.tick, worldChecksum(world), 'test')
    expect(log.day).toBe(321)
    expect(log.c.some((c) => c[10] === 1)).toBe(true)
    expect(replayRun(log).matches).toBe(true)
  })
})
