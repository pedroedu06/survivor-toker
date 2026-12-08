import { describe, expect, test } from 'bun:test'
import { createInputState } from '../core/input'
import { checkInvariants } from '../core/invariants'
import { FIXED_DT } from '../core/loop'
import { stepWorld } from '../core/step'
import { createWorld, resetWorld, type World } from '../core/world'
import { cardById } from '../data/cards'
import {
  BOSS_KNOCKBACK_MUL,
  bossHpForRound,
  brute as bruteDef,
  enemyKinds,
  KIND_BRUTE,
} from '../data/enemies'
import { isBossRound, rounds } from '../data/rounds'
import { axe } from '../data/weapons'
import { BOSS_ATTACK_SLAM, BOSS_ATTACK_THROW, updateBoss } from './boss'
import { updateCollision } from './collision'
import { updatePlayerDamage } from './damage'
import { applyDevCommands } from './dev'
import { rebuildEnemyHash, updateEnemies } from './enemies'
import { updateMelee } from './melee'
import { startRound } from './rounds'
import { updateSpawn } from './spawn'

function placeBrute(world: World, x: number, z: number) {
  const e = world.enemies[0]
  if (!e) throw new Error('no enemy slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.kind = KIND_BRUTE
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = 100
  e.attack = 0
  e.attackTimer = 0
  e.attackDone = false
  e.attackCooldown = 0
  e.aimX = e.aimZ = 0
  world.activeEnemies = 1
  rebuildEnemyHash(world)
  return e
}

describe('isBossRound', () => {
  test('every 10 rounds: 10 and 20 yes, 0, 9 and 11 no', () => {
    expect(isBossRound(rounds, 0)).toBe(false)
    expect(isBossRound(rounds, 9)).toBe(false)
    expect(isBossRound(rounds, 10)).toBe(true)
    expect(isBossRound(rounds, 11)).toBe(false)
    expect(isBossRound(rounds, 20)).toBe(true)
  })
})

describe('boss round spawning', () => {
  test('round 10 spawns a brute first with 100 HP (ignores armor card); round 9 has no brute', () => {
    const w10 = createWorld({ deck: [cardById('ignore_armor_mythic')] })
    startRound(w10, 10)
    expect(w10.round.bossTotal).toBe(1)
    updateSpawn(w10, FIXED_DT)
    const first = w10.enemies.find((e) => e.active)
    expect(first?.kind).toBe(KIND_BRUTE)
    expect(first?.hp).toBe(100)
    expect(w10.round.bossSpawned).toBe(1)

    const w9 = createWorld()
    startRound(w9, 9)
    expect(w9.round.bossTotal).toBe(0)
    for (let i = 0; i < 60 * 30; i++) updateSpawn(w9, FIXED_DT)
    expect(w9.enemies.some((e) => e.active && e.kind === KIND_BRUTE)).toBe(false)
  })

  test('boss HP starts at 100 on round 10 and increases by +50 every 10 rounds', () => {
    const bruteKind = enemyKinds[KIND_BRUTE]
    if (!bruteKind) throw new Error('missing brute kind')
    expect(bossHpForRound(bruteKind, 1, rounds.bossEvery)).toBe(100)
    expect(bossHpForRound(bruteKind, 10, rounds.bossEvery)).toBe(100)
    expect(bossHpForRound(bruteKind, 20, rounds.bossEvery)).toBe(150)
    expect(bossHpForRound(bruteKind, 30, rounds.bossEvery)).toBe(200)
    expect(bossHpForRound(bruteKind, 40, rounds.bossEvery)).toBe(250)

    for (const [round, expectedHp] of [
      [10, 100],
      [20, 150],
      [30, 200],
      [40, 250],
    ] as const) {
      const w = createWorld()
      startRound(w, round)
      updateSpawn(w, FIXED_DT)
      const boss = w.enemies.find((e) => e.active && e.kind === KIND_BRUTE)
      expect(boss?.hp).toBe(expectedHp)
    }
  })
})

describe('Zombie Brute attacks', () => {
  test('slam deals 60 HP at slamWindup when player stays in range', () => {
    const world = createWorld()
    startRound(world, 10)
    world.player.shield = 0
    world.player.hp = 100
    const b = placeBrute(world, 1.5, 0)

    // First step starts the slam.
    updateBoss(world, FIXED_DT)
    expect(b.attack).toBe(BOSS_ATTACK_SLAM)
    expect(world.player.hp).toBe(100)

    const windupSteps = Math.ceil(bruteDef.slamWindup / FIXED_DT) + 1
    for (let i = 0; i < windupSteps; i++) {
      updateEnemies(world, FIXED_DT)
      updateBoss(world, FIXED_DT)
    }
    expect(world.player.hp).toBe(100 - bruteDef.slamDamage)
    expect(world.player.hp).toBe(40)
  })

  test('slam misses when player walks out of slamHitRange before impact', () => {
    const world = createWorld()
    startRound(world, 10)
    world.player.shield = 0
    world.player.hp = 100
    const b = placeBrute(world, 1.5, 0)

    updateBoss(world, FIXED_DT)
    expect(b.attack).toBe(BOSS_ATTACK_SLAM)

    // Player walks away well beyond slamHitRange before impact.
    world.player.x = -5
    const totalSteps = Math.ceil(bruteDef.slamDuration / FIXED_DT) + 2
    for (let i = 0; i < totalSteps; i++) {
      updateEnemies(world, FIXED_DT)
      updateBoss(world, FIXED_DT)
    }
    expect(world.player.hp).toBe(100)
    expect(b.attack).toBe(0)
  })

  test('throw spawns a rock at throwRelease that deals 50 HP on hit', () => {
    const world = createWorld()
    startRound(world, 10)
    world.player.shield = 0
    world.player.hp = 100
    const b = placeBrute(world, 8, 0)

    updateBoss(world, FIXED_DT)
    expect(b.attack).toBe(BOSS_ATTACK_THROW)
    expect(world.bossRocks.some((r) => r.active)).toBe(false)

    // Step until rock release.
    const releaseSteps = Math.ceil(bruteDef.throwRelease / FIXED_DT) + 1
    for (let i = 0; i < releaseSteps; i++) {
      updateEnemies(world, FIXED_DT)
      updateBoss(world, FIXED_DT)
    }
    expect(world.bossRocks.some((r) => r.active)).toBe(true)

    // Step until the rock reaches the player (~7.3 m at 11 m/s < 1 s).
    for (let i = 0; i < 60 * 2; i++) {
      updateBoss(world, FIXED_DT)
      if (world.player.hp < 100) break
    }
    expect(world.player.hp).toBe(100 - bruteDef.rockDamage)
    expect(world.player.hp).toBe(50)
    expect(world.bossRocks.some((r) => r.active)).toBe(false)
  })

  test('brute deals no contact damage on touch', () => {
    const world = createWorld()
    startRound(world, 10)
    world.player.shield = 0
    world.player.hp = 100
    placeBrute(world, 1.3, 0) // touching: 0.85 + 0.45 = 1.30
    updatePlayerDamage(world, FIXED_DT)
    expect(world.player.hp).toBe(100)
  })
})

describe('Zombie Brute collision, knockback, dev command and reset', () => {
  test('brute collision radius 0.85 is used for projectile hits (shot 0.7 m off center hits)', () => {
    const world = createWorld()
    startRound(world, 10)
    const b = placeBrute(world, 5, 0)

    const pr = world.projectiles[0]
    if (!pr) throw new Error('no projectile slot')
    pr.active = true
    pr.x = pr.prevX = 5
    pr.z = pr.prevZ = 0.7 // 0.7 m from center: misses walker (0.42 + 0.1 = 0.52), hits brute (0.85 + 0.1 = 0.95)
    pr.radius = 0.1
    pr.damage = 10
    pr.life = 1
    world.activeProjectiles = 1

    updateCollision(world)
    expect(b.hp).toBe(90)
    expect(pr.active).toBe(false)
  })

  test('melee knockback is scaled down by BOSS_KNOCKBACK_MUL on brutes', () => {
    const world = createWorld({ weapon: axe })
    startRound(world, 10)
    const b = placeBrute(world, 0, -1.5)
    world.player.swingTimer = FIXED_DT
    world.player.swingX = 0
    world.player.swingZ = -1
    updateMelee(world, FIXED_DT)
    expect(Math.hypot(b.kbX, b.kbZ)).toBeCloseTo(axe.knockback * BOSS_KNOCKBACK_MUL)
  })

  test('dev boss command spawns a brute and resetWorld clears rocks and attack state', () => {
    const world = createWorld()
    startRound(world, 1)
    const totalBefore = world.round.total
    applyDevCommands(world, 'boss')
    expect(world.round.total).toBe(totalBefore + 1)
    expect(world.round.spawned).toBe(1)
    const b = world.enemies.find((e) => e.active && e.kind === KIND_BRUTE)
    expect(b?.hp).toBe(100)
    expect(checkInvariants(world)).toEqual([])

    // Trigger a throw and verify resetWorld clears active rocks and enemy attack fields.
    if (b) {
      b.x = b.prevX = 8
      b.z = b.prevZ = 0
    }
    const input = createInputState()
    for (let i = 0; i < Math.ceil(bruteDef.throwRelease / FIXED_DT) + 5; i++) {
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.bossRocks.some((r) => r.active)).toBe(true)
    resetWorld(world)
    expect(world.bossRocks.some((r) => r.active)).toBe(false)
    expect(world.enemies.every((e) => e.attack === 0 && e.attackTimer === 0)).toBe(true)
  })
})
