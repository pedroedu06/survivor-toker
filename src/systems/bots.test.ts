import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, resetWorld, type World } from '../core/world'
import { BOT_TELEPORT_DISTANCE, botDefs, MAX_BOTS } from '../data/bots'
import { rounds } from '../data/rounds'
import { setBotCount, updateBots } from './bots'
import { applyDevCommands } from './dev'
import { rebuildEnemyHash, updateEnemies } from './enemies'
import { startRound } from './rounds'

function zombieAt(world: World, x: number, z: number, hp = 1000) {
  const e = world.enemies[0]
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = 1
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = hp
  world.activeEnemies = 1
  rebuildEnemyHash(world)
  return e
}

describe('dev ally bots', () => {
  test('bots:N turns on N bots next to the player, clamped to 0..3', () => {
    const world = createWorld()
    applyDevCommands(world, 'bots:2')
    expect(world.botCount).toBe(2)
    expect(world.bots.filter((b) => b.active).length).toBe(2)
    for (const b of world.bots.filter((x) => x.active)) {
      expect(Math.hypot(b.x - world.player.x, b.z - world.player.z)).toBeLessThan(3)
    }
    applyDevCommands(world, 'bots:9')
    expect(world.botCount).toBe(MAX_BOTS)
    applyDevCommands(world, 'bots:0')
    expect(world.bots.some((b) => b.active)).toBe(false)
  })

  test('each bot has its own skin and weapon', () => {
    expect(new Set(botDefs.map((d) => d.skin)).size).toBe(botDefs.length)
    expect(new Set(botDefs.map((d) => d.weapon.id)).size).toBe(botDefs.length)
  })

  test('a bot shoots a zombie in range and kills it; no zombie, no shots', () => {
    const world = createWorld()
    startRound(world, 1)
    setBotCount(world, 1)
    const b = world.bots[0]
    if (!b) throw new Error('no bot')
    for (let i = 0; i < 30; i++) updateBots(world, FIXED_DT)
    expect(b.shots).toBe(0)

    const e = zombieAt(world, b.x + 4, b.z, 3)
    const killed = world.round.killed
    const input = createInputState()
    for (let i = 0; i < 120 && e.active; i++) stepWorld(world, input, FIXED_DT)
    expect(b.shots).toBeGreaterThan(0)
    expect(e.active).toBe(false)
    expect(world.round.killed).toBeGreaterThan(killed)
  })

  test('a bot reloads when its magazine is empty', () => {
    const world = createWorld()
    startRound(world, 1)
    setBotCount(world, 1)
    const b = world.bots[0]
    if (!b) throw new Error('no bot')
    zombieAt(world, b.x + 4, b.z)
    b.ammo = 0
    updateBots(world, FIXED_DT)
    expect(b.reloadTimer).toBeGreaterThan(0)
    for (let i = 0; i < 400 && b.reloadTimer > 0; i++) updateBots(world, FIXED_DT)
    expect(b.ammo).toBeGreaterThan(0)
  })

  test('a regular zombie near a bot (closer than the player) goes for it and attacks it', () => {
    const world = createWorld()
    startRound(world, 1)
    setBotCount(world, 1)
    const b = world.bots[0]
    if (!b) throw new Error('no bot')
    b.x = world.player.x + 6
    b.z = world.player.z
    b.roamX = b.x
    b.roamZ = b.z
    b.roamTimer = 999
    b.ammo = 0
    b.reloadTimer = 999 // not shooting, so the zombie survives
    const e = zombieAt(world, b.x + 4, b.z)
    const start = Math.hypot(e.x - b.x, e.z - b.z)
    for (let i = 0; i < 120; i++) updateEnemies(world, FIXED_DT)
    expect(Math.hypot(e.x - b.x, e.z - b.z)).toBeLessThan(start - 2)
    expect(e.attacking).toBe(true)
    expect(world.player.hp).toBe(world.playerDef.maxHp)
  })

  test('bots roam: each walks away from where it appeared', () => {
    const world = createWorld()
    setBotCount(world, 3)
    const start = world.bots.map((b) => ({ x: b.x, z: b.z }))
    for (let i = 0; i < 60 * 4; i++) updateBots(world, FIXED_DT)
    const moved = world.bots.filter((b, i) => {
      const s = start[i]
      return s && Math.hypot(b.x - s.x, b.z - s.z) > 1
    })
    expect(moved.length).toBe(3)
  })

  test('a bot far from the player reappears at its spot', () => {
    const world = createWorld()
    setBotCount(world, 1)
    const b = world.bots[0]
    if (!b) throw new Error('no bot')
    b.x = world.player.x + BOT_TELEPORT_DISTANCE + 2
    b.z = world.player.z
    updateBots(world, FIXED_DT)
    expect(Math.hypot(b.x - world.player.x, b.z - world.player.z)).toBeLessThan(3)
  })

  test('each bot adds 50% more zombies to a round', () => {
    const world = createWorld({ difficulty: 'ultra' })
    startRound(world, 1)
    expect(world.round.total).toBe(16)
    setBotCount(world, 2)
    startRound(world, 1)
    expect(world.round.total).toBe(32)
    setBotCount(world, 3)
    startRound(world, 1)
    expect(world.round.total).toBe(40)
  })

  test('resetWorld clears the bots (the game sends bots:N again at run start)', () => {
    const world = createWorld()
    setBotCount(world, 3)
    resetWorld(world, 5)
    expect(world.botCount).toBe(0)
    expect(world.bots.some((b) => b.active)).toBe(false)
  })

  test('a run with bots:3 replays to the same checksum', () => {
    const world = createWorld({ seed: 31, difficulty: 'ultra' })
    const rec = createInputRecorder(31)
    rec.difficulty = 'ultra'
    const input = createInputState()
    for (let t = 0; t < 60 * 40; t++) {
      input.dev = t === 0 ? 'bots:3' : ''
      input.moveX = Math.sin(t / 60)
      input.moveZ = Math.cos(t / 80)
      input.skipIntermission = t % 600 === 0
      quantizeInput(input)
      quantizeInput(input)
      rec.record(world.tick, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.kills).toBeGreaterThan(0)
    const log = rec.export(world.tick, worldChecksum(world), 'test')
    const replay = replayRun(log)
    expect(replay.world.botCount).toBe(3)
    expect(replay.matches).toBe(true)
  })

  test('performance: full horde with 3 bots', () => {
    const world = createWorld({
      seed: 3,
      spawnDef: { maxAlive: 50 },
      roundsDef: {
        ...rounds,
        baseCount: 10_000,
        spawnIntervalStart: 0.001,
        spawnIntervalMin: 0.001,
      },
    })
    const input = createInputState()
    input.dev = 'bots:3'
    stepWorld(world, input, FIXED_DT)
    input.dev = ''
    for (let i = 0; i < 180; i++) stepWorld(world, input, FIXED_DT)
    const steps = 600
    const start = performance.now()
    for (let i = 0; i < steps; i++) {
      input.moveX = Math.sin(i / 50)
      input.moveZ = Math.cos(i / 50)
      stepWorld(world, input, FIXED_DT)
    }
    const msPerStep = (performance.now() - start) / steps
    console.log(
      `[perf] 3 bots, ${world.activeEnemies} zombies, ${world.activeProjectiles} projectiles: ${msPerStep.toFixed(3)} ms/step`,
    )
    expect(msPerStep).toBeLessThan(4)
  })
})
