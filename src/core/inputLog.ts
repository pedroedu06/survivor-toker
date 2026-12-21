import { type CardId, sanitizeDeck } from '../data/cards'
import { type CharacterId, getCharacter } from '../data/characters'
import { type DifficultyId, difficulties } from '../data/modes'
import { type ModId, sanitizeEquippedMods } from '../data/weaponMods'
import { defaultLoadout, getWeapon, SLOT_COUNT, type WeaponId, weaponIds } from '../data/weapons'
import type { InputState } from './input'

/**
 * Input log of a run: seed + inputs => exact replay (bug reports, ranking, co-op later).
 *
 * Inputs are quantized BEFORE the simulation sees them (see `quantizeInput`), so the
 * recorded values are exactly what was simulated. Only changes are stored:
 *  - `n`: flat numbers, 6 per change: [tick, moveX*1000, moveZ*1000, aimX*1000, aimZ*1000,
 *    fire(0/1)] (v1-v3: 5 per change, no fire)
 *  - `c`: one-step commands: [tick, skip(0/1), buy, use, upgrade, dev, base, reload(0/1),
 *    toggleAutoFire(0/1), switchWeapon(slot + 1, 0 = none), openBox(0/1), special(0/1), ult(bits),
 *    ultThrow(cm)] (from `special` on they are optional: only commands that use them carry the
 *    columns). `ult` bits: 1 = use it (or start aiming), 2 = throw at `ultThrow`, 4 = stop aiming
 * v1 runs (before maps had a base) have no `map` (= testArena) and no `base` command;
 * v1/v2 runs (before ammo) have no `reload` command; older v4 runs have no `switchWeapon` / `openBox` / `day`.
 * v1-v4 runs (before the Arsenal) have no `loadout` = `defaultLoadout` (see `runLoadout`).
 * v1-v5 runs (before deck cards) have no `deck` = no cards (see `runDeck`).
 * v1-v6 runs (before character specials) have no `character` = null (no bonus; see `runCharacter`).
 * v1-v7 runs (before difficulties) have no `difficulty` = null (today's rounds; see `runDifficulty`).
 * v1-v8 runs (before weapon mods) have no `mods` = none (see `runMods`).
 */
/** One-step commands of a tick (see the format above; trailing columns are optional). */
export type RunCommand = [
  number,
  number,
  string,
  string,
  string,
  string,
  string?,
  number?,
  number?,
  number?,
  number?,
  number?,
  number?,
  number?,
]

export type RunLog = {
  v: 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9
  seed: number
  /** Map id (`data/maps.ts`). Missing in v1 runs = 'testArena'. */
  map?: string
  /** Day index (UTC) of the run: picks the daily Mystery Box pool. Missing = 0. */
  day?: number
  /**
   * Weapon ids of the starting loadout, [primary, secondary, melee] (v5+).
   * Missing (v1-v4) = `defaultLoadout`: read it with `runLoadout`, never directly.
   */
  loadout?: WeaponId[]
  /**
   * Card ids of the deck the run was played with (v6+). Missing (v1-v5) = no cards: read it
   * with `runDeck`, never directly.
   */
  deck?: CardId[]
  /**
   * Character id the run was played with (v7+). Missing (v1-v6) = null (no character special):
   * read it with `runCharacter`, never directly.
   */
  character?: CharacterId
  /**
   * Difficulty the run was played on (v8+). Missing (v1-v7) = null (today's round rules): read it
   * with `runDifficulty`, never directly.
   */
  difficulty?: DifficultyId
  /**
   * Weapon mods equipped per weapon id (v9+, only when any). Missing = none: read it with
   * `runMods`, never directly.
   */
  mods?: Partial<Record<WeaponId, ModId[]>>
  /** Build id of the game that recorded it (informative). */
  build: string
  /** Ticks simulated when the log was exported. */
  ticks: number
  /** worldChecksum at `ticks`, to verify a replay. */
  checksum: string
  n: number[]
  c: RunCommand[]
}

const MOVE_STEP = 0.05
const AIM_SCALE = 1000
/** Throw distances are logged in cm. */
const THROW_SCALE = 100

