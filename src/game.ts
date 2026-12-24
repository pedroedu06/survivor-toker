import { worldChecksum } from './core/checksum'
import {
  createInputPlayback,
  createInputRecorder,
  formatRunText,
  type InputPlayback,
  parseRunText,
  quantizeInput,
  runCharacter,
  runDeck,
  runDifficulty,
  runLoadout,
  runMods,
} from './core/inputLog'
import { checkInvariants } from './core/invariants'
import { advanceClock, createFixedClock, FIXED_DT } from './core/loop'
import { stepWorld } from './core/step'
import {
  createWorld,
  type FailReason,
  resetWorld,
  setBoxDay,
  setCharacter,
  setDeck,
  setDifficulty,
  setInitialLoadout,
  setWeaponMods,
} from './core/world'
import { DEV_KEYS, dayIndex } from './data/box'
import { type CardDef, type CardId, cardById } from './data/cards'
import { type CharacterDef, type CharacterId, getCharacter } from './data/characters'
import { type MapDef, type Side, startBase } from './data/maps'
import { type DifficultyId, getDifficulty } from './data/modes'
import { type ModId, XP_PER_KILL } from './data/weaponMods'
import {
  defaultLoadout,
  slotOf,
  type WeaponDef,
  type WeaponId,
  weaponById,
  weaponIds,
} from './data/weapons'
import { botInput } from './dev/bot'
import { createDebugOverlay, isDebugEnabled } from './dev/debug'
import { createDevPanel } from './dev/devPanel'
import { createErrorLog } from './dev/errors'
import { createPerfRecorder, type FrameSample, formatPerfResult } from './dev/perfTest'
import type { CharacterAssets } from './render/characters'
import type { MapAssets } from './render/mapAssets'
import { createGameRenderer } from './render/scene'
import type { TurretPlacement } from './render/turretsView'
import { leaveRun, updateAftermath } from './systems/aftermath'
import { activeUlt, ultReady } from './systems/ult'
import { effectiveFireRate } from './systems/weaponStats'
import { needsReload } from './systems/weapons'
import { createHideOverlay } from './ui/hideOverlay'
import { installHotkeys } from './ui/hotkeys'
import { createHud, POTIONS } from './ui/hud'
import { createInputSource } from './ui/input'
import { copyText, createTextModal } from './ui/modal'
import { createPauseMenu } from './ui/pause'
import { createPlayerTag } from './ui/playerTag'
import type { WeaponXpGain } from './ui/runRewards'
import { createRunSummary } from './ui/runSummary'
import { createShopPanel } from './ui/shop'
import { strings } from './ui/strings'
import { createTurretPlacement } from './ui/turretPlacement'
import { createUltOverlay } from './ui/ultOverlay'

/** Outside core/, so Math.random is fine here. The seed is what a replay records. */
const newSeed = () => (Math.random() * 2 ** 32) >>> 0
const DEBUG = isDebugEnabled()
/** How often (in steps) the debug build checks the invariants. */
const INVARIANT_EVERY = 30
/** Death fall + smoke (render/characters.ts) before the end screen. */
const DEATH_SCREEN_DELAY_MS = 3250
/** How fast the slow motion of an ult eases in and out (per real second). */
const SLOW_EASE = 8

