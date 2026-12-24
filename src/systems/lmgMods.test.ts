import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, resetWorld, type World } from '../core/world'
import { KIND_BRUTE } from '../data/enemies'
import {
  BARREL_FIRE_TIME,
  classMods,
  type ModId,
  moddedWeapon,
  modIndex,
  modList,
  SLOW_TIME,
  SPIN_GRACE,
  STORM_TIME,
} from '../data/weaponMods'
import { knife, m60, SLOT_PRIMARY, weaponById } from '../data/weapons'
import { updateBurn } from './burn'
import { updateCollision } from './collision'
import { rebuildEnemyHash, updateEnemies } from './enemies'
import { startRound } from './rounds'
import { needsReload, switchSlot, updateWeapons } from './weapons'

/** A world holding the M60 with these mods, aiming at +Z, a round running. */
function lmgWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({
    seed,
    loadout: [m60, weaponById('pistol'), knife],
    mods: { m60: mods },
  })
  switchSlot(world, SLOT_PRIMARY)
  const p = world.player
  p.swapTimer = 0
  p.facingX = 0
  p.facingZ = 1
  p.prevX = p.x
  p.prevZ = p.z
  startRound(world, 1)
  return world
}

function zombieAt(world: World, x: number, z: number, hp = 1000, kind = 0): Enemy {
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

/** One shot now; returns it. */
function fire(world: World) {
  world.player.fireCooldown = 0
  world.player.ammo = world.weapon.magSize
  const before = new Set(world.projectiles.filter((p) => p.active))
  updateWeapons(world, FIXED_DT, false, true)
  const shot = world.projectiles.find((p) => p.active && !before.has(p))
  if (!shot) throw new Error('no shot')
  return shot
}

function hit(world: World, e: Enemy) {
  const shot = fire(world)
  shot.x = e.x
  shot.z = e.z
  updateCollision(world)
  return shot
}

const hold = (world: World, seconds: number, trigger = true) => {
  world.player.autoFire = false
  const before = world.player.shots
  for (let i = 0; i < Math.round(seconds * 60); i++) {
    world.player.ammo = world.weapon.magSize
    updateWeapons(world, FIXED_DT, false, trigger)
    for (const p of world.projectiles) p.active = false
    world.activeProjectiles = 0
  }
  return world.player.shots - before
}

describe('M60 mods: list and stats', () => {
  test('10 mods on levels 5..50, appended to the checksum list', () => {
    const ids = classMods.lmg?.map((m) => m.id) ?? []
    expect(classMods.lmg?.map((m) => m.level)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
    // The pickaxe's 5 came later.
    expect(modList.slice(-15, -5).map((m) => m.id)).toEqual(ids)
    // The older mods keep the index their runs were logged with.
    expect(modIndex('rifle_ext_mag')).toBe(0)
    expect(modIndex('knife_pierce')).toBe(50)
  })

  test('belts 60 -> 90 -> 135, damage, reload', () => {
    expect(moddedWeapon(m60, ['lmg_belt']).magSize).toBe(90)
    expect(moddedWeapon(m60, ['lmg_belt', 'lmg_double_belt']).magSize).toBe(135)
    const w = moddedWeapon(m60, ['lmg_heavy_ammo', 'lmg_reload'])
    expect(w.damage).toBeCloseTo(1.5)
    expect(w.reloadTime).toBeCloseTo(4.5 * 0.65)
  })
})

describe('M60 mods: effects', () => {
  test('bipod: half the spread standing still, all of it while moving', () => {
    const widest = (moving: boolean) => {
      const world = lmgWorld(['lmg_bipod'])
      let max = 0
      for (let i = 0; i < 300; i++) {
        world.player.prevX = world.player.x - (moving ? 0.05 : 0)
        const s = fire(world)
        max = Math.max(max, Math.abs(Math.atan2(s.vx, s.vz)) * (180 / Math.PI))
        s.active = false
        world.activeProjectiles--
      }
      return max
    }
    expect(widest(false)).toBeLessThanOrEqual(m60.spreadDeg / 2 + 1e-6)
    expect(widest(true)).toBeGreaterThan(m60.spreadDeg * 0.9)
  })

  test('suppressing fire: 30% slower for a while, bosses half of it', () => {
    const walked = (mods: ModId[], kind = 0) => {
      const world = lmgWorld(mods)
      const e = zombieAt(world, 0, 8, 1e6, kind)
      hit(world, e)
      const z = e.z
      updateEnemies(world, FIXED_DT)
      return { world, e, d: Math.abs(z - e.z) }
    }
    const plain = walked([]).d
    const slow = walked(['lmg_suppress'])
    expect(slow.d / plain).toBeCloseTo(0.7, 2)
    expect(walked(['lmg_suppress'], KIND_BRUTE).e.slowShare).toBeCloseTo(0.15)
    for (let i = 0; i < SLOW_TIME * 60 + 2; i++) updateEnemies(slow.world, FIXED_DT)
    expect(slow.e.slowTimer).toBe(0)
    expect(slow.e.slowShare).toBe(0)
  })

  test('tracer: every 5th bullet goes through 2 zombies and burns them', () => {
    const world = lmgWorld(['lmg_tracer'])
    const shots = Array.from({ length: 10 }, () => fire(world))
    expect(shots.map((s) => s.tracer)).toEqual(shots.map((_, i) => i % 5 === 4))
    const t = shots[4]
    if (!t) throw new Error('no tracer')
    expect(t.pierceLeft).toBe(2)
    const line = [zombieAt(world, 0, 5), zombieAt(world, 0, 7), zombieAt(world, 0, 9)]
    for (const s of shots) if (s !== t) s.active = false
    world.activeProjectiles = 1
    for (const e of line) {
      t.x = e.x
      t.z = e.z
      updateCollision(world)
    }
    expect(line.every((e) => e.burnTimer > 0)).toBe(true)
    expect(t.active).toBe(false)
  })

  test('spin-up: up to +60% while firing, lost when it stops', () => {
    const world = lmgWorld(['lmg_spin'])
    hold(world, 4)
    expect(world.player.spin).toBeCloseTo(0.6)
    expect(hold(world, 2)).toBeGreaterThanOrEqual(28) // 9/s x 1.6 = 14.4/s
    hold(world, SPIN_GRACE + 0.1, false)
    expect(world.player.spin).toBe(0)
    const plain = lmgWorld([])
    hold(plain, 4)
    expect(plain.player.spin).toBe(0)
  })

  test('endless belt: every 150 kills, 5 s without spending ammo', () => {
    const world = lmgWorld(['lmg_endless'])
    world.kills = 149
    updateWeapons(world, FIXED_DT)
    expect(world.player.stormTimer).toBe(0)
    world.kills = 150
    updateWeapons(world, FIXED_DT)
    expect(world.player.stormTimer).toBeCloseTo(STORM_TIME)
    const ammo = world.player.ammo
    for (let i = 0; i < 60; i++) updateWeapons(world, FIXED_DT, false, true)
    expect(world.player.ammo).toBe(ammo)
    expect(needsReload(world)).toBe(false)
  })

  test('burning barrel: one line while held, new ones when sweeping, sets zombies on fire', () => {
    const world = lmgWorld(['lmg_barrel'])
    const live = () => world.trails.filter((t) => t.timer > 0).length
    hold(world, 2)
    expect(live()).toBe(1)
    const on = zombieAt(world, 0.2, 8)
    const off = zombieAt(world, 5, 8)
    world.tick = 0
    updateBurn(world, FIXED_DT)
    expect(on.burnTimer).toBeGreaterThan(0)
    expect(off.burnTimer).toBe(0)
    for (let i = 0; i < 60 * BARREL_FIRE_TIME; i++) {
      world.player.facingX = Math.sin(i / 20)
      world.player.facingZ = Math.cos(i / 20)
      world.player.ammo = world.weapon.magSize
      updateWeapons(world, FIXED_DT, false, true)
      updateBurn(world, FIXED_DT)
    }
    expect(live()).toBeGreaterThan(3)
    expect(live()).toBeLessThan(world.trails.length)
  })

  test('nothing leaks into the next run', () => {
    const world = lmgWorld(['lmg_spin', 'lmg_barrel', 'lmg_suppress'])
    hit(world, zombieAt(world, 0, 5))
    hold(world, 1)
    resetWorld(world, 2)
    expect(world.player.spin).toBe(0)
    expect(world.player.barrelTrail).toBe(-1)
    expect(world.enemies.every((e) => e.slowTimer === 0 && e.slowShare === 0)).toBe(true)
  })
})

test('M60 mods: a run with every effect replays to the same checksum', () => {
  const all = classMods.lmg?.map((m) => m.id) ?? []
  for (const mods of [all.slice(0, 5), all.slice(5)]) {
    const loadout = [m60, weaponById('pistol'), knife]
    const world = createWorld({ seed: 4, loadout, mods: { m60: mods } })
    const rec = createInputRecorder(4)
    rec.loadout = loadout.map((w) => w.id)
    rec.mods = world.weaponMods
    const input = createInputState()
    for (let t = 0; t < 60 * 40; t++) {
      input.switchWeapon = t === 1 ? SLOT_PRIMARY : -1
      input.moveX = t % 400 < 200 ? Math.sin(t / 50) : 0
      input.moveZ = t % 400 < 200 ? Math.cos(t / 70) : 0
      input.aimX = Math.cos(t / 30)
      input.aimZ = Math.sin(t / 30)
      input.fire = true
      input.reload = needsReload(world)
      quantizeInput(input)
      rec.record(world.tick, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.kills).toBeGreaterThan(0)
    const r = replayRun(rec.export(world.tick, worldChecksum(world), 't'), 60)
    expect(r.firstProblem).toBeNull()
    expect(r.matches).toBe(true)
  }
})
