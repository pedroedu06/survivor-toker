import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { FIXED_DT } from '../core/loop'
import { createWorld } from '../core/world'
import { ICE_SPEED, onIce, snowBase, startBase } from '../data/maps'
import { updateEnemies } from './enemies'
import { updateMovement } from './movement'

const input = (moveX: number, moveZ: number) => ({ ...createInputState(), moveX, moveZ })

describe('updateMovement', () => {
  test('moves speed * dt per step', () => {
    const world = createWorld()
    updateMovement(world, input(1, 0), FIXED_DT)
    expect(world.player.x).toBeCloseTo(world.playerDef.speed * FIXED_DT)
    expect(world.player.z).toBe(0)
  })

  test('keyboard diagonal is not faster than a straight line', () => {
    const world = createWorld()
    updateMovement(world, input(1, 1), 1)
    const dist = Math.hypot(world.player.x, world.player.z)
    expect(dist).toBeCloseTo(world.playerDef.speed)
  })

  test('analog input below 1 moves slower', () => {
    const world = createWorld()
    updateMovement(world, input(0.5, 0), 1)
    expect(world.player.x).toBeCloseTo(world.playerDef.speed * 0.5)
  })

  test('stops at the arena edge', () => {
    const world = createWorld()
    for (let i = 0; i < 60 * 30; i++) updateMovement(world, input(1, -1), FIXED_DT)
    const limit = world.arena.halfSize - world.playerDef.radius
    expect(world.player.x).toBe(limit)
    expect(world.player.z).toBe(-limit)
  })

  test('aim is independent from movement', () => {
    const world = createWorld()
    expect([world.player.facingX, world.player.facingZ]).toEqual([0, -1])
    updateMovement(world, input(-1, 0), FIXED_DT)
    expect(world.player.facingX).toBe(0)
    expect(world.player.facingZ).toBe(-1)
  })

  test('aim input sets a normalized facing; no aim keeps the last one', () => {
    const world = createWorld()
    updateMovement(world, { ...input(-1, 0), aimX: 3, aimZ: 4 }, FIXED_DT)
    expect(world.player.facingX).toBeCloseTo(0.6)
    expect(world.player.facingZ).toBeCloseTo(0.8)
    updateMovement(world, input(0, 0), FIXED_DT)
    expect(world.player.facingX).toBeCloseTo(0.6)
    expect(world.player.facingZ).toBeCloseTo(0.8)
  })
})

describe('frozen lake (snow map)', () => {
  const lake = snowBase.ice?.[0]
  if (!lake) throw new Error('snow map has no lake')
  /** Player on the west shore, walking east onto the ice. */
  const entering = () => {
    const world = createWorld({ map: snowBase })
    world.player.x = lake.x - lake.rx - 0.3
    world.player.z = lake.z
    for (let i = 0; i < 30 && !world.player.sliding; i++)
      updateMovement(world, input(1, 0), FIXED_DT)
    expect(world.player.sliding).toBe(true)
    return world
  }

  test('letting go of the stick keeps sliding to the other side, then stops on the snow', () => {
    const world = entering()
    for (let i = 0; i < 200; i++) updateMovement(world, input(0, 0), FIXED_DT)
    const p = world.player
    expect(onIce(snowBase, p.x, p.z)).toBe(false)
    expect(p.x).toBeGreaterThan(lake.x + lake.rx)
    expect(p.x).toBeLessThan(lake.x + lake.rx + 0.3)
    expect([p.sliding, p.slideX, p.slideZ]).toEqual([false, 0, 0])
  })

  test('the stick only bends the slide: pulling back does not stop it at once', () => {
    const world = entering()
    const x = world.player.x
    for (let i = 0; i < 20; i++) updateMovement(world, input(-1, 0), FIXED_DT)
    expect(world.player.x).toBeGreaterThan(x + 0.5)
    expect(world.player.slideX).toBeLessThan(world.playerDef.speed)
  })

  test('a player standing still on the ice can always leave', () => {
    const world = createWorld({ map: snowBase })
    world.player.x = lake.x
    world.player.z = lake.z
    updateMovement(world, input(0, 0), FIXED_DT)
    expect(world.player.x).toBe(lake.x)
    for (let i = 0; i < 240; i++) updateMovement(world, input(0, 1), FIXED_DT)
    expect(onIce(snowBase, world.player.x, world.player.z)).toBe(false)
  })

  test('glides at 2.4 m/s alone and goes up to 4 m/s when walking along', () => {
    const world = entering()
    const p = world.player
    for (let i = 0; i < 40; i++) updateMovement(world, input(0, 0), FIXED_DT)
    expect(p.slideX).toBeCloseTo(2.4)
    for (let i = 0; i < 45; i++) updateMovement(world, input(1, 0), FIXED_DT)
    expect(p.sliding).toBe(true)
    expect(p.slideX).toBeGreaterThan(3.9)
    expect(p.slideX).toBeLessThanOrEqual(4.001)
    for (let i = 0; i < 20; i++) updateMovement(world, input(0, 0), FIXED_DT)
    expect(p.sliding).toBe(true)
    expect(p.slideX).toBeCloseTo(2.4)
  })

  test('zombies slide too: slower than walking, past the player, and walk again on the snow', () => {
    const world = createWorld({ map: snowBase })
    const e = world.enemies[0]
    if (!e) throw new Error('no slot')
    e.active = true
    world.activeEnemies = 1
    e.x = e.prevX = lake.x - lake.rx - 0.1
    e.z = e.prevZ = lake.z
    world.player.x = lake.x + 6
    world.player.z = lake.z
    for (let i = 0; i < 60; i++) updateEnemies(world, FIXED_DT)
    expect(e.sliding).toBe(true)
    const v = Math.hypot(e.x - e.prevX, e.z - e.prevZ) / FIXED_DT
    expect(v).toBeCloseTo(world.enemyDef.speed * ICE_SPEED, 1)
    // The player is suddenly behind it: the zombie keeps sliding away for a moment.
    world.player.x = lake.x - 6
    const x = e.x
    for (let i = 0; i < 15; i++) updateEnemies(world, FIXED_DT)
    expect(e.x).toBeGreaterThan(x)
    for (let i = 0; i < 60 * 8; i++) updateEnemies(world, FIXED_DT)
    expect([e.sliding, e.slideX, e.slideZ]).toEqual([false, 0, 0])
  })

  test('the slide is part of the checksum; the Forest has no ice', () => {
    const world = entering()
    const before = worldChecksum(world)
    world.player.slideX -= 1
    expect(worldChecksum(world)).not.toBe(before)
    expect(startBase.ice).toBeUndefined()
  })
})