export type GameOptions = {
  canvas: HTMLCanvasElement
  /** Container for every piece of the run's UI (hidden as a whole in the lobby). */
  ui: HTMLElement
  /**
   * The map of this game (picked on the mode screen). A game plays one map: main.ts disposes it
   * and creates a new one when the player picks another. Default: start_base (Forest).
   */
  map?: MapDef
  /** The map's Blender assets (`assets.map` is that map's .glb). */
  assets: MapAssets | null
  characters: CharacterAssets | null
  /** "Voltar ao lobby" on the end screen. */
  onBackToLobby(): void
  /**
   * Loadout equipped in the Arsenal, read at every run start (the player can change it between
   * runs, and the `World` is created once). Left out in tests and tools: `defaultLoadout` then.
   */
  loadout?(): readonly WeaponId[]
  /**
   * Deck cards equipped in the Arsenal, read at every run start like `loadout`. Left out in tests
   * and tools: no cards then.
   */
  deck?(): readonly CardId[]
  /**
   * Selected character in Personagens, read at every run start like `deck`. Left out in tests
   * and tools: null (no character special) then.
   */
  character?(): CharacterId
  /**
   * Difficulty picked on the mode screen, read at every run start like `character`. Left out in
   * tests and tools: null (today's round rules) then.
   */
  difficulty?(): DifficultyId
  /**
   * Weapon mods equipped per weapon id (MODIFICAR), read at every run start like `deck`. Left out
   * in tests and tools: none.
   */
  mods?(): Partial<Record<WeaponId, readonly ModId[]>>
  /** Dev ally bots picked in the lobby (debug only), read at every run start. Default 0. */
  bots?(): number
  /**
   * Banks weapon XP when a run ends (see "Weapon mods" in DESIGN.md). Left out in tests and
   * tools, which then earn no XP.
   */
  addXp?(id: WeaponId, amount: number): void
  /**
   * Reload by itself when the magazine is empty (the settings screen will let the player turn it
   * off). Left out: on.
   */
  autoReload?(): boolean
  /** Keeps the crate a finished run earned (`gems` = found in it), to open in the lobby. Left out: no crates. */
  saveCrate?(difficulty: DifficultyId | null, round: number, kills: number, gems: number): void
  /** Total XP a weapon has in the save, for the bars of the end screen. Left out: 0. */
  weaponXp?(id: WeaponId): number
  /** Record (highest round) of a difficulty, and how to keep a new one. Left out: no records. */
  bestRound?(difficulty: DifficultyId): number
  saveRound?(difficulty: DifficultyId, round: number): void
}

export type Game = {
  /** Starts a new run (new seed, today's box day) and shows the game. */
  startRun(): void
  /** Hides the game and stops its loop (back in the lobby). The renderer is kept for the next run. */
  suspend(): void
  /** Pauses the run if one is on screen (phone turned upright). */
  pauseIfActive(): void
  /** Debug: the run renderer's memory numbers. */
  info(): { geometries: number; textures: number }
  /** Ends this game for good (another map was picked): loop, renderer, listeners. */
  dispose(): void
}

/**
 * The run (what main.ts used to be): world, renderer, input, HUD, shop, pause, dev tools and
 * the fixed-step loop. Created once, on the first JOGAR; between runs it is suspended (hidden,
 * loop stopped). A run started here is the same as before: `restartRun` (new seed, `day`,
 * `setBoxDay` + `setInitialLoadout` + `resetWorld`, the recorder reset) and the same map. The
 * loadout is the one equipped in the Arsenal, re-read at every run start.
 */
