import { cardById } from '../data/cards'
import { getCharacter } from '../data/characters'
import { maps } from '../data/maps'
import { weaponById } from '../data/weapons'
import { worldChecksum } from './checksum'
import { createInputState } from './input'
import {
  createInputPlayback,
  type RunLog,
  runCharacter,
  runDeck,
  runDifficulty,
  runLoadout,
  runMods,
} from './inputLog'
import { checkInvariants } from './invariants'
import { FIXED_DT } from './loop'
import { stepWorld } from './step'
import { createWorld, type World } from './world'

export type ReplayResult = {
  world: World
  checksum: string
  /** True when the final state matches the recorded checksum. */
  matches: boolean
  /** First invariant failure found (when `checkEvery` > 0). */
  firstProblem: { tick: number; problems: string[] } | null
}

/**
 * Re-simulates a recorded run headless. `checkEvery` = check invariants every N ticks
 * (0 = never, 1 = every step).
 */
export function replayRun(log: RunLog, checkEvery = 0): ReplayResult {
  const map = maps[log.map ?? 'testArena']
  if (!map) throw new Error(`Unknown map in run: ${log.map}`)
  // v1-v4 logs have no loadout: `runLoadout` falls back to `defaultLoadout`.
  const loadout = runLoadout(log).map(weaponById)
  // v1-v5 logs have no deck: `runDeck` gives none.
  const deck = runDeck(log).map(cardById)
  // v1-v6 logs have no character: `runCharacter` gives null (no special bonus).
  const charId = runCharacter(log)
  const character = charId ? (getCharacter(charId) ?? null) : null
  // v1-v7 logs have no difficulty: `runDifficulty` gives null (today's round rules).
  const difficulty = runDifficulty(log)
  // v1-v8 logs have no mods: `runMods` gives none.
  const mods = runMods(log)
  const world = createWorld({
    seed: log.seed,
    map,
    boxDay: log.day ?? 0,
    loadout,
    deck,
    character,
    difficulty,
    mods,
  })
  const playback = createInputPlayback(log)
  const input = createInputState()
  let firstProblem: ReplayResult['firstProblem'] = null

  for (let t = 0; t < log.ticks; t++) {
    playback.read(t, input)
    stepWorld(world, input, FIXED_DT)
    if (!firstProblem && checkEvery > 0 && t % checkEvery === 0) {
      const problems = checkInvariants(world)
      if (problems.length) firstProblem = { tick: world.tick, problems }
    }
  }

  const checksum = worldChecksum(world)
  return { world, checksum, matches: checksum === log.checksum, firstProblem }
}
