import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputRecorder, formatRunText, parseRunText, runDifficulty } from '../core/inputLog'
import { replayRun } from '../core/replay'
import { createWorld, resetWorld, setDifficulty } from '../core/world'
import { startRound } from '../systems/rounds'
import { difficultyRounds, roundsFor } from './difficulty'
import { brute, walker } from './enemies'
import { difficulties } from './modes'
import { knightCount, rounds, scaleBossDamage, scaleBossHp } from './rounds'

const order = difficulties.map((d) => difficultyRounds[d.id])

describe('difficulty round rules', () => {
  test('each difficulty is harder than the one before', () => {
    for (let i = 1; i < order.length; i++) {
      const a = order[i - 1]
      const b = order[i]
      if (!a || !b) throw new Error('missing difficulty')
      expect(b.baseCount + b.countPerRound * 10).toBeGreaterThan(a.baseCount + a.countPerRound * 10)
      expect(b.hpScale ?? 1).toBeGreaterThan(a.hpScale ?? 1)
      expect(b.knights.fromRound).toBeLessThan(a.knights.fromRound)
      expect(b.bossHpScale ?? 1).toBeGreaterThan(a.bossHpScale ?? 1)
      expect(b.bossDamageScale ?? 1).toBeGreaterThan(a.bossDamageScale ?? 1)
      expect(b.spawnIntervalStart).toBeLessThanOrEqual(a.spawnIntervalStart)
    }
  })

  test('armored zombies come from round 15 / 10 / 5 / 1', () => {
    expect(order.map((d) => d.knights.fromRound)).toEqual([15, 10, 5, 1])
    expect(knightCount(difficultyRounds.ultra, 1, 13)).toBeGreaterThan(0)
    expect(knightCount(difficultyRounds.hard, 4, 18)).toBe(0)
    expect(knightCount(difficultyRounds.hard, 5, 20)).toBeGreaterThan(0)
  })

  test('zombie HP grows no faster than today except on ultra (hardcore on purpose)', () => {
    for (const d of order.slice(0, 3)) expect(d.hpGrowth).toBeLessThanOrEqual(rounds.hpGrowth)
    expect(difficultyRounds.ultra.hpGrowth).toBeGreaterThan(rounds.hpGrowth)
  })

  test('boss HP and damage scale with the difficulty', () => {
    expect(scaleBossHp(difficultyRounds.easy, 100)).toBe(70)
    expect(scaleBossHp(difficultyRounds.ultra, 100)).toBe(200)
    expect(scaleBossDamage(difficultyRounds.easy, brute.slamDamage)).toBeCloseTo(36)
    expect(scaleBossDamage(difficultyRounds.ultra, brute.slamDamage)).toBeCloseTo(96)
    // Today's rules (no difficulty) leave bosses as they are.
    expect(scaleBossHp(rounds, 150)).toBe(150)
    expect(scaleBossDamage(rounds, 60)).toBe(60)
  })

  test('zombie contact damage: 3 / 10 / 12 / 15 (today 10)', () => {
    const base = walker.contactDamage
    expect(base).toBe(10)
    expect(order.map((d) => Math.round(base * (d.contactDamageScale ?? 1)))).toEqual([
      3, 10, 12, 15,
    ])
  })

  test('null difficulty keeps today’s rules', () => {
    expect(roundsFor(null)).toBe(rounds)
  })
})

describe('difficulty in a run', () => {
  test('round size and zombie HP per difficulty', () => {
    const counts: number[] = []
    for (const d of difficulties) {
      const world = createWorld({ difficulty: d.id })
      startRound(world, 10)
      counts.push(world.round.total)
      const def = difficultyRounds[d.id]
      expect(world.round.enemyHp).toBeCloseTo(
        world.enemyDef.hp * (def.hpScale ?? 1) * def.hpGrowth ** 10,
      )
    }
    expect(counts).toEqual([14, 27, 33, 52])
  })

  test('ultra has armored zombies in round 1', () => {
    const world = createWorld({ difficulty: 'ultra' })
    startRound(world, 1)
    expect(world.round.knightsTotal).toBeGreaterThan(0)
  })

  test('setDifficulty survives resetWorld and swaps the round rules', () => {
    const world = createWorld()
    setDifficulty(world, 'hard')
    resetWorld(world, 3)
    expect(world.difficulty).toBe('hard')
    expect(world.roundsDef).toBe(difficultyRounds.hard)
    setDifficulty(world, null)
    expect(world.roundsDef).toBe(rounds)
  })

  test('the difficulty changes the checksum, is logged (v8) and replays', () => {
    const a = createWorld({ seed: 21 })
    const b = createWorld({ seed: 21, difficulty: 'hard' })
    expect(worldChecksum(a)).not.toBe(worldChecksum(b))

    const rec = createInputRecorder(21)
    rec.difficulty = 'hard'
    const log = rec.export(0, worldChecksum(b), 'test')
    const parsed = parseRunText(formatRunText(log, []))
    expect(parsed.v).toBe(9)
    expect(runDifficulty(parsed)).toBe('hard')
    const replay = replayRun(parsed)
    expect(replay.world.difficulty).toBe('hard')
    expect(replay.matches).toBe(true)

    expect(() => parseRunText(JSON.stringify({ ...log, difficulty: 'insane' }))).toThrow()
  })

  test('a log without difficulty replays with today’s rules', () => {
    const rec = createInputRecorder(21)
    const log = rec.export(0, worldChecksum(createWorld({ seed: 21 })), 'test')
    expect(log.difficulty).toBeUndefined()
    expect(runDifficulty(log)).toBeNull()
    const replay = replayRun(log)
    expect(replay.world.roundsDef).toBe(rounds)
    expect(replay.matches).toBe(true)
  })
})
