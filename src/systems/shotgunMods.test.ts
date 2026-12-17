import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, type World } from '../core/world'
import { KIND_BRUTE } from '../data/enemies'
import {
  BOSS_BURN_SHARE,
  classMods,
  isModLevel,
  type ModId,
  moddedWeapon,
  rewardTrackFor,
} from '../data/weaponMods'
import { knife, SLOT_PRIMARY, shotgun, weaponById } from '../data/weapons'
import { burnDps, updateBurn } from './burn'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { switchSlot, updateWeapons } from './weapons'

/** A world holding the 870 (primary slot) with these mods, a round running. */
function shotgunWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({
    seed,
    loadout: [shotgun, weaponById('pistol'), knife],
    mods: { shotgun: mods },
  })
  switchSlot(world, SLOT_PRIMARY)
  world.player.swapTimer = 0
  startRound(world, 1)
  return world
}

function zombieAt(world: World, x: number, z: number, hp = 100, kind = 0): Enemy {
  const e = world.enemies.find((x) => !x.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = e.maxHp = hp
  e.kind = kind
  e.kbX = e.kbZ = 0
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

/** Fires one shot and moves every new pellet onto `e`, then resolves the hits. */
function shootInto(world: World, e: Enemy) {
  world.player.fireCooldown = 0
  world.player.ammo = world.weapon.magSize
  const before = new Set(world.projectiles.filter((p) => p.active))
  updateWeapons(world, FIXED_DT, false, true)
  const shots = world.projectiles.filter((p) => p.active && !before.has(p))
  for (const p of shots) {
    p.x = e.x
    p.z = e.z
  }
  updateCollision(world)
  return shots
}

describe('shotgun mods: stats', () => {
  test('10 mods on levels 5..50', () => {
    expect(classMods.shotgun?.map((m) => m.level)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
  })

  test('tube, choke, buckshot, double load, extra charge, explosive shells', () => {
    const w = moddedWeapon(shotgun, [
      'shotgun_ext_tube',
      'shotgun_choke',
      'shotgun_buckshot',
      'shotgun_double_load',
      'shotgun_extra_charge',
    ])
    expect(w.magSize).toBe(8)
    expect(w.pelletFanDeg).toBeCloseTo(11)
    expect(w.projectileLifetime).toBeCloseTo(0.56)
    expect(w.damage).toBeCloseTo(3.75)
    expect(w.reloadTime).toBeCloseTo(2.67 / 2)
    expect(w.pellets).toBe(7)
    const ex = moddedWeapon(shotgun, ['shotgun_explosive'])
    expect(ex.blastRadius).toBeCloseTo(1.8)
    expect(ex.blastDamage).toBeCloseTo(5)
  })

  test('max damage build: buckshot x dragon = ~x6.75 per pellet (about 10)', () => {
    expect(moddedWeapon(shotgun, ['shotgun_buckshot', 'shotgun_dragon']).damage).toBeCloseTo(10.125)
  })

  test('a shot fires the extra pellets', () => {
    const world = shotgunWorld(['shotgun_extra_charge'])
    const e = zombieAt(world, 0, 30, 1e6)
    expect(shootInto(world, e)).toHaveLength(7)
  })
})

describe('shotgun mods: fire', () => {
  test('flaming shells burn 4% of max HP per second for 3 s', () => {
    const world = shotgunWorld(['shotgun_flaming'])
    const e = zombieAt(world, 0, 30, 1000)
    shootInto(world, e)
    expect(e.burnTimer).toBeCloseTo(3)
    const hp = e.hp
    for (let i = 0; i < 60; i++) updateBurn(world, FIXED_DT)
    expect(hp - e.hp).toBeCloseTo(40, 0)
    for (let i = 0; i < 200; i++) updateBurn(world, FIXED_DT)
    expect(e.burnTimer).toBe(0)
    expect(hp - e.hp).toBeCloseTo(120, 0)
  })

  test('bosses burn at most 1% per second', () => {
    const world = shotgunWorld(['shotgun_flaming'])
    const boss = zombieAt(world, 0, 30, 10000, KIND_BRUTE)
    shootInto(world, boss)
    expect(burnDps(boss)).toBeCloseTo(10000 * BOSS_BURN_SHARE)
  })

  test('without fire mods nothing burns', () => {
    const world = shotgunWorld([])
    const e = zombieAt(world, 0, 30, 1000)
    shootInto(world, e)
    expect(e.burnTimer).toBe(0)
  })

  test('wildfire: a burning zombie sets the ones touching it on fire', () => {
    const world = shotgunWorld(['shotgun_wildfire'])
    const a = zombieAt(world, 0, 30, 1000)
    const touching = zombieAt(world, 0.7, 30, 1000)
    const far = zombieAt(world, 6, 30, 1000)
    shootInto(world, a)
    world.tick = 0 // spread check runs on this step
    updateBurn(world, FIXED_DT)
    expect(touching.burnTimer).toBeGreaterThan(0)
    expect(far.burnTimer).toBe(0)
  })

  test('flaming shells alone do not spread', () => {
    const world = shotgunWorld(['shotgun_flaming'])
    const a = zombieAt(world, 0, 30, 1000)
    const touching = zombieAt(world, 0.7, 30, 1000)
    shootInto(world, a)
    world.tick = 0
    updateBurn(world, FIXED_DT)
    expect(touching.burnTimer).toBe(0)
  })

  test("dragon's breath: a zombie dying while it burns explodes on its neighbours", () => {
    const world = shotgunWorld(['shotgun_dragon'])
    const a = zombieAt(world, 0, 30, 1000)
    const near = zombieAt(world, 1, 30, 1000)
    shootInto(world, a)
    expect(a.burnBlast).toBeGreaterThan(0)
    const nearHp = near.hp
    a.hp = 0.01 // the fire finishes it
    updateBurn(world, FIXED_DT)
    expect(a.active).toBe(false)
    expect(world.burstCount).toBe(0)
    expect(near.hp).toBeLessThan(nearHp - 5)
  })
})

describe('shotgun mods: brutal kick', () => {
  test('a survivor is pushed along the shot; without the mod it is not', () => {
    const kicked = shotgunWorld(['shotgun_kick'])
    const e = zombieAt(kicked, 0, 30, 1e6)
    shootInto(kicked, e)
    expect(Math.hypot(e.kbX, e.kbZ)).toBeGreaterThan(5)
    const plain = shotgunWorld([])
    const f = zombieAt(plain, 0, 30, 1e6)
    shootInto(plain, f)
    expect(Math.hypot(f.kbX, f.kbZ)).toBe(0)
  })
})

describe('melee track', () => {
  test('5 items at levels 10..50, prices 200..1000', () => {
    const track = rewardTrackFor(knife)
    expect(track.map((e) => e.level)).toEqual([10, 20, 30, 40, 50])
    expect(track.map((e) => e.price)).toEqual([200, 400, 600, 800, 1000])
    expect(isModLevel(5, knife)).toBe(false)
    expect(isModLevel(10, knife)).toBe(true)
    expect(rewardTrackFor(shotgun)).toHaveLength(10)
  })
})

describe('shotgun mods: replay', () => {
  test('a run with every fire mod replays to the same checksum', () => {
    const mods = {
      shotgun: [
        'shotgun_wildfire',
        'shotgun_dragon',
        'shotgun_kick',
        'shotgun_buckshot',
      ] as ModId[],
    }
    const loadout = [shotgun, weaponById('pistol'), knife]
    const world = createWorld({ seed: 9, loadout, mods })
    const rec = createInputRecorder(9)
    rec.loadout = loadout.map((w) => w.id)
    rec.mods = world.weaponMods
    const input = createInputState()
    for (let t = 0; t < 60 * 40; t++) {
      input.switchWeapon = t === 1 ? SLOT_PRIMARY : -1
      input.moveX = Math.sin(t / 50)
      input.moveZ = Math.cos(t / 70)
      input.aimX = Math.cos(t / 30)
      input.aimZ = Math.sin(t / 30)
      input.fire = true
      input.reload = t % 200 === 199
      quantizeInput(input)
      rec.record(world.tick, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.kills).toBeGreaterThan(0)
    const log = rec.export(world.tick, worldChecksum(world), 't')
    expect(replayRun(log, 60).matches).toBe(true)
    expect(replayRun(log, 60).firstProblem).toBeNull()
  })
})
