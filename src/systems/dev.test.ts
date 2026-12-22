import { describe, expect, test } from 'bun:test'
import { createInputState } from '../core/input'
import { checkInvariants } from '../core/invariants'
import { createWorld, resetWorld } from '../core/world'
import { applyDevCommands } from './dev'
import { startRound, updateRounds } from './rounds'
import { updateWeapons } from './weapons'

function activeRound() {
  const world = createWorld()
  startRound(world, 1)
  return world
}

describe('applyDevCommands', () => {
  test('coins, god, heal, potions', () => {
    const world = activeRound()
    world.player.hp = 10
    world.player.shield = 0
    applyDevCommands(world, 'coins:500; god:1; heal; potions')
    expect(world.coins).toBe(500)
    expect(world.debugGod).toBe(true)
    expect(world.player.hp).toBe(100)
    expect(world.player.shield).toBe(100)
    expect(world.inventory.healthPotion).toBe(1)
    expect(world.inventory.damagePotion).toBe(1)
    applyDevCommands(world, 'god:0')
    expect(world.debugGod).toBe(false)
  })

  test('round:N jumps and clears zombies', () => {
    const world = activeRound()
    applyDevCommands(world, 'spawn:5')
    applyDevCommands(world, 'round:15')
    expect(world.round.number).toBe(15)
    expect(world.activeEnemies).toBe(0)
    expect(checkInvariants(world)).toEqual([])
  })

  test('spawn:N adds zombies to the round; killAll counts them as kills', () => {
    const world = activeRound()
    const total = world.round.total
    applyDevCommands(world, 'spawn:10')
    expect(world.activeEnemies).toBe(10)
    expect(world.round.total).toBe(total + 10)
    applyDevCommands(world, 'killAll')
    expect(world.activeEnemies).toBe(0)
    expect(world.kills).toBe(10)
    expect(checkInvariants(world)).toEqual([])
  })

  test('unknown or broken commands are ignored', () => {
    const world = activeRound()
    applyDevCommands(world, 'nope; coins:abc; round:-3;')
    expect(world.coins).toBe(0)
    expect(world.round.number).toBe(1)
  })
})

describe('freeze (infinite time)', () => {
  test('stops the round and intermission clocks until freeze:0', () => {
    const world = activeRound()
    const input = createInputState()
    applyDevCommands(world, 'freeze:1')
    const t = world.round.timer
    for (let i = 0; i < 120; i++) updateRounds(world, input, 1 / 60)
    expect(world.round.timer).toBe(t)
    world.round.phase = 'intermission'
    world.round.timer = 5
    for (let i = 0; i < 600; i++) updateRounds(world, input, 1 / 60)
    expect(world.round.phase).toBe('intermission')
    expect(world.round.timer).toBe(5)
    applyDevCommands(world, 'freeze:0')
    updateRounds(world, input, 1)
    expect(world.round.timer).toBe(4)
  })
})

describe('infinite ammo', () => {
  const shoot = (world: ReturnType<typeof activeRound>, seconds: number) => {
    let reloaded = false
    for (let i = 0; i < seconds * 60; i++) {
      updateWeapons(world, 1 / 60, true, true) // reload and fire held
      if (world.player.reloadTimer > 0) reloaded = true
    }
    return reloaded
  }

  test('never spends ammo nor reloads, on any gun, until ammo:0', () => {
    for (const id of ['pistol', 'assault_rifle', 'shotgun', 'sniper']) {
      const world = activeRound()
      applyDevCommands(world, `weapon:${id};ammo:1`)
      const mag = world.weapon.magSize
      expect(shoot(world, 40)).toBe(false)
      expect(world.player.shots).toBeGreaterThan(mag)
      expect(world.player.ammo).toBe(mag)
      expect(checkInvariants(world)).toEqual([])
      applyDevCommands(world, 'ammo:0')
      expect(shoot(world, 40)).toBe(true)
    }
  })

  test('cuts a reload in progress and does not leak into the next run', () => {
    const world = activeRound()
    world.player.ammo = 0
    world.player.reloadTimer = 1
    applyDevCommands(world, 'ammo:1')
    shoot(world, 0.1)
    expect(world.player.reloadTimer).toBe(0)
    expect(world.player.ammo).toBe(world.weapon.magSize)
    resetWorld(world)
    expect(world.debugAmmo).toBe(false)
  })
})