export function createGame(options: GameOptions): Game {
  const { canvas, ui, assets, characters } = options
  const MAP = options.map ?? startBase
  /** Removes every window/document listener of this game on `dispose`. */
  const listeners = new AbortController()
  const signal = listeners.signal
  /** True while a run is on screen (false in the lobby). */
  let active = false

  /** Today's daily Mystery Box pool (UTC day). Fixed for a run; a replay uses its own day. */
  const today = () => dayIndex(Date.now())
  /** Equipped loadout as definitions, or `defaultLoadout` when no Arsenal is wired in. */
  const equipped = (): readonly WeaponDef[] =>
    options.loadout ? options.loadout().map(weaponById) : defaultLoadout
  /** Equipped deck as definitions, or none when no Arsenal is wired in. */
  const equippedDeck = (): readonly CardDef[] => (options.deck ? options.deck().map(cardById) : [])
  /** Selected character definition, or null when none is wired in. */
  const selectedCharacterDef = (): CharacterDef | null => {
    if (!options.character) return null
    const def = getCharacter(options.character())
    return def?.available ? def : null
  }
  /** Difficulty picked on the mode screen, or null when none is wired in. */
  const selectedDifficulty = (): DifficultyId | null => options.difficulty?.() ?? null
  /** Weapon mods equipped in MODIFICAR, or none when no Arsenal is wired in. */
  const equippedMods = (): Partial<Record<WeaponId, readonly ModId[]>> => options.mods?.() ?? {}
  const world = createWorld({
    seed: newSeed(),
    map: MAP,
    boxDay: today(),
    loadout: equipped(),
    deck: equippedDeck(),
    character: selectedCharacterDef(),
    difficulty: selectedDifficulty(),
    mods: equippedMods(),
  })
  // Spawn markers ("portals") stay visible while testing; remove for the final game.
  const renderer = createGameRenderer(canvas, world, {
    showSpawnMarkers: true,
    assets,
    characters,
  })
  const nearest = { x: 0, z: 0 }
  const input = createInputSource(ui, renderer.screenToGround, {
    nearestZombie(out) {
      const p = world.player
      let best = Number.POSITIVE_INFINITY
      for (const e of world.enemies) {
        if (!e.active) continue
        const d = (e.x - p.x) ** 2 + (e.z - p.z) ** 2
        if (d < best) {
          best = d
          nearest.x = e.x
          nearest.z = e.z
        }
      }
      if (best === Number.POSITIVE_INFINITY) return false
      out.x = nearest.x
      out.z = nearest.z
      return true
    },
    shots: () => world.player.shots,
    fireRate: () => effectiveFireRate(world),
    ultAiming: () => world.player.ultAiming,
    ultRange: () => {
      const ult = world.character?.ult
      return ult?.kind === 'bomb' ? ult.range : 0
    },
  })
  renderer.setUltAim(input.ultAim)
  /** Ult button with the mouse, or X: Bombernite aims first, the others go off right away. */
  const pressUlt = () => {
    if (world.character?.ult?.kind !== 'bomb') input.requestUlt()
    else if (ultReady(world)) input.toggleUltAim()
  }
  const recorder = createInputRecorder(world.seed, MAP.id)
  recorder.day = world.boxDay
  recorder.character = world.character?.id ?? null
  recorder.difficulty = world.difficulty
  recorder.mods = world.weaponMods
  const clock = createFixedClock()

  // ---- Run state outside the sim (real time, tools) ----
  /** Steps simulated in this run (what the input log counts). */
  let steps = 0
  let speed = 1
  /**
   * Time scale of the ult running (John's slow motion), eased. Only how fast real time feeds the
   * fixed steps: the simulation itself never sees it, so replays are not affected.
   */
  let slow = 1
  let botOn = false
  let replay: { playback: InputPlayback; expected: string } | null = null
  /** True once the current run's kills became weapon XP, so no exit banks them twice. */
  let banked = false
  /** Record of this difficulty before the run, and the best round kept so far. */
  let bestBefore = 0
  let bestKept = 0
  /** Debug runs (cheats) and replays never touch the record. */
  let unsaved = DEBUG
  /** When the run failed (ms), so the end screen waits for the fall. */
  let failedAt = 0
  /** "Copiar run" text of the finished run, taken before the zombies start to wander. */
  let finishedRun: string | null = null

  /**
   * Turns the finished run's per-weapon kills into weapon XP and its crate, and saves both. Called when
   * a run ends: starting another one (which resets `weaponKills`) or going back to the lobby.
   *
   * `banked` is what makes this safe, and it covers two separate cases: both exits can run for the
   * same run (back to the lobby, then JOGAR) while `weaponKills` is only cleared by `resetWorld`,
   * and a replayed run is marked banked up front in `startReplay` so it can never award XP.
   */
  function bankRun() {
    if (banked || replay || !options.addXp) return
    banked = true
    options.saveCrate?.(world.difficulty, world.round.number, world.kills, world.gems)
    for (const id of weaponIds) {
      const kills = world.weaponKills[id]
      if (kills > 0) options.addXp(id, kills * XP_PER_KILL)
    }
  }

  /** Keeps the record as soon as a round starts, so closing the app in the middle loses nothing. */
  function keepRecord() {
    const { number } = world.round
    if (number <= bestKept) return
    bestKept = number
    if (!unsaved && world.difficulty) options.saveRound?.(world.difficulty, number)
  }

  /**
   * Weapon XP for the end screen, one per loadout slot, read before it is banked. A slot that had
   * more than one weapon (Mystery Box) shows the one with the most kills.
   */
  function weaponGains(): WeaponXpGain[] {
    const counts = !banked && !replay && options.addXp
    return world.loadout.map((held, slot) => {
      let id = held.id
      for (const other of weaponIds) {
        if (slotOf(weaponById(other)) !== slot) continue
        if (world.weaponKills[other] > world.weaponKills[id]) id = other
      }
      return {
        id,
        before: options.weaponXp?.(id) ?? 0,
        gained: counts ? world.weaponKills[id] * XP_PER_KILL : 0,
      }
    })
  }

  /** Ends the run on screen: banks what it earned and opens the summary, once. */
  function finishRun(end: FailReason) {
    if (summary.isOpen) return
    const weapons = weaponGains()
    bankRun()
    keepRecord()
    finishedRun ??= runText()
    leaveRun(world)
    pause.resume()
    if (shop.isOpen) shop.close()
    if (turretBar.isOpen) turretBar.close()
    summary.show({
      end,
      round: world.round.number,
      difficulty: world.difficulty ? getDifficulty(world.difficulty).name : '',
      difficultyId: world.difficulty,
      best: bestKept,
      newRecord: bestKept > bestBefore,
      kills: world.kills,
      gems: world.gems,
      weapons,
      unsaved,
    })
  }

  /** Opens the end screen after a failed run; a death first plays its fall + smoke. */
  function watchEnd(now: number) {
    const { phase, failReason } = world.round
    if (phase !== 'failed') {
      failedAt = 0
      return
    }
    if (failedAt === 0) failedAt = now
    const wait = failReason === 'died' ? DEATH_SCREEN_DELAY_MS : 0
    if (now - failedAt >= wait) finishRun(failReason ?? 'died')
  }

  /**
   * Starts a run. `loadout` replays a logged run: a pasted run must be rebuilt with the loadout
   * it was recorded with, not with whatever the Arsenal currently holds, or the checksum diverges
   * for a reason that has nothing to do with the simulation.
   */
  function restartRun(
    seed = newSeed(),
    keepAutoFire = true,
    day = today(),
    loadout: readonly WeaponDef[] = equipped(),
    deck: readonly CardDef[] = equippedDeck(),
    character: CharacterDef | null = selectedCharacterDef(),
    difficulty: DifficultyId | null = selectedDifficulty(),
    mods: Partial<Record<WeaponId, readonly ModId[]>> = equippedMods(),
  ) {
    // The run that is ending banks its XP before `resetWorld` clears `weaponKills`.
    bankRun()
    summary.hide()
    // Auto-fire choice lasts for the session (settings will store it later): a new run starts
    // with AUTO on, so switch it off again on the first step if the player had it off.
    const manual = keepAutoFire && !world.player.autoFire
    setBoxDay(world, day)
    // The Arsenal may have changed the loadout since the last run. `setInitialLoadout` only takes
    // effect on the next `resetWorld`, so it goes first; the recorder must log the same ids, or
    // the replay rebuilds a different world and the checksum diverges.
    setInitialLoadout(world, loadout)
    // Same for the deck and character: the run and its log must agree on them.
    setDeck(world, deck)
    setCharacter(world, character)
    setDifficulty(world, difficulty)
    setWeaponMods(world, mods)
    resetWorld(world, seed)
    recorder.day = day
    recorder.loadout = world.initialLoadout.map((w) => w.id)
    recorder.deck = world.deck.map((c) => c.id)
    recorder.character = world.character?.id ?? null
    recorder.difficulty = world.difficulty
    recorder.mods = world.weaponMods
    // Dev ally bots picked in the lobby: a dev command at tick 0, so the run's log replays them.
    const bots = DEBUG ? (options.bots?.() ?? 0) : 0
    if (bots > 0) input.requestDev(`bots:${bots}`)
    // DEV: open the box as often as wanted: plenty of keys and no once-per-intermission limit
    // (tick-0 dev commands, so the log replays them).
    if (DEBUG) input.requestDev(`keys:${DEV_KEYS};boxFree`)
    if (manual) input.requestToggleAutoFire()
    recorder.reset(seed)
    steps = 0
    slow = 1
    replay = null
    banked = false
    failedAt = 0
    finishedRun = null
    unsaved = DEBUG
    bestBefore = bestKept = (difficulty && options.bestRound?.(difficulty)) || 0
    errors.clear()
  }

  // ---- UI ----
  const hud = createHud(ui, {
    onSkip: () => input.requestSkip(),
    onOpenShop: () => shop.open(),
    onUseItem: (id) => input.requestUse(id),
    onReload: () => input.requestReload(),
    onToggleAutoFire: () => input.requestToggleAutoFire(),
    onSwitchWeapon: (slot) => input.requestSwitchWeapon(slot),
    onOpenBox: () => input.requestOpenBox(),
    onUlt: pressUlt,
    ultStick: { start: input.startUltAim, move: input.moveUltAim, end: input.endUltAim },
  })
  const shop = createShopPanel(ui, {
    onBuy: (id) => input.requestBuy(id),
    onUpgrade: (id) => input.requestUpgrade(id),
    onBase: (cmd) => input.requestBase(cmd),
    onPlaceTurret: () => {
      shop.close()
      turretBar.open()
    },
  })
  /** Turret placement preview state, read by the renderer every frame. */
  const turretPreview: TurretPlacement = { active: false, selected: null }
  const turretBar = createTurretPlacement(ui, {
    onSelect: (side: Side | null) => {
      turretPreview.selected = side
    },
    onConfirm: (side) => input.requestBase(`turret:${side}`),
    onCancel: () => shop.open(),
  })
  const hideOverlay = createHideOverlay(ui)
  const ultOverlay = createUltOverlay(ui)
  // Health/shield over the head and ammo under the feet (follows the player on screen).
  const playerTag = createPlayerTag(ui, renderer.worldToScreen)
  const modal = createTextModal(ui, strings.close)
  const summary = createRunSummary(ui, {
    onPlayAgain: () => restartRun(),
    onBackToLobby: () => options.onBackToLobby(),
  })
  const pause = createPauseMenu(
    ui,
    {
      onRestart: () => restartRun(),
      onCopyRun: () => copyRun(),
      // Leaving ends the run: the summary comes first, the lobby after it.
      onBackToLobby: () => finishRun('left'),
    },
    () => active && world.round.phase !== 'failed' && !summary.isOpen,
    signal,
  )
  const errors = createErrorLog(ui, DEBUG, () => copyRun(), signal)

  installHotkeys(
    {
      enabled: () => active && !pause.paused && !summary.isOpen && !modalBlocks(),
      toggleShop: () => {
        if (shop.isOpen) shop.close()
        else if (world.round.phase === 'intermission') shop.open()
      },
      skip: () => input.requestSkip(),
      reload: () => input.requestReload(),
      openBox: () => input.requestOpenBox(),
      ult: pressUlt,
      toggleAutoFire: () => input.requestToggleAutoFire(),
      cycleWeapon: (step) => {
        const n = world.loadout.length
        input.requestSwitchWeapon((((world.player.slot + step) % n) + n) % n)
      },
      usePotion: (i) => {
        const id = POTIONS[i]
        if (id) input.requestUse(id)
      },
    },
    signal,
  )

  // ---- "Copiar run" ----
  function runText(): string {
    if (finishedRun) return finishedRun
    const r = world.round
    const problems = checkInvariants(world)
    const log = recorder.export(steps, worldChecksum(world), __BUILD__)
    return formatRunText(log, [
      `rodada ${r.number} (${r.phase}${r.failReason ? `: ${r.failReason}` : ''}) · tick ${steps} · kills ${world.kills} · moedas ${world.coins} · hp ${world.player.hp.toFixed(0)} · escudo ${world.player.shield.toFixed(0)}`,
      `cartas: ${world.deck.length ? world.deck.map((c) => c.id).join(', ') : 'nenhuma'}`,
      `invariantes: ${problems.length ? problems.join(' | ') : 'ok'}`,
      `erros: ${errors.recent.length ? errors.recent.join(' | ') : 'nenhum'}`,
    ])
  }

  async function copyRun() {
    const text = runText()
    if (await copyText(text)) {
      modal.open({ title: strings.runCopied, text, hint: '' })
    } else {
      modal.open({ title: strings.copyRun, hint: strings.runCopyManual, text })
    }
  }

  function startReplay(text: string) {
    try {
      const log = parseRunText(text)
      const runMap = log.map ?? 'testArena'
      if (runMap !== MAP.id) throw new Error(`a run é do mapa ${runMap}, o jogo está no ${MAP.id}`)
      // The logged loadout, not the equipped one: `replayRun` does the same, so the in-game
      // replay and `bun run replay` agree on what the recorded checksum means.
      const charId = runCharacter(log)
      restartRun(
        log.seed,
        false,
        log.day ?? 0,
        runLoadout(log).map(weaponById),
        runDeck(log).map(cardById),
        charId ? (getCharacter(charId) ?? null) : null,
        runDifficulty(log),
        runMods(log),
      )
      // A replayed run must never award XP. Checking `replay` is not enough: `step` clears it the
      // moment playback finishes, and the next exit would then bank the replayed kills (pasting
      // the same run again and again would farm XP). Marking the run banked up front closes that.
      banked = true
      unsaved = true
      replay = { playback: createInputPlayback(log), expected: log.checksum }
      modal.close()
    } catch (e) {
      errors.report(`Run inválida: ${(e as Error).message}`)
    }
  }

  // ---- Dev tools (only ?debug=1) ----
  const perf = createPerfRecorder()
  let perfGodWasOn = false
  const devPanel = DEBUG
    ? createDevPanel(ui, {
        dev: (cmd) => input.requestDev(cmd),
        setSpeed: (s) => {
          speed = s
        },
        setBot: (on) => {
          botOn = on
        },
        setNight: (night) => renderer.setNightOverride(night),
        setRain: (rain) => renderer.setRainOverride(rain),
        startPerfTest: () => {
          // Full horde + bot + god, measured for 30 s at normal speed.
          perfGodWasOn = world.debugGod
          speed = 1
          botOn = true
          const r = world.round
          const start = r.phase === 'active' ? '' : `round:${Math.max(1, r.number + 1)};`
          input.requestDev(`${start}god:1;heal;spawn:${world.spawnDef.maxAlive}`)
          perf.start(30)
        },
        copyRun: () => copyRun(),
        pasteRun: () =>
          modal.open({
            title: 'Colar run',
            hint: 'Cole o texto da run e toque em Reproduzir.',
            editable: true,
            actionLabel: 'Reproduzir',
            onAction: startReplay,
          }),
      })
    : null
  const debug = DEBUG ? createDebugOverlay(ui) : null

  // ---- Simulation step ----
  const step = (dt: number) => {
    // The run is over (and so is its replay): only the zombies go on, outside the log.
    if (world.round.phase === 'failed' && !replay) {
      finishedRun ??= runText()
      updateAftermath(world, dt)
      input.consumeCommands()
      return
    }
    const state = input.state
    if (replay) {
      replay.playback.read(steps, state)
    } else if (botOn) {
      // The bot drives movement/aim, but commands from the UI (dev panel, buttons) still go through.
      const ui = {
        dev: state.dev,
        buy: state.buyItem,
        use: state.useItem,
        up: state.upgradeWeapon,
        base: state.base,
      }
      const skip = state.skipIntermission
      const openBox = state.openBox
      const ult = state.ult
      const { ultThrow, ultCancel, aimX, aimZ } = state
      botInput(world, state)
      state.ultThrow = ultThrow
      state.ultCancel = ultCancel
      if (ultThrow >= 0) {
        state.aimX = aimX
        state.aimZ = aimZ
      }
      if (openBox) state.openBox = true
      if (ult) state.ult = true
      if (ui.dev) state.dev = ui.dev
      if (ui.buy) state.buyItem = ui.buy
      if (ui.use) state.useItem = ui.use
      if (ui.up) state.upgradeWeapon = ui.up
      if (ui.base) state.base = ui.base
      if (skip) state.skipIntermission = true
      quantizeInput(state)
    }
    if (!replay && (options.autoReload?.() ?? true) && needsReload(world)) state.reload = true
    recorder.record(steps, state)
    stepWorld(world, state, dt)
    steps++
    input.consumeCommands()

    if (DEBUG && steps % INVARIANT_EVERY === 0) {
      for (const p of checkInvariants(world)) errors.report(`Invariante: ${p}`)
    }
    if (replay && steps >= replay.playback.ticks) {
      const ok = worldChecksum(world) === replay.expected
      replay = null
      modal.open({
        title: ok ? 'Replay terminou: estado igual ✔' : 'Replay terminou: estado DIFERENTE',
        hint: ok
          ? 'A partida foi reproduzida exatamente.'
          : 'O checksum não bate: possível bug de não-determinismo.',
        text: runText(),
      })
    }
  }

  // ---- Frame loop ----
  const sample: FrameSample = {
    frameMs: 0,
    simMs: 0,
    renderMs: 0,
    drawCalls: 0,
    triangles: 0,
    zombies: 0,
  }
  let last = performance.now()
  let lastTopUp = 0

  let raf = 0
  const frame = (now: number) => {
    if (!active) return
    const frameDt = Math.min(0.25, (now - last) / 1000)
    last = now

    const simStart = performance.now()
    if (!pause.paused && !modalBlocks()) {
      const wanted = world.round.phase === 'failed' ? 1 : (activeUlt(world)?.timeScale ?? 1)
      slow += (wanted - slow) * Math.min(1, frameDt * SLOW_EASE)
      input.poll(world.player.x, world.player.z)
      advanceClock(clock, frameDt * speed * slow, step)
      keepRecord()
      watchEnd(now)
    } else input.endUltAim('cancel')
    const simEnd = performance.now()

    turretPreview.active = turretBar.isOpen
    renderer.setTurretPlacement(turretPreview)
    const alpha = pause.paused ? 1 : clock.alpha
    renderer.render(world, alpha, slow)
    const renderEnd = performance.now()
    const pl = world.player
    playerTag.update(
      world,
      pl.prevX + (pl.x - pl.prevX) * alpha,
      pl.prevZ + (pl.z - pl.prevZ) * alpha,
    )

    hud.update(world, now)
    shop.update(world)
    turretBar.update(world)
    hideOverlay.update(world)
    ultOverlay.update(world)

    sample.frameMs = frameDt * 1000
    sample.simMs = simEnd - simStart
    sample.renderMs = renderEnd - simEnd
    renderer.stats(sample)
    sample.zombies = world.activeEnemies

    if (perf.running) {
      // Keep the horde full while measuring.
      const horde = world.spawnDef.maxAlive
      if (now - lastTopUp > 1000 && world.activeEnemies < horde - 5) {
        input.requestDev(`spawn:${horde - world.activeEnemies}`)
        lastTopUp = now
      }
      const result = perf.sample(now, sample)
      if (result) {
        botOn = false
        if (!perfGodWasOn) input.requestDev('god:0')
        modal.open({
          title: result.ok ? 'Desempenho OK ✔' : 'Desempenho abaixo da meta',
          hint: 'Meta do Milestone 1: 60 fps com ~100 zumbis. Copie e mande no chat.',
          text: formatPerfResult(result),
        })
        void copyText(formatPerfResult(result))
      }
    }

    devPanel?.update(world, {
      speed,
      bot: botOn,
      perfRemaining: perf.remaining,
      replay: replay ? `Reproduzindo run... ${steps}/${replay.playback.ticks}` : '',
    })
    debug?.frame(
      now,
      world,
      sample,
      [speed !== 1 ? `speed ${speed}x` : '', botOn ? 'BOT' : '', replay ? 'REPLAY' : '']
        .filter(Boolean)
        .join('  '),
    )

    raf = requestAnimationFrame(frame)
  }

  /** The paste-run modal pauses the game while open (typing should not move the player). */
  function modalBlocks(): boolean {
    return document.querySelector('.modal.open textarea:not([readonly])') !== null
  }

  window.addEventListener('resize', renderer.resize, { signal })

  // ---- Console helpers (debug only). Everything goes through the sim, so runs replay. ----
  if (DEBUG) {
    ;(window as unknown as { __game: unknown }).__game = {
      world,
      input,
      /** Runs `n` fixed steps right now, ignoring real time (and pause). */
      advance(n: number) {
        input.poll(world.player.x, world.player.z)
        for (let i = 0; i < n; i++) step(FIXED_DT)
        renderer.render(world, 1)
        hud.update(world, performance.now())
        shop.update(world)
      },
      /** Any dev command, e.g. 'coins:500;god:1' (see src/systems/dev.ts). */
      dev: (cmd: string) => input.requestDev(cmd),
      startRound: (n: number) => input.requestDev(`round:${n}`),
      addCoins: (n: number) => input.requestDev(`coins:${n}`),
      setGod: (on: boolean) => input.requestDev(on ? 'god:1' : 'god:0'),
      skip: () => input.requestSkip(),
      setSpeed: (s: number) => {
        speed = s
      },
      setBot: (on: boolean) => {
        botOn = on
      },
      runText,
      checkInvariants: () => checkInvariants(world),
    }
  }

  return {
    startRun() {
      restartRun()
      pause.resume()
      if (shop.isOpen) shop.close()
      if (turretBar.isOpen) turretBar.close()
      modal.close()
      canvas.style.display = ''
      ui.hidden = false
      renderer.resize()
      input.consumeCommands()
      active = true
      last = performance.now()
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(frame)
    },
    suspend() {
      // Leaving to the lobby ends the run, so its kills become weapon XP here too.
      bankRun()
      summary.hide()
      active = false
      cancelAnimationFrame(raf)
      pause.resume()
      if (shop.isOpen) shop.close()
      if (turretBar.isOpen) turretBar.close()
      modal.close()
      canvas.style.display = 'none'
      ui.hidden = true
    },
    pauseIfActive() {
      if (active) pause.pause()
    },
    info() {
      const m = renderer.info()
      return { geometries: m.geometries, textures: m.textures }
    },
    dispose() {
      this.suspend()
      listeners.abort()
      input.dispose()
      renderer.dispose()
    },
  }
}
