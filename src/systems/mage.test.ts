import { describe, expect, test } from 'bun:test'
import { checkInvariants } from '../core/invariants'
import { FIXED_DT } from '../core/loop'
import { createWorld, type World } from '../core/world'
import { KIND_MAGE, mage as mageDef } from '../data/enemies'
import {
  BOSS_ATTACK_BEAM,
  BOSS_ATTACK_NONE,
  BOSS_ATTACK_ORB,
  PROJECTILE_ORB,
  updateBoss,
} from './boss'
import { applyDevCommands } from './dev'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { isRaining } from './weather'

function placeMage(world: World, x: number, z: number) {
  const e = world.enemies[0]
  if (!e) throw new Error('no enemy slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.kind = KIND_MAGE
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = 100
  e.attack = 0
  e.attackTimer = 0
  e.attackDone = false
  e.attackCooldown = 0
  e.rangedCooldown = 0
  e.aimX = e.aimZ = 0
  e.kbX = e.kbZ = 0
  world.activeEnemies = 1
  rebuildEnemyHash(world)
  return e
}

function freshWorld(): World {
  const world = createWorld()
  startRound(world, 10)
  world.player.shield = 0
  world.player.hp = 100
  world.player.x = world.player.prevX = 0
  world.player.z = world.player.prevZ = 0
  return world
}

function run(world: World, seconds: number) {
  const n = Math.ceil(seconds / FIXED_DT)
  for (let i = 0; i < n; i++) updateBoss(world, FIXED_DT)
}

describe('mage boss pick', () => {
  test('the mage comes exactly on rainy boss rounds (~20%)', () => {
    let mages = 0
    const runs = 1000
    for (let seed = 1; seed <= runs; seed++) {
      const w = createWorld({ seed })
      startRound(w, 10)
      const rain = isRaining(seed, 10, w.roundsDef.bossEvery)
      expect(w.round.bossKind === KIND_MAGE).toBe(rain)
      if (rain) mages++
    }
    expect(mages / runs).toBeGreaterThan(0.15)
    expect(mages / runs).toBeLessThan(0.25)
  })
})

describe('mage attacks', () => {
  test('lightning: within 6 m, one 10 HP bolt per second, 50 HP over 5 s, then the cooldown', () => {
    const world = freshWorld()
    const m = placeMage(world, 4, 0)
    updateBoss(world, FIXED_DT)
    expect(m.attack).toBe(BOSS_ATTACK_BEAM)
    run(world, 1.02)
    expect(world.player.hp).toBe(90)
    // Auto-aim: the player runs around (still within reach) and keeps getting hit.
    world.player.z = 2.5
    run(world, 4.3)
    expect(world.player.hp).toBe(50)
    expect(m.attack).toBe(BOSS_ATTACK_NONE)
    expect(m.attackCooldown).toBeGreaterThan(mageDef.beamCooldown - 0.4)
    run(world, m.attackCooldown - 0.1)
    expect(m.attack).toBe(BOSS_ATTACK_NONE)
    run(world, 0.2)
    expect(m.attack).toBe(BOSS_ATTACK_BEAM)
  })

  test('lightning breaks when the player leaves the 6 m range, and waits its cooldown', () => {
    const world = freshWorld()
    const m = placeMage(world, 4, 0)
    updateBoss(world, FIXED_DT)
    expect(m.attack).toBe(BOSS_ATTACK_BEAM)
    run(world, 0.6)
    expect(world.player.hp).toBe(90)
    world.player.x = -3 // 7 m away
    updateBoss(world, FIXED_DT)
    expect(m.attack).toBe(BOSS_ATTACK_NONE)
    expect(m.attackCooldown).toBeCloseTo(mageDef.beamCooldown, 1)
    // Coming back right away: no new channel until the cooldown ends.
    world.player.x = 0
    run(world, mageDef.beamCooldown - 0.2)
    expect(m.attack).toBe(BOSS_ATTACK_NONE)
    expect(world.player.hp).toBe(90)
  })

  test('orb: thrown when farther than 6 m, flies like the rock and hits for 60', () => {
    const world = freshWorld()
    const m = placeMage(world, 9, 0)
    updateBoss(world, FIXED_DT)
    expect(m.attack).toBe(BOSS_ATTACK_ORB)
    run(world, mageDef.orbRelease + 0.05)
    const orb = world.bossRocks.find((r) => r.active)
    expect(orb?.type).toBe(PROJECTILE_ORB)
    run(world, 1.5)
    expect(world.player.hp).toBe(40)
    expect(m.rangedCooldown).toBeGreaterThan(0)
  })

  test('dev boss:mage spawns a mage', () => {
    const world = createWorld()
    startRound(world, 1)
    applyDevCommands(world, 'boss:mage')
    expect(world.enemies.filter((e) => e.active && e.kind === KIND_MAGE).length).toBe(1)
    expect(checkInvariants(world)).toEqual([])
  })
})