/**
 * Rounds movement to 0.05 steps and the aim to a 3-decimal unit vector, in place. The result is
 * exactly the number the log plays back (3 * 0.05 is not 0.15 in floating point).
 */
export function quantizeInput(input: InputState): void {
  input.moveX = toInt(Math.round(input.moveX / MOVE_STEP) * MOVE_STEP) / AIM_SCALE
  input.moveZ = toInt(Math.round(input.moveZ / MOVE_STEP) * MOVE_STEP) / AIM_SCALE
  const len = Math.sqrt(input.aimX * input.aimX + input.aimZ * input.aimZ)
  if (len < 1e-3) {
    input.aimX = 0
    input.aimZ = 0
  } else {
    input.aimX = Math.round((input.aimX / len) * AIM_SCALE) / AIM_SCALE
    input.aimZ = Math.round((input.aimZ / len) * AIM_SCALE) / AIM_SCALE
  }
  if (input.ultThrow >= 0) input.ultThrow = Math.round(input.ultThrow * THROW_SCALE) / THROW_SCALE
}

const toInt = (v: number) => Math.round(v * AIM_SCALE)

/** Ids of `defaultLoadout`: the loadout of every run recorded before the Arsenal (v1-v4). */
export const DEFAULT_LOADOUT_IDS: readonly WeaponId[] = defaultLoadout.map((w) => w.id)

/**
 * Starting loadout of a logged run, as weapon ids [primary, secondary, melee].
 * Explicit fallback: a log without `loadout` (v1-v4) was played with `defaultLoadout`.
 */
export function runLoadout(log: RunLog): readonly WeaponId[] {
  return log.loadout ?? DEFAULT_LOADOUT_IDS
}

/** Deck of a logged run, as card ids. A log without `deck` (v1-v5) was played with none. */
export function runDeck(log: RunLog): readonly CardId[] {
  return log.deck ?? []
}

/**
 * Character of a logged run. A log without `character` (v1-v6) returns `null` so replays run
 * without a character special bonus and stay deterministic.
 */
export function runCharacter(log: RunLog): CharacterId | null {
  if (typeof log.character !== 'string') return null
  const def = getCharacter(log.character)
  return def?.available ? def.id : null
}

/** Difficulty of a logged run; a log without one (v1-v7) gives null (today's round rules). */
export function runDifficulty(log: RunLog): DifficultyId | null {
  return isDifficulty(log.difficulty) ? log.difficulty : null
}

/** Weapon mods of a logged run. A log without `mods` (v1-v8) was played with none. */
export function runMods(log: RunLog): Partial<Record<WeaponId, ModId[]>> {
  return log.mods ?? {}
}

export type InputRecorder = {
  /** Call once per simulated step, with the (quantized) input that step used. */
  record(tick: number, input: InputState): void
  /** Starts a new run (after "play again"). */
  reset(seed: number): void
  /** Map the run is played on (written to the log). */
  map: string
  /** Day index of the run (written to the log). */
  day: number
  /** Starting loadout of the run, weapon ids [primary, secondary, melee] (written to the log). */
  loadout: WeaponId[]
  /** Deck card ids of the run (written to the log). */
  deck: CardId[]
  /** Selected character id of the run, or null when none (written to the log when set). */
  character: CharacterId | null
  /** Difficulty of the run, or null when none (written to the log when set). */
  difficulty: DifficultyId | null
  /** Weapon mods of the run per weapon id (written to the log when any). */
  mods: Partial<Record<WeaponId, readonly ModId[]>>
  export(ticks: number, checksum: string, build: string): RunLog
}

