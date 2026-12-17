import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, type World } from '../core/world'
import { KIND_BRUTE, KIND_KNIGHT } from '../data/enemies'
import { classMods, type ModId, moddedWeapon } from '../data/weaponMods'
import { knife, SLOT_PRIMARY, sniper, springfield, weaponById } from '../data/weapons'
import { updateBurn } from './burn'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { switchSlot, updateWeapons } from './weapons'

/** A world holding the M24 (primary slot) with these mods, a round running. */
function sniperWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({
    seed,
    loadout: [sniper, weaponById('pistol'), knife],
    mods: { sniper: mods },
  })
  switchSlot(world, SLOT_PRIMARY)
  world.player.swapTimer = 0
  world.player.facingX = 0
  world.player.facingZ = 1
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
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

function fire(world: World) {
  world.player.fireCooldown = 0
  world.player.ammo = world.weapon.magSize
  const before = new Set(world.projectiles.filter((p) => p.active))
  updateWeapons(world, FIXED_DT, false, true)
  const shot = world.projectiles.find((p) => p.active && !before.has(p))
  if (!shot) throw new Error('no shot')
  return shot
}

/** Fires one shot and drags it through each zombie in turn, resolving the hits. */
function shootThrough(world: World, line: Enemy[]) {
  const shot = fire(world)
  for (const e of line) {
    if (!shot.active) break
    shot.x = e.x
    shot.z = e.z
    updateCollision(world)
  }
  return shot
}

describe('sniper mods: stats', () => {
  test('10 mods on levels 5..50', () => {
    expect(classMods.sniper?.map((m) => m.level)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
  })

  test('mag, scope, bolt, reload; Springfield too', () => {
    const w = moddedWeapon(sniper, [
      'sniper_ext_mag',
      'sniper_scope',
      'sniper_smooth_bolt',
      'sniper_fast_reload',
    ])
    expect(w.magSize).toBe(8)
    expect(w.projectileLifetime).toBeCloseTo(1.3)
    expect(w.fireRate).toBeCloseTo(1.25)
    expect(w.reloadTime).toBeCloseTo(2.17 * 0.65)
    expect(moddedWeapon(springfield, ['sniper_ext_mag']).magSize).toBe(8)
  })

  test('max damage build: heavy caliber x railgun = x5 (5 -> 25)', () => {
    expect(moddedWeapon(sniper, ['sniper_heavy_caliber', 'sniper_railgun']).damage).toBeCloseTo(25)
  })
})

describe('sniper mods: full penetration', () => {
  test('goes through a whole line, armor included', () => {
    const world = sniperWorld(['sniper_full_pen'])
    const line = [0, 1, 2, 3, 4, 5].map((i) =>
      zombieAt(world, 0, 5 + i, 1e6, i === 2 ? KIND_KNIGHT : 0),
    )
    const hp = line.map((e) => e.hp)
    shootThrough(world, line)
    expect(line.every((e, i) => e.hp < (hp[i] ?? 0))).toBe(true)
  })

  test('without it the base shot stops after 3 zombies', () => {
    const world = sniperWorld([])
    const line = [0, 1, 2, 3, 4].map((i) => zombieAt(world, 0, 5 + i, 1e6))
    shootThrough(world, line)
    expect(line.filter((e) => e.hp < 1e6)).toHaveLength(3)
  })
})

describe('sniper mods: giant slayer', () => {
  test('+5% of max HP per hit, 1% on bosses', () => {
    const world = sniperWorld(['sniper_giant_slayer'])
    const e = zombieAt(world, 0, 5, 1000)
    shootThrough(world, [e])
    expect(1000 - e.hp).toBeCloseTo(sniper.damage + 50, 0)
    const boss = zombieAt(world, 3, 5, 10000, KIND_BRUTE)
    shootThrough(world, [boss])
    expect(10000 - boss.hp).toBeCloseTo(sniper.damage + 100, 0)
  })
})

describe('sniper mods: head burst', () => {
  test('a zombie the shot kills explodes on its neighbours', () => {
    const world = sniperWorld(['sniper_head_burst'])
    const victim = zombieAt(world, 0, 5, 1)
    const near = zombieAt(world, 1, 5, 1000)
    shootThrough(world, [victim])
    expect(victim.active).toBe(false)
    expect(world.burstCount).toBe(1)
    updateBurn(world, FIXED_DT)
    expect(near.hp).toBeCloseTo(1000 - sniper.damage * 0.5)
  })
})

describe('sniper mods: railgun', () => {
  test('leaves a burning trail that sets zombies on it on fire', () => {
    const world = sniperWorld(['sniper_railgun'])
    fire(world)
    const t = world.trails.find((x) => x.timer > 0)
    expect(t).toBeDefined()
    const onTrail = zombieAt(world, 0.2, 10, 1000)
    const off = zombieAt(world, 4, 10, 1000)
    world.tick = 0
    updateBurn(world, FIXED_DT)
    expect(onTrail.burnTimer).toBeGreaterThan(0)
    expect(off.burnTimer).toBe(0)
  })
})

describe('sniper mods: replay', () => {
  test('a run with every effect replays to the same checksum', () => {
    const mods = {
      sniper: [
        'sniper_railgun',
        'sniper_head_burst',
        'sniper_giant_slayer',
        'sniper_crit',
        'sniper_full_pen',
      ] as ModId[],
    }
    const loadout = [sniper, weaponById('pistol'), knife]
    const world = createWorld({ seed: 4, loadout, mods })
    const rec = createInputRecorder(4)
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
    const r = replayRun(log, 60)
    expect(r.firstProblem).toBeNull()
    expect(r.matches).toBe(true)
  })
})
