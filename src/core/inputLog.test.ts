import { describe, expect, test } from 'bun:test'
import { weaponById } from '../data/weapons'
import { botInput } from '../dev/bot'
import { worldChecksum } from './checksum'
import { createInputState } from './input'
import {
  createInputPlayback,
  createInputRecorder,
  DEFAULT_LOADOUT_IDS,
  formatRunText,
  parseRunText,
  quantizeInput,
  runLoadout,
} from './inputLog'
import { FIXED_DT } from './loop'
import { replayRun } from './replay'
import { stepWorld } from './step'
import { createWorld, resetWorld, setInitialLoadout } from './world'

describe('quantizeInput', () => {
  test('every movement step is exactly what the log plays back', () => {
    const input = createInputState()
    for (let i = -20; i <= 20; i++) {
      input.moveX = i / 20 + 0.001
      quantizeInput(input)
      expect(input.moveX).toBe(Math.round(input.moveX * 1000) / 1000)
    }
  })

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
    expect(text.startsWith('SURVIVOR-RUN v7')).toBe(true)
    expect(parseRunText(text)).toEqual(log)
  })

  test('v5+ run text round-trips the loadout', () => {
    const rec = createInputRecorder(42)
    rec.loadout = ['shotgun', 'pistol', 'katana']
    rec.record(0, { ...createInputState(), moveX: 1 })
    const log = rec.export(10, 'deadbeef', 'test')
    expect(log.v).toBe(9)
    expect(log.loadout).toEqual(['shotgun', 'pistol', 'katana'])
    const parsed = parseRunText(formatRunText(log, ['rodada 1']))
    expect(parsed).toEqual(log)
    expect(runLoadout(parsed)).toEqual(['shotgun', 'pistol', 'katana'])
  })

  test('a new recorder logs the default loadout', () => {
    const log = createInputRecorder(1).export(0, '0', 'test')
    expect(log.loadout).toEqual(['assault_rifle', 'pistol', 'knife'])
  })

  test('v4 runs (before the Arsenal) parse and fall back to the default loadout', () => {
    const v4 = {
      v: 4,
      seed: 3,
      map: 'testArena',
      day: 0,
      build: 'old',
      ticks: 5,
      checksum: '0',
      n: [],
      c: [],
    }
    const log = parseRunText(['SURVIVOR-RUN v4', 'rodada 1', JSON.stringify(v4)].join('\n'))
    expect(log.v).toBe(4)
    expect(log.loadout).toBeUndefined()
    expect(runLoadout(log)).toEqual(DEFAULT_LOADOUT_IDS)
    expect(DEFAULT_LOADOUT_IDS).toEqual(['assault_rifle', 'pistol', 'knife'])
  })

  test('a run with a bad loadout is rejected', () => {
    const base = { v: 5, seed: 3, build: 'x', ticks: 0, checksum: '0', n: [], c: [] }
    expect(() =>
      parseRunText(JSON.stringify({ ...base, loadout: ['laser', 'pistol', 'knife'] })),
    ).toThrow()
    expect(() => parseRunText(JSON.stringify({ ...base, loadout: ['pistol'] }))).toThrow()
  })

  test('a run recorded with a non-default loadout replays to the recorded checksum', () => {
    const ids = ['shotgun', 'pistol', 'katana'] as const
    // The run start the game uses: setInitialLoadout + resetWorld on an existing world.
    const world = createWorld({ seed: 11 })
    setInitialLoadout(world, ids.map(weaponById))
    expect(world.loadout.map((w) => w.id)).toEqual(['assault_rifle', 'pistol', 'knife'])
    resetWorld(world, 11)
    expect(world.loadout.map((w) => w.id)).toEqual([...ids])
    const rec = createInputRecorder(11)
    rec.loadout = [...ids]
    const input = createInputState()
    for (let t = 0; t < 60 * 30; t++) {
      botInput(world, input)
      if (t === 0) input.dev = 'god:1' // through the log, so the replay sees it too
      input.switchWeapon = t === 300 ? 0 : t === 1200 ? 2 : -1
      quantizeInput(input)
      rec.record(t, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.weapon.id).toBe('katana')
    const log = rec.export(world.tick, worldChecksum(world), 'test')

    const replay = replayRun(parseRunText(formatRunText(log, [])))
    expect(replay.world.loadout.map((w) => w.id)).toEqual([...ids])
    expect(replay.checksum).toBe(log.checksum)
    expect(replay.matches).toBe(true)

    // Without the field the replay falls back to the default loadout and diverges.
    const { loadout: _, ...withoutLoadout } = log
    expect(replayRun(withoutLoadout).matches).toBe(false)
  })

  test('garbage text is rejected', () => {
    expect(() => parseRunText('hello')).toThrow()
    expect(() => parseRunText('{"v":2}')).toThrow()
  })
})
