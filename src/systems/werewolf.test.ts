import { describe, expect, test } from 'bun:test'
import { checkInvariants } from '../core/invariants'
import { FIXED_DT } from '../core/loop'
import { createWorld, type World } from '../core/world'
import { enemyKinds, KIND_BRUTE, KIND_WEREWOLF, werewolf as wolfDef } from '../data/enemies'
import {
  BOSS_ATTACK_BLOW,
  BOSS_ATTACK_CLAW,
  BOSS_ATTACK_HOWL,
  BOSS_ATTACK_NONE,
  updateBoss,
} from './boss'
import { applyDevCommands } from './dev'
import { rebuildEnemyHash, updateEnemies } from './enemies'
import { startRound } from './rounds'
import { updateSpawn } from './spawn'
import { isRaining } from './weather'

function placeWolf(world: World, x: number, z: number) {
  const e = world.enemies[0]
  if (!e) throw new Error('no enemy slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.kind = KIND_WEREWOLF
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = 100
  e.attack = 0
  e.attackTimer = 0
  e.attackDone = false
  e.attackCooldown = 0
  e.aimX = e.aimZ = 0
  e.kbX = e.kbZ = 0
  e.rangedCooldown = 0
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

function steps(seconds: number): number {
  return Math.ceil(seconds / FIXED_DT) + 1
}

describe('werewolf boss pick', () => {
  test('without rain (no mage): ~10% of day and over 50% of night boss rounds bring the werewolf', () => {
    let day = 0
    let dayRounds = 0
    let night = 0
    let nightRounds = 0
    for (let seed = 1; seed <= 2500; seed++) {
      if (!isRaining(seed, 10, 10)) {
        const w10 = createWorld({ seed })
        startRound(w10, 10) // rounds 1-10: day
        dayRounds++
        if (w10.round.bossKind === KIND_WEREWOLF) day++
      }
      if (!isRaining(seed, 20, 10)) {
        const w20 = createWorld({ seed })
        startRound(w20, 20) // rounds 11-20: night
        nightRounds++
        if (w20.round.bossKind === KIND_WEREWOLF) night++
      }
    }
    expect(day / dayRounds).toBeGreaterThan(0.06)
    expect(day / dayRounds).toBeLessThan(0.14)
    expect(night / nightRounds).toBeGreaterThan(0.5)
    expect(night / nightRounds).toBeLessThan(0.7)
  })

  test('the drawn boss is the one that spawns first, entering with the howl', () => {
    const world = createWorld()
    startRound(world, 20)
    world.round.bossKind = KIND_WEREWOLF
    updateSpawn(world, FIXED_DT)
    const wolf = world.enemies.find((e) => e.active)
    expect(wolf?.kind).toBe(KIND_WEREWOLF)
    expect(wolf?.attack).toBe(BOSS_ATTACK_HOWL)
    expect(wolf?.hp).toBe(150)
    expect(world.round.bossSpawned).toBe(1)
    expect(checkInvariants(world)).toEqual([])
  })

  test('is the fastest enemy kind', () => {
    const wolf = enemyKinds[KIND_WEREWOLF]
    for (const k of enemyKinds) {
      if (k !== wolf) expect(wolf?.speedMul ?? 0).toBeGreaterThan(k.speedMul)
    }
  })
})

describe('werewolf attacks', () => {
  test('howl: stands still and does not attack until the howl ends', () => {
    const world = freshWorld()
    const w = placeWolf(world, 1.5, 0)
    w.attack = BOSS_ATTACK_HOWL
    for (let i = 0; i < steps(wolfDef.howlDuration) - 3; i++) {
      updateEnemies(world, FIXED_DT)
      updateBoss(world, FIXED_DT)
    }
    expect(w.attack).toBe(BOSS_ATTACK_HOWL)
    expect(w.x).toBeCloseTo(1.5)
    expect(world.player.hp).toBe(100)
    for (let i = 0; i < 6; i++) updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_CLAW)
  })

  test('claw combo: two hits of 25 take 50 HP when the player stays close', () => {
    const world = freshWorld()
    const w = placeWolf(world, 1.5, 0)
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_CLAW)
    for (let i = 0; i < steps(wolfDef.clawHit1); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(75)
    for (let i = 0; i < steps(wolfDef.clawHit2 - wolfDef.clawHit1); i++) {
      updateBoss(world, FIXED_DT)
    }
    expect(world.player.hp).toBe(50)
    let guard = steps(wolfDef.clawDuration)
    while (w.attack !== BOSS_ATTACK_NONE && guard-- > 0) updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_NONE)
    expect(w.attackCooldown).toBeCloseTo(wolfDef.clawCooldown)
    expect(world.player.hp).toBe(50)
  })

  test('claw combo: glued to the player it chains combos with almost no pause', () => {
    const world = freshWorld()
    const w = placeWolf(world, 1.4, 0)
    updateBoss(world, FIXED_DT)
    let guard = steps(wolfDef.clawDuration)
    while (w.attack !== BOSS_ATTACK_NONE && guard-- > 0) updateBoss(world, FIXED_DT)
    const comboSeconds = wolfDef.clawDuration / wolfDef.clawSpeed
    expect(comboSeconds).toBeLessThan(0.9)
    for (let i = 0; i < steps(wolfDef.clawCooldown) + 1; i++) updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_CLAW)
  })

  test('after a breath the claws are ready at once (only the breath waits its cooldown)', () => {
    const world = freshWorld()
    const w = placeWolf(world, 8, 0)
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_BLOW)
    let guard = steps(wolfDef.blowDuration)
    while (w.attack !== BOSS_ATTACK_NONE && guard-- > 0) updateBoss(world, FIXED_DT)
    expect(w.rangedCooldown).toBeGreaterThan(0)
    // The player runs into it: the combo starts on the next step, no breath for a while.
    w.x = w.prevX = 1.5
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_CLAW)
  })

  test('claw combo: stepping away after hit 1 dodges hit 2', () => {
    const world = freshWorld()
    placeWolf(world, 1.5, 0)
    updateBoss(world, FIXED_DT)
    for (let i = 0; i < steps(wolfDef.clawHit1); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(75)
    world.player.x = -3
    for (let i = 0; i < steps(wolfDef.clawDuration); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(75)
  })

  test('breath: 30 HP once, up to 10 m in front', () => {
    const world = freshWorld()
    const w = placeWolf(world, 9, 0)
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_BLOW)
    for (let i = 0; i < steps(wolfDef.blowDuration); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(70)
  })

  test('breath: the aim locks before the gale, so side-stepping dodges it', () => {
    const world = freshWorld()
    const w = placeWolf(world, 8, 0)
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_BLOW)
    // Inhale tracks the player; the aim locks at blowAimLock, before the gale.
    for (let i = 0; i < steps(wolfDef.blowAimLock); i++) updateBoss(world, FIXED_DT)
    // Run sideways after the lock, before the gale: out of the cone, no damage.
    world.player.z = 6
    for (let i = 0; i < steps(wolfDef.blowDuration); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(100)
  })

  test('breath: does not reach past 10 m and is not started from too far', () => {
    const world = freshWorld()
    const w = placeWolf(world, 12, 0)
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_NONE)

    w.x = w.prevX = 9
    updateBoss(world, FIXED_DT)
    expect(w.attack).toBe(BOSS_ATTACK_BLOW)
    world.player.x = -2 // 11 m away along the aim
    for (let i = 0; i < steps(wolfDef.blowDuration); i++) updateBoss(world, FIXED_DT)
    expect(world.player.hp).toBe(100)
  })

  test('dev boss:werewolf spawns a howling werewolf; plain boss stays the brute', () => {
    const world = createWorld()
    startRound(world, 1)
    const totalBefore = world.round.total
    applyDevCommands(world, 'boss:werewolf;boss')
    expect(world.enemies.filter((e) => e.active && e.kind === KIND_WEREWOLF).length).toBe(1)
    expect(world.enemies.filter((e) => e.active && e.kind === KIND_BRUTE).length).toBe(1)
    expect(world.round.total).toBe(totalBefore + 2)
    expect(checkInvariants(world)).toEqual([])
  })
})
