import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, type World } from '../core/world'
import { KIND_BRUTE } from '../data/enemies'
import { classMods, FRENZY_TIME, type ModId, moddedWeapon, SHOCK_STUN } from '../data/weaponMods'
import { knife, SLOT_PRIMARY, smg, uzi, weaponById } from '../data/weapons'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { switchSlot, updateWeapons } from './weapons'

/** A world holding the SMG (primary slot) with these mods, a round running. */
function smgWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({
    seed,
    loadout: [smg, weaponById('pistol'), knife],
    mods: { smg: mods },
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
  e.stunTimer = 0
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

/** Fires one bullet, puts it on `e` and resolves the hit; returns the bullet. */
function shootInto(world: World, e: Enemy) {
  world.player.fireCooldown = 0
  const before = new Set(world.projectiles.filter((p) => p.active))
  updateWeapons(world, FIXED_DT, false, true)
  const shot = world.projectiles.find((p) => p.active && !before.has(p))
  if (!shot) throw new Error('no shot')
  shot.x = e.x
  shot.z = e.z
  updateCollision(world)
  return shot
}

describe('smg mods: stats', () => {
  test('10 mods on levels 5..50', () => {
    expect(classMods.smg?.map((m) => m.level)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
  })

  test('magazines: +10, drum 60, storm 80; the Uzi too', () => {
    expect(moddedWeapon(smg, ['smg_ext_mag']).magSize).toBe(45)
    expect(moddedWeapon(uzi, ['smg_ext_mag']).magSize).toBe(35)
    expect(moddedWeapon(uzi, ['smg_drum']).magSize).toBe(60)
    expect(moddedWeapon(uzi, ['smg_drum', 'smg_storm']).magSize).toBe(80)
  })

  test('max damage build: hollow points x storm = x14 (0.7 -> 9.8)', () => {
    expect(moddedWeapon(smg, ['smg_hollow_points', 'smg_storm']).damage).toBeCloseTo(9.8)
  })
})

describe('smg mods: ricochet', () => {
  test('a bullet jumps to the nearest other zombie', () => {
    const world = smgWorld(['smg_ricochet'])
    const a = zombieAt(world, 0, 20, 1e6)
    const b = zombieAt(world, 3, 20, 1e6)
    const shot = shootInto(world, a)
    expect(shot.active).toBe(true)
    expect(shot.vx).toBeGreaterThan(0)
    expect(Math.abs(shot.vz)).toBeLessThan(1e-6)
    shot.x = b.x
    shot.z = b.z
    const hp = b.hp
    updateCollision(world)
    expect(b.hp).toBeLessThan(hp)
    expect(shot.active).toBe(false) // only 1 jump
  })

  test('without the mod the bullet stops', () => {
    const world = smgWorld([])
    const a = zombieAt(world, 0, 20, 1e6)
    zombieAt(world, 3, 20, 1e6)
    expect(shootInto(world, a).active).toBe(false)
  })
})

describe('smg mods: frenzy', () => {
  test('kills add fire rate up to +50%, lost after 2 s without one', () => {
    const world = smgWorld(['smg_frenzy'])
    const p = world.player
    world.kills += 3
    updateWeapons(world, FIXED_DT)
    expect(p.frenzy).toBeCloseTo(0.15)
    world.kills += 50
    updateWeapons(world, FIXED_DT)
    expect(p.frenzy).toBeCloseTo(0.5)
    for (let t = 0; t < (FRENZY_TIME + 0.1) * 60; t++) updateWeapons(world, FIXED_DT)
    expect(p.frenzy).toBe(0)
  })
})

describe('smg mods: shock', () => {
  test('a shock bullet stuns the target and arcs to 3 neighbours', () => {
    const world = smgWorld(['smg_shock'])
    const a = zombieAt(world, 0, 20, 1e6)
    const near = [1, 2, 3, -1].map((dx) => zombieAt(world, dx, 20, 1e6))
    // Force the 10% roll: look for a seed step that shocks.
    let shot = shootInto(world, a)
    for (let i = 0; i < 200 && a.stunTimer <= 0; i++) {
      world.player.ammo = world.weapon.magSize
      shot = shootInto(world, a)
    }
    expect(shot).toBeDefined()
    expect(a.stunTimer).toBeCloseTo(SHOCK_STUN)
    expect(near.filter((e) => e.stunTimer > 0)).toHaveLength(3)
  })

  test('bosses are hurt by the arc but never stunned', () => {
    const world = smgWorld(['smg_shock'])
    const boss = zombieAt(world, 0, 20, 1e6, KIND_BRUTE)
    for (let i = 0; i < 200; i++) {
      world.player.ammo = world.weapon.magSize
      shootInto(world, boss)
    }
    expect(boss.stunTimer).toBe(0)
  })
})

describe('smg mods: bullet storm', () => {
  test('every 100 kills, 5 s of shots that cost no ammo', () => {
    const world = smgWorld(['smg_storm'])
    const p = world.player
    world.kills += 100
    updateWeapons(world, FIXED_DT)
    expect(p.stormTimer).toBeGreaterThan(4.9)
    const ammo = p.ammo
    zombieAt(world, 0, 30, 1e6)
    for (let i = 0; i < 10; i++) {
      p.fireCooldown = 0
      updateWeapons(world, FIXED_DT, false, true)
    }
    expect(p.ammo).toBe(ammo)
  })
})

describe('smg mods: replay', () => {
  test('a run with ricochet, frenzy, shock and storm replays to the same checksum', () => {
    const mods = { smg: ['smg_ricochet', 'smg_frenzy', 'smg_shock', 'smg_storm'] as ModId[] }
    const loadout = [smg, weaponById('pistol'), knife]
    const world = createWorld({ seed: 5, loadout, mods })
    const rec = createInputRecorder(5)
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