export function createInputRecorder(seed: number, map = 'testArena'): InputRecorder {
  let runSeed = seed
  let n: number[] = []
  let c: RunLog['c'] = []
  let lastMx = Number.NaN
  let lastMz = Number.NaN
  let lastAx = Number.NaN
  let lastAz = Number.NaN
  let lastFire = Number.NaN

  return {
    map,
    day: 0,
    loadout: DEFAULT_LOADOUT_IDS.slice(),
    deck: [],
    character: null,
    difficulty: null,
    mods: {},
    record(tick, input) {
      const mx = toInt(input.moveX)
      const mz = toInt(input.moveZ)
      const ax = toInt(input.aimX)
      const az = toInt(input.aimZ)
      const fire = input.fire ? 1 : 0
      if (mx !== lastMx || mz !== lastMz || ax !== lastAx || az !== lastAz || fire !== lastFire) {
        n.push(tick, mx, mz, ax, az, fire)
        lastMx = mx
        lastMz = mz
        lastAx = ax
        lastAz = az
        lastFire = fire
      }
      if (
        input.skipIntermission ||
        input.buyItem ||
        input.useItem ||
        input.upgradeWeapon ||
        input.base ||
        input.dev ||
        input.reload ||
        input.toggleAutoFire ||
        input.switchWeapon >= 0 ||
        input.openBox ||
        input.special ||
        input.ult ||
        input.ultThrow >= 0 ||
        input.ultCancel
      ) {
        const ultBits =
          (input.ult ? 1 : 0) + (input.ultThrow >= 0 ? 2 : 0) + (input.ultCancel ? 4 : 0)
        const cmd: RunCommand = [
          tick,
          input.skipIntermission ? 1 : 0,
          input.buyItem,
          input.useItem,
          input.upgradeWeapon,
          input.dev,
          input.base,
          input.reload ? 1 : 0,
          input.toggleAutoFire ? 1 : 0,
          input.switchWeapon + 1,
          input.openBox ? 1 : 0,
        ]
        // Only logs with the special button carry the 12th column (older logs stay the same).
        if (input.special || ultBits) cmd.push(input.special ? 1 : 0)
        if (ultBits) cmd.push(ultBits)
        if (input.ultThrow >= 0) cmd.push(Math.round(input.ultThrow * THROW_SCALE))
        c.push(cmd)
      }
    },
    reset(newSeed) {
      runSeed = newSeed
      n = []
      c = []
      lastMx = lastMz = lastAx = lastAz = lastFire = Number.NaN
    },
    export(ticks, checksum, build) {
      return {
        v: 9,
        seed: runSeed,
        map: this.map,
        day: this.day,
        loadout: this.loadout.slice(),
        deck: this.deck.slice(),
        ...(this.character ? { character: this.character } : {}),
        ...(this.difficulty ? { difficulty: this.difficulty } : {}),
        ...(hasMods(this.mods) ? { mods: copyMods(this.mods) } : {}),
        build,
        ticks,
        checksum,
        n: n.slice(),
        c: c.slice(),
      }
    },
  }
}

export type InputPlayback = {
  /** Writes the recorded input for `tick` into `out`. Ticks must go forward. */
  read(tick: number, out: InputState): void
  readonly ticks: number
}

/** Plays a log back, tick by tick (no allocation per tick). */
export function createInputPlayback(log: RunLog): InputPlayback {
  let ni = 0
  let ci = 0
  // v4 added the trigger to each change.
  const stride = log.v >= 4 ? 6 : 5
  return {
    ticks: log.ticks,
    read(tick, out) {
      while (ni + stride <= log.n.length && (log.n[ni] ?? 0) <= tick) {
        out.moveX = (log.n[ni + 1] ?? 0) / AIM_SCALE
        out.moveZ = (log.n[ni + 2] ?? 0) / AIM_SCALE
        out.aimX = (log.n[ni + 3] ?? 0) / AIM_SCALE
        out.aimZ = (log.n[ni + 4] ?? 0) / AIM_SCALE
        out.fire = stride === 6 && log.n[ni + 5] === 1
        ni += stride
      }
      out.skipIntermission = false
      out.buyItem = ''
      out.useItem = ''
      out.upgradeWeapon = ''
      out.dev = ''
      out.base = ''
      out.reload = false
      out.toggleAutoFire = false
      out.switchWeapon = -1
      out.openBox = false
      out.special = false
      out.ult = false
      out.ultThrow = -1
      out.ultCancel = false
      while (ci < log.c.length && (log.c[ci]?.[0] ?? 0) < tick) ci++
      const cmd = log.c[ci]
      if (cmd && cmd[0] === tick) {
        out.skipIntermission = cmd[1] === 1
        out.buyItem = cmd[2]
        out.useItem = cmd[3]
        out.upgradeWeapon = cmd[4]
        out.dev = cmd[5]
        out.base = cmd[6] ?? ''
        out.reload = cmd[7] === 1
        out.toggleAutoFire = cmd[8] === 1
        out.switchWeapon = (cmd[9] ?? 0) - 1
        out.openBox = cmd[10] === 1
        out.special = cmd[11] === 1
        const ultBits = cmd[12] ?? 0
        out.ult = (ultBits & 1) !== 0
        out.ultThrow = (ultBits & 2) !== 0 ? (cmd[13] ?? 0) / THROW_SCALE : -1
        out.ultCancel = (ultBits & 4) !== 0
      }
    },
  }
}

