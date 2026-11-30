import { describe, expect, test } from 'bun:test'
import { botInput } from '../dev/bot'
import { worldChecksum } from './checksum'
import { createInputState } from './input'
import {
  createInputPlayback,
  createInputRecorder,
  formatRunText,
  parseRunText,
  quantizeInput,
} from './inputLog'
import { FIXED_DT } from './loop'
import { stepWorld } from './step'
import { createWorld } from './world'

describe('quantizeInput', () => {
  test('movement in 0.05 steps, aim as a 3-decimal unit vector', () => {
    const input = { ...createInputState(), moveX: 0.333, moveZ: -0.71, aimX: 3, aimZ: 4 }
    quantizeInput(input)
    expect(input.moveX).toBeCloseTo(0.35)
    expect(input.moveZ).toBeCloseTo(-0.7)
    expect(input.aimX).toBe(0.6)
    expect(input.aimZ).toBe(0.8)
  })

  test('no aim stays no aim', () => {
    const input = createInputState()
    quantizeInput(input)
    expect([input.aimX, input.aimZ]).toEqual([0, 0])
  })
})

describe('recorder + playback', () => {
  test('stores only changes and plays back the same inputs every tick', () => {
    const rec = createInputRecorder(7)
    const seen: string[] = []
    const input = createInputState()
    for (let t = 0; t < 100; t++) {
      input.moveX = t < 50 ? 1 : 0
      input.aimX = t < 30 ? 0 : 1
      input.buyItem = t === 40 ? 'shield' : ''
      input.dev = t === 60 ? 'coins:5' : ''
      input.reload = t === 70
      rec.record(t, input)
      seen.push(JSON.stringify(input))
    }
    const log = rec.export(100, 'abc', 'test')
    expect(log.n.length).toBe(3 * 6) // t=0, t=30, t=50
    expect(log.c.length).toBe(3)

    const play = createInputPlayback(log)
    const out = createInputState()
    for (let t = 0; t < 100; t++) {
      play.read(t, out)
      expect(JSON.stringify(out)).toBe(seen[t] as string)
    }
  })

  test('v3 runs (before the trigger) play back with fire off', () => {
    const play = createInputPlayback({
      v: 3,
      seed: 1,
      build: 'old',
      ticks: 5,
      checksum: '0',
      n: [0, 1000, 0, 0, -1000, 3, 0, 0, 1000, 0],
      c: [],
    })
    const out = createInputState()
    play.read(0, out)
    expect([out.moveX, out.aimZ, out.fire]).toEqual([1, -1, false])
    play.read(3, out)
    expect([out.moveX, out.aimX, out.fire]).toEqual([0, 1, false])
  })

  test('a manual-fire run (auto off, trigger pulses) replays to the same state', () => {
    const run = (playback?: ReturnType<typeof createInputPlayback>) => {
      const world = createWorld({ seed: 8 })
      world.debugGod = true
      const rec = createInputRecorder(8)
      const input = createInputState()
      for (let t = 0; t < 60 * 30; t++) {
        if (playback) playback.read(t, input)
        else {
          botInput(world, input)
          input.toggleAutoFire = t === 0
          input.fire = Math.floor(t / 45) % 2 === 0
        }
        quantizeInput(input)
        rec.record(t, input)
        stepWorld(world, input, FIXED_DT)
      }
      return { world, log: rec.export(world.tick, worldChecksum(world), 'test') }
    }
    const first = run()
    expect(first.world.player.autoFire).toBe(false)
    expect(first.world.player.shots).toBeGreaterThan(0)
    const again = run(createInputPlayback(first.log))
    expect(again.world.player.autoFire).toBe(false)
    expect(worldChecksum(again.world)).toBe(first.log.checksum)
  })

  test('v2 runs (before ammo) play back without reload commands', () => {
    const play = createInputPlayback({
      v: 2,
      seed: 1,
      build: 'old',
      ticks: 5,
      checksum: '0',
      n: [],
      c: [[2, 0, 'shield', '', '', '', '']],
    })
    const out = createInputState()
    play.read(2, out)
    expect(out.buyItem).toBe('shield')
    expect(out.reload).toBe(false)
  })

  test('a run with weapon swaps, slot switches and reloads replays to the same state', () => {
    const run = (playback?: ReturnType<typeof createInputPlayback>) => {
      const world = createWorld({ seed: 5 })
      world.debugGod = true
      const rec = createInputRecorder(5)
      const input = createInputState()
      for (let t = 0; t < 60 * 40; t++) {
        if (playback) playback.read(t, input)
        else {
          botInput(world, input)
          if (t === 600) input.dev = 'weapon:shotgun'
          if (t === 1500) input.dev = 'weapon:sniper'
          input.switchWeapon = t === 900 ? 2 : t === 1100 ? 0 : t === 1300 ? 1 : -1
        }
        quantizeInput(input)
        rec.record(t, input)
        stepWorld(world, input, FIXED_DT)
      }
      return { world, log: rec.export(world.tick, worldChecksum(world), 'test') }
    }
    const first = run()
    expect(first.world.weapon.id).toBe('sniper')
    expect(first.log.c.some((c) => c[7] === 1)).toBe(true) // the bot reloaded
    expect(first.log.c.filter((c) => (c[9] ?? 0) > 0).length).toBe(3)
    const again = run(createInputPlayback(first.log))
    expect(worldChecksum(again.world)).toBe(first.log.checksum)
  })

  test('run text round-trips', () => {
    const rec = createInputRecorder(42)
    rec.record(0, { ...createInputState(), moveX: 1 })
    const log = rec.export(10, 'deadbeef', 'test')
    const text = formatRunText(log, ['rodada 1', 'invariantes: ok'])
    expect(text.startsWith('SURVIVOR-RUN v4')).toBe(true)
    expect(parseRunText(text)).toEqual(log)
  })

  test('garbage text is rejected', () => {
    expect(() => parseRunText('hello')).toThrow()
    expect(() => parseRunText('{"v":2}')).toThrow()
  })
})
