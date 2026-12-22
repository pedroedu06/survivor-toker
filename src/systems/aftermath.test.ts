import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, resetWorld, type World } from '../core/world'
import { leaveRun, updateAftermath } from './aftermath'
import { applyDamage } from './damage'

/** A run in full horde, a few seconds in, and the player just killed. */
function deadWorld(seed = 5, dev = 'spawn:30'): World {
  const world = createWorld({ seed })
  const input = createInputState()
  input.dev = `god:1;round:12;${dev}`
  for (let t = 0; t < 60 * 6; t++) {
    stepWorld(world, input, FIXED_DT)
    input.dev = ''
  }
  world.debugGod = false
  world.player.ultActive = false
  applyDamage(world, 1e6)
  expect(world.round.failReason).toBe('died')
  return world
}

const after = (world: World, seconds: number) => {
  for (let i = 0; i < seconds * 60; i++) updateAftermath(world, FIXED_DT)
}

describe('after the run ends', () => {
  test('zombies wander off; nothing that counts changes', () => {
    const world = deadWorld()
    const p = world.player
    const alive = world.enemies.filter((e) => e.active)
    expect(alive.length).toBeGreaterThan(10)
    const from = alive.map((e) => [e.x, e.z] as const)
    const near = () => alive.reduce((s, e) => s + Math.hypot(e.x - p.x, e.z - p.z), 0)
    const crowd = near()
    const before = [world.kills, world.round.number, world.round.timer, world.activeEnemies, p.x]
    after(world, 20)
    const moved = alive.filter((e, i) => {
      const [x, z] = from[i] ?? [0, 0]
      return Math.hypot(e.x - x, e.z - z) > 0.5
    })
    expect(moved.length).toBeGreaterThan(alive.length / 2)
    expect(near()).toBeGreaterThan(crowd) // they leave the body instead of piling up on it
    expect(alive.some((e) => e.attacking)).toBe(false)
    expect([world.kills, world.round.number, world.round.timer, world.activeEnemies, p.x]).toEqual(
      before,
    )
    expect(p.hp).toBe(0)
  })

  test('bosses stop attacking and nothing in the air hurts', () => {
    for (const boss of ['boss:brute', 'boss:werewolf', 'boss:mage']) {
      const world = deadWorld(5, boss)
      after(world, 6) // the attack going on ends
      for (let i = 0; i < 60 * 10; i++) {
        updateAftermath(world, FIXED_DT)
        expect(world.enemies.some((e) => e.active && e.attack !== 0)).toBe(false)
      }
      expect(world.bossRocks.some((r) => r.active)).toBe(false)
      expect(world.projectiles.some((s) => s.active)).toBe(false)
    }
  })

  test('leaving ends the run without hurting the player', () => {
    const world = createWorld({ seed: 3 })
    const input = { ...createInputState(), dev: 'round:5;spawn:20' }
    stepWorld(world, input, FIXED_DT)
    const { hp } = world.player
    leaveRun(world)
    after(world, 10)
    expect(world.round.failReason).toBe('left')
    expect(world.player.hp).toBe(hp)
  })

  test('the next run starts clean', () => {
    const used = deadWorld()
    after(used, 5)
    resetWorld(used, 77)
    expect(used.player.hidden).toBe(false)
    const fresh = createWorld({ seed: 77 })
    const input = { ...createInputState(), moveX: 1 }
    for (let i = 0; i < 60 * 20; i++) {
      stepWorld(used, input, FIXED_DT)
      stepWorld(fresh, input, FIXED_DT)
    }
    expect(worldChecksum(used)).toBe(worldChecksum(fresh))
  })

  test('a run logged when it ended still replays', () => {
    const world = createWorld({ seed: 11 })
    const rec = createInputRecorder(11)
    const input = { ...createInputState(), aimX: 1 }
    let t = 0
    for (; t < 60 * 300 && world.round.phase !== 'failed'; t++) {
      quantizeInput(input)
      rec.record(t, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.round.phase).toBe('failed')
    const log = rec.export(t, worldChecksum(world), 'test')
    after(world, 5)
    expect(worldChecksum(world)).not.toBe(log.checksum)
    expect(replayRun(log).matches).toBe(true)
  })
})