const HEADER = 'SURVIVOR-RUN v7'

/** Text to paste in a chat: a short human summary + the JSON log on the last line. */
export function formatRunText(log: RunLog, summaryLines: string[]): string {
  return [HEADER, ...summaryLines, JSON.stringify(log)].join('\n')
}

/** Reads a run from pasted text (summary lines are ignored). Throws if invalid. */
export function parseRunText(text: string): RunLog {
  const line = text
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.startsWith('{'))
  if (!line) throw new Error('No run JSON found in the text')
  const log = JSON.parse(line) as RunLog
  if (
    ![1, 2, 3, 4, 5, 6, 7, 8, 9].includes(log.v) ||
    !Number.isFinite(log.seed) ||
    !Array.isArray(log.n) ||
    !Array.isArray(log.c)
  ) {
    throw new Error('Not a valid run (v1-v9)')
  }
  if (log.loadout !== undefined && !isLoadout(log.loadout)) {
    throw new Error('Not a valid run (bad loadout)')
  }
  if (log.deck !== undefined && !isDeck(log.deck)) {
    throw new Error('Not a valid run (bad deck)')
  }
  if (log.character !== undefined && !isCharacter(log.character)) {
    throw new Error('Not a valid run (bad character)')
  }
  if (log.difficulty !== undefined && !isDifficulty(log.difficulty)) {
    throw new Error('Not a valid run (bad difficulty)')
  }
  if (log.mods !== undefined && !isMods(log.mods)) {
    throw new Error('Not a valid run (bad mods)')
  }
  return log
}

function isLoadout(value: unknown): value is WeaponId[] {
  return (
    Array.isArray(value) &&
    value.length === SLOT_COUNT &&
    value.every((id) => (weaponIds as readonly unknown[]).includes(id))
  )
}

/** Valid deck: known card ids, no repeats, at most `DECK_SIZE` (what `sanitizeDeck` keeps). */
function isDeck(value: unknown): value is CardId[] {
  return Array.isArray(value) && sanitizeDeck(value).length === value.length
}

function hasMods(mods: Partial<Record<WeaponId, readonly ModId[]>>): boolean {
  return Object.values(mods).some((list) => list && list.length > 0)
}

function copyMods(
  mods: Partial<Record<WeaponId, readonly ModId[]>>,
): Partial<Record<WeaponId, ModId[]>> {
  const out: Partial<Record<WeaponId, ModId[]>> = {}
  for (const [id, list] of Object.entries(mods)) {
    if (list?.length) out[id as WeaponId] = list.slice()
  }
  return out
}

/** Valid mods: per known weapon, a list `sanitizeEquippedMods` keeps whole. */
function isMods(value: unknown): value is Partial<Record<WeaponId, ModId[]>> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  return Object.entries(value as Record<string, unknown>).every(([id, list]) => {
    const def = getWeapon(id)
    return (
      def !== undefined &&
      Array.isArray(list) &&
      sanitizeEquippedMods(def, list).length === list.length
    )
  })
}

/** Valid difficulty: a known difficulty id. */
function isDifficulty(value: unknown): value is DifficultyId {
  return difficulties.some((d) => d.id === value)
}

/** Valid character: known and available character id. */
function isCharacter(value: unknown): value is CharacterId {
  return typeof value === 'string' && getCharacter(value)?.available === true
}
