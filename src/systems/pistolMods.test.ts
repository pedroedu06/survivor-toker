import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, type World } from '../core/world'
import { KIND_BRUTE } from '../data/enemies'
import { AKIMBO_GAP, classMods, type ModId, moddedWeapon } from '../data/weaponMods'
import { knife, m1911, pistol, revolver, SLOT_SECONDARY, smg } from '../data/weapons'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { switchSlot, updateWeapons } from './weapons'

/** A world holding the pistol (secondary slot) with these mods, a round running. */
function pistolWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({ seed, loadout: [smg, pistol, knife], mods: { pistol: mods } })
  switchSlot(world, SLOT_SECONDARY)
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
  return world.projectiles.filter((p) => p.active && !before.has(p))
}

function shootInto(world: World, e: Enemy) {
  const shots = fire(world)
  for (const s of shots) {
    s.x = e.x
    s.z = e.z
  }
  updateCollision(world)
  return shots
}

describe('pistol mods: stats', () => {
  test('10 mods on levels 5..50', () => {
    expect(classMods.pistol?.map((m) => m.level)).toEqual([5, 10, 15, 20, 25, 30, 35, 40, 45, 50])
  })

  test('mag, red dot, loader, trigger, barrel; M1911 and revolver too', () => {
    const w = moddedWeapon(pistol, [
      'pistol_ext_mag',
      'pistol_red_dot',
      'pistol_speed_loader',
      'pistol_hair_trigger',
      'pistol_long_barrel',
    ])
    expect(w.magSize).toBe(18)
    expect(w.spreadDeg).toBeCloseTo(1.8)
    expect(w.reloadTime).toBeCloseTo(0.75)
    expect(w.fireRate).toBeCloseTo(5.2)
    expect(w.pierce).toBe(1)
    expect(moddedWeapon(revolver, ['pistol_ext_mag']).magSize).toBe(12)
    expect(moddedWeapon(m1911, ['pistol_magnum']).damage).toBeCloseTo(3)
  })

  test('max damage build: magnum x akimbo = x8.4 (1.2 -> ~10)', () => {
    expect(moddedWeapon(pistol, ['pistol_magnum', 'pistol_akimbo']).damage).toBeCloseTo(10.08)
  })
})

describe('pistol mods: akimbo', () => {
  test('two bullets side by side, same direction, double magazine', () => {
    const world = pistolWorld(['pistol_akimbo'])
    expect(world.weapon.magSize).toBe(24)
    const shots = fire(world)
    expect(shots).toHaveLength(2)
    const [a, b] = shots
    expect(Math.abs((a?.x ?? 0) - (b?.x ?? 0))).toBeCloseTo(AKIMBO_GAP)
  })
})

describe('pistol mods: execution', () => {
  test('a zombie left below 15% dies; a boss does not', () => {
    const world = pistolWorld(['pistol_execution'])
    const e = zombieAt(world, 0, 5, 100)
    e.hp = 15 // the 1.2 hit leaves it at 13.8 < 15
    shootInto(world, e)
    expect(e.active).toBe(false)
    const boss = zombieAt(world, 3, 5, 1000, KIND_BRUTE)
    boss.hp = 100
    shootInto(world, boss)
    expect(boss.active).toBe(true)
  })

  test('above the threshold it survives', () => {
    const world = pistolWorld(['pistol_execution'])
    const e = zombieAt(world, 0, 5, 100)
    shootInto(world, e)
    expect(e.active).toBe(true)
  })
})

describe('pistol mods: chain shot', () => {
  test('a critical hit jumps to 3 nearby zombies, a normal one does not', () => {
    const world = pistolWorld(['pistol_headhunter', 'pistol_chain_shot'])
    const target = zombieAt(world, 0, 5, 1e6)
    const near = [1, 2, -1, -2].map((dx) => zombieAt(world, dx, 5, 1e6))
    let chained = false
    for (let i = 0; i < 100 && !chained; i++) {
      const before = near.map((e) => e.hp)
      shootInto(world, target)
      const hit = near.filter((e, k) => e.hp < (before[k] ?? 0)).length
      if (hit > 0) {
        expect(hit).toBe(3)
        chained = true
      }
    }
    expect(chained).toBe(true)
  })
})

describe('pistol mods: replay', () => {
  test('a run with akimbo, execution and chain shot replays to the same checksum', () => {
    const mods = {
      pistol: [
        'pistol_akimbo',
        'pistol_execution',
        'pistol_chain_shot',
        'pistol_headhunter',
        'pistol_magnum',
      ] as ModId[],
    }
    const loadout = [smg, pistol, knife]
    const world = createWorld({ seed: 6, loadout, mods })
    const rec = createInputRecorder(6)
    rec.loadout = loadout.map((w) => w.id)
    rec.mods = world.weaponMods
    const input = createInputState()
    for (let t = 0; t < 60 * 40; t++) {
      input.switchWeapon = t === 1 ? SLOT_SECONDARY : -1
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
