import { worldChecksum } from './core/checksum'
import {
  createInputPlayback,
  createInputRecorder,
  formatRunText,
  type InputPlayback,
  parseRunText,
  quantizeInput,
} from './core/inputLog'
import { checkInvariants } from './core/invariants'
import { advanceClock, createFixedClock, FIXED_DT } from './core/loop'
import { stepWorld } from './core/step'
import { createWorld, resetWorld, setBoxDay, type World } from './core/world'
import { dayIndex } from './data/box'
import { type Side, startBase } from './data/maps'
import { DEFAULT_MODE_ID, type ModeId } from './data/modes'
import { botInput } from './dev/bot'
import { createDebugOverlay, isDebugEnabled } from './dev/debug'
import { createDevPanel } from './dev/devPanel'
import { createErrorLog } from './dev/errors'
import { createPerfRecorder, type FrameSample, formatPerfResult } from './dev/perfTest'
import { type SaveData, sanitizePlayerName } from './meta/save'
import { loadSave, persistSave } from './meta/storage'
import {
  type CharacterAssets,
  type CharacterTemplate,
  loadCharacterAssets,
  loadPlayerTemplate,
} from './render/characters'
import { createLobbyScene, LOBBY_WEAPON_ID, type LobbyScene } from './render/lobbyScene'
import { loadMapAssets, type MapAssets } from './render/mapAssets'
import { createGameRenderer, createSharedRenderer, type GameRenderer } from './render/scene'
import type { TurretPlacement } from './render/turretsView'
import { loadWeaponTemplate, type WeaponTemplate } from './render/weapons'
import { effectiveFireRate } from './systems/weaponStats'
import { el } from './ui/dom'
import { createHideOverlay } from './ui/hideOverlay'
import { installHotkeys } from './ui/hotkeys'
import { createHud, POTIONS } from './ui/hud'
import { createInputSource, type InputSource } from './ui/input'
import { createLoadingScreen } from './ui/loadingScreen'
import { createLobby, type LobbyView } from './ui/lobby/lobby'
import { copyText, createTextModal } from './ui/modal'
import { installLandscapeGuard } from './ui/orientation'
import { createPauseMenu, type PauseMenu } from './ui/pause'
import { createPlayerTag } from './ui/playerTag'
import { createShopPanel } from './ui/shop'
import { strings } from './ui/strings'
import { createTurretPlacement } from './ui/turretPlacement'

type Screen = 'lobby' | 'loading' | 'match'

type MatchSession = {
  world: World
  renderer: GameRenderer
  input: InputSource
  pause: PauseMenu
  restartRun(seed?: number, keepAutoFire?: boolean, day?: number): void
  activate(): void
  deactivate(): void
  frame(now: number): void
  advance(n: number): void
  dev(cmd: string): void
  setSpeed(s: number): void
  setBot(on: boolean): void
  runText(): string
}

const canvas = document.querySelector<HTMLCanvasElement>('#game')
const ui = document.querySelector<HTMLElement>('#ui')
if (!canvas || !ui) throw new Error('Missing #game canvas or #ui root')

/** Outside core/, so Math.random is fine here. The seed is what a replay records. */
const newSeed = () => (Math.random() * 2 ** 32) >>> 0
const DEBUG = isDebugEnabled()
/** How often (in steps) the debug build checks the invariants. */
const INVARIANT_EVERY = 30

/** The map being played ("Forest" in the final game). Map selection comes later. */
const MAP = startBase

/** Today's daily Mystery Box pool (UTC day). Fixed for a run; a replay uses its own day. */
const today = () => dayIndex(Date.now())

// Single shared WebGLRenderer across lobby and match (avoids context limits and leaks).
const webgl = createSharedRenderer(canvas)
const gameUi = el('div', 'game-ui', ui)
gameUi.hidden = true
const loadingScreen = createLoadingScreen(ui)

let screen: Screen = 'loading'
let rafId = 0
let selectedMode: ModeId = DEFAULT_MODE_ID
let save: SaveData
let playerTemplate: CharacterTemplate | null = null
let lobbyWeaponTemplate: WeaponTemplate | null = null
let lobbyScene: LobbyScene | null = null
let lobbyView: LobbyView | null = null
let lastLobbyMs = performance.now()
let match: MatchSession | null = null

const lobbyDebugEl = DEBUG ? el('div', 'debug-overlay debug-overlay--lobby', ui) : null
if (lobbyDebugEl) lobbyDebugEl.hidden = true

const updateLobbyDebug = () => {
  if (!lobbyDebugEl || !lobbyScene) return
  const m = lobbyScene.metrics
  const mem = webgl.info.memory
  lobbyDebugEl.textContent =
    `LOBBY  char H=${m.characterHeight.toFixed(3)}m W=${m.characterWidth.toFixed(3)}m` +
    `  plat D=${m.platformDiameter.toFixed(3)}m H=${m.platformHeight.toFixed(3)}m` +
    `${m.usedIdleFallback ? '  IDLE_FALLBACK' : ''}\n` +
    `mem geo=${mem.geometries} tex=${mem.textures}`
}

installLandscapeGuard(ui, () => {
  if (screen === 'match') match?.pause.pause()
})

const cancelLoop = () => {
  if (rafId !== 0) {
    cancelAnimationFrame(rafId)
    rafId = 0
  }
}

/** The paste-run modal pauses the game while open (typing should not move the player). */
function modalBlocks(): boolean {
  return document.querySelector('.modal.open textarea:not([readonly])') !== null
}

// ---- Match session (created lazily on the first JOGAR press, reused cleanly via resetWorld) ----
function createMatchSession(
  assets: MapAssets | null,
  characters: CharacterAssets | null,
): MatchSession {
  const world = createWorld({ seed: newSeed(), map: MAP, boxDay: today() })
  // Spawn markers ("portals") stay visible while testing; remove for the final game.
  const renderer = createGameRenderer(canvas as HTMLCanvasElement, world, {
    renderer: webgl,
    showSpawnMarkers: true,
    assets,
    characters,
  })
  const nearest = { x: 0, z: 0 }
  const input = createInputSource(gameUi, renderer.screenToGround, {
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
  })
  const recorder = createInputRecorder(world.seed, MAP.id)
  recorder.day = world.boxDay
  const clock = createFixedClock()

  // ---- Run state outside the sim (real time, tools) ----
  let steps = 0
  let speed = 1
  let botOn = false
  let replay: { playback: InputPlayback; expected: string } | null = null

  function restartRun(seed = newSeed(), keepAutoFire = true, day = today()) {
    // Auto-fire choice lasts for the session (settings will store it later): a new run starts
    // with AUTO on, so switch it off again on the first step if the player had it off.
    const manual = keepAutoFire && !world.player.autoFire
    shop.close()
    turretBar.close()
    pause.resume()
    modal.close()
    setBoxDay(world, day)
    resetWorld(world, seed)
    recorder.day = day
    input.consumeCommands()
    if (manual) input.requestToggleAutoFire()
    recorder.reset(seed)
    clock.accumulator = 0
    clock.alpha = 0
    clock.tick = 0
    steps = 0
    replay = null
    errors.clear()
  }

  // ---- UI ----
  const hud = createHud(gameUi, {
    onSkip: () => input.requestSkip(),
    onPlayAgain: () => restartRun(),
    onBackToLobby: () => enterLobby(),
    onOpenShop: () => shop.open(),
    onUseItem: (id) => input.requestUse(id),
    onReload: () => input.requestReload(),
    onToggleAutoFire: () => input.requestToggleAutoFire(),
    onSwitchWeapon: (slot) => input.requestSwitchWeapon(slot),
    onOpenBox: () => input.requestOpenBox(),
  })
  const shop = createShopPanel(gameUi, {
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
  const turretBar = createTurretPlacement(gameUi, {
    onSelect: (side: Side | null) => {
      turretPreview.selected = side
    },
    onConfirm: (side) => input.requestBase(`turret:${side}`),
    onCancel: () => shop.open(),
  })
  const hideOverlay = createHideOverlay(gameUi)
  // Health/shield over the head and ammo under the feet (follows the player on screen).
  const playerTag = createPlayerTag(gameUi, renderer.worldToScreen)
  const modal = createTextModal(gameUi, strings.close)
  const pause = createPauseMenu(
    gameUi,
    { onRestart: () => restartRun(), onCopyRun: () => copyRun() },
    () => screen === 'match' && world.round.phase !== 'failed',
  )
  const errors = createErrorLog(gameUi, DEBUG, () => copyRun())

  installHotkeys({
    enabled: () => screen === 'match' && !pause.paused && !modalBlocks(),
    toggleShop: () => {
      if (shop.isOpen) shop.close()
      else if (world.round.phase === 'intermission') shop.open()
    },
    skip: () => input.requestSkip(),
    reload: () => input.requestReload(),
    openBox: () => input.requestOpenBox(),
    toggleAutoFire: () => input.requestToggleAutoFire(),
    cycleWeapon: (step) => {
      const n = world.loadout.length
      input.requestSwitchWeapon((((world.player.slot + step) % n) + n) % n)
    },
    usePotion: (i) => {
      const id = POTIONS[i]
      if (id) input.requestUse(id)
    },
  })

  // ---- "Copiar run" ----
  function runText(): string {
    const r = world.round
    const problems = checkInvariants(world)
    const log = recorder.export(steps, worldChecksum(world), __BUILD__)
    return formatRunText(log, [
      `rodada ${r.number} (${r.phase}${r.failReason ? `: ${r.failReason}` : ''}) · tick ${steps} · kills ${world.kills} · moedas ${world.coins} · hp ${world.player.hp.toFixed(0)} · escudo ${world.player.shield.toFixed(0)}`,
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
      restartRun(log.seed, false, log.day ?? 0)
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
    ? createDevPanel(gameUi, {
        dev: (cmd) => input.requestDev(cmd),
        setSpeed: (s) => {
          speed = s
        },
        setBot: (on) => {
          botOn = on
        },
        setNight: (night) => renderer.setNightOverride(night),
        startPerfTest: () => {
          perfGodWasOn = world.debugGod
          speed = 1
          botOn = true
          const r = world.round
          const start = r.phase === 'active' ? '' : `round:${Math.max(1, r.number + 1)};`
          input.requestDev(`${start}god:1;heal;spawn:120`)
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
  const debug = DEBUG ? createDebugOverlay(gameUi) : null

  // ---- Simulation step ----
  const step = (dt: number) => {
    const state = input.state
    if (replay) {
      replay.playback.read(steps, state)
    } else if (botOn) {
      const uiCmd = {
        dev: state.dev,
        buy: state.buyItem,
        use: state.useItem,
        up: state.upgradeWeapon,
        base: state.base,
      }
      const skip = state.skipIntermission
      const openBox = state.openBox
      botInput(world, state)
      if (openBox) state.openBox = true
      if (uiCmd.dev) state.dev = uiCmd.dev
      if (uiCmd.buy) state.buyItem = uiCmd.buy
      if (uiCmd.use) state.useItem = uiCmd.use
      if (uiCmd.up) state.upgradeWeapon = uiCmd.up
      if (uiCmd.base) state.base = uiCmd.base
      if (skip) state.skipIntermission = true
      quantizeInput(state)
    }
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

  return {
    world,
    renderer,
    input,
    pause,
    restartRun,
    activate() {
      gameUi.hidden = false
      renderer.activate()
      last = performance.now()
      clock.accumulator = 0
      clock.alpha = 0
    },
    deactivate() {
      shop.close()
      turretBar.close()
      pause.resume()
      modal.close()
      botOn = false
      speed = 1
      replay = null
      gameUi.hidden = true
    },
    frame(now) {
      const frameDt = (now - last) / 1000
      last = now

      const simStart = performance.now()
      if (!pause.paused && !modalBlocks()) {
        input.poll(world.player.x, world.player.z)
        advanceClock(clock, frameDt * speed, step)
      }
      const simEnd = performance.now()

      turretPreview.active = turretBar.isOpen
      renderer.setTurretPlacement(turretPreview)
      const alpha = pause.paused ? 1 : clock.alpha
      renderer.render(world, alpha)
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

      sample.frameMs = frameDt * 1000
      sample.simMs = simEnd - simStart
      sample.renderMs = renderEnd - simEnd
      renderer.stats(sample)
      sample.zombies = world.activeEnemies

      if (perf.running) {
        if (now - lastTopUp > 1000 && world.activeEnemies < 110) {
          input.requestDev(`spawn:${120 - world.activeEnemies}`)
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
        [
          `mem geo=${webgl.info.memory.geometries} tex=${webgl.info.memory.textures}`,
          speed !== 1 ? `speed ${speed}x` : '',
          botOn ? 'BOT' : '',
          replay ? 'REPLAY' : '',
        ]
          .filter(Boolean)
          .join('  '),
      )
    },
    advance(n) {
      input.poll(world.player.x, world.player.z)
      for (let i = 0; i < n; i++) step(FIXED_DT)
      renderer.render(world, 1)
      hud.update(world, performance.now())
      shop.update(world)
    },
    dev(cmd) {
      input.requestDev(cmd)
    },
    setSpeed(s) {
      speed = s
    },
    setBot(on) {
      botOn = on
    },
    runText,
  }
}

// ---- Lobby <-> Match transitions ----
function lobbyLoop(now: number) {
  if (screen !== 'lobby') return
  const dt = (now - lastLobbyMs) / 1000
  lastLobbyMs = now
  lobbyScene?.render(dt)
  updateLobbyDebug()
  rafId = requestAnimationFrame(lobbyLoop)
}

function matchLoop(now: number) {
  if (screen !== 'match' || !match) return
  match.frame(now)
  rafId = requestAnimationFrame(matchLoop)
}

function leaveLobby() {
  cancelLoop()
  lobbyScene?.dispose()
  lobbyScene = null
  lobbyView?.destroy()
  lobbyView = null
  if (lobbyDebugEl) lobbyDebugEl.hidden = true
}

function enterLobby() {
  cancelLoop()
  match?.deactivate()
  loadingScreen.hide()
  leaveLobby()

  screen = 'lobby'
  if (playerTemplate) {
    lobbyScene = createLobbyScene(
      webgl,
      canvas as HTMLCanvasElement,
      playerTemplate,
      lobbyWeaponTemplate,
    )
    if (lobbyDebugEl) lobbyDebugEl.hidden = false
  }
  lobbyView = createLobby(
    ui as HTMLElement,
    {
      playerName: save.playerName,
      walletCoins: save.walletCoins,
      selectedMode,
    },
    {
      onChangeName(nextName) {
        const clean = sanitizePlayerName(nextName)
        save = { ...save, playerName: clean }
        void persistSave(save)
      },
      onSelectMode(mode) {
        selectedMode = mode
      },
      onPlay(mode) {
        selectedMode = mode
        void startMatch()
      },
    },
  )
  lastLobbyMs = performance.now()
  rafId = requestAnimationFrame(lobbyLoop)
}

async function startMatch() {
  if (screen !== 'lobby') return
  leaveLobby()
  screen = 'loading'
  loadingScreen.show()

  if (!match) {
    let mapProgress = 0
    let charsProgress = 0
    const emit = () => loadingScreen.setProgress(mapProgress * 0.55 + charsProgress * 0.45)

    const [assets, characters] = await Promise.all([
      loadMapAssets(MAP.id, (f) => {
        mapProgress = f
        emit()
      }).catch((e: unknown) => {
        console.error('Map models failed to load', e)
        mapProgress = 1
        emit()
        return null
      }),
      loadCharacterAssets((f) => {
        charsProgress = f
        emit()
      }).catch((e: unknown) => {
        console.error('Character models failed to load', e)
        charsProgress = 1
        emit()
        return null
      }),
    ])
    loadingScreen.setProgress(1)
    match = createMatchSession(assets, characters)
  } else {
    loadingScreen.setProgress(1)
    match.restartRun(newSeed(), true, today())
  }

  // Let the 100% progress bar paint one frame before switching to the match.
  await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
  if (screen !== 'loading') return

  loadingScreen.hide()
  screen = 'match'
  match.activate()
  rafId = requestAnimationFrame(matchLoop)
}

window.addEventListener('resize', () => {
  if (screen === 'lobby') lobbyScene?.resize()
  else if (screen === 'match') match?.renderer.resize()
})

// ---- Console helpers (debug only). Everything goes through the sim, so runs replay. ----
if (DEBUG) {
  ;(window as unknown as { __game: unknown }).__game = {
    get screen() {
      return screen
    },
    get world() {
      return match?.world ?? null
    },
    get input() {
      return match?.input ?? null
    },
    lobbyMetrics: () => lobbyScene?.metrics ?? null,
    rendererInfo: () => ({
      geometries: webgl.info.memory.geometries,
      textures: webgl.info.memory.textures,
      programs: webgl.info.programs?.length ?? 0,
    }),
    enterLobby: () => enterLobby(),
    startMatch: () => startMatch(),
    advance: (n: number) => match?.advance(n),
    dev: (cmd: string) => match?.dev(cmd),
    startRound: (n: number) => match?.dev(`round:${n}`),
    addCoins: (n: number) => match?.dev(`coins:${n}`),
    setGod: (on: boolean) => match?.dev(on ? 'god:1' : 'god:0'),
    skip: () => match?.input.requestSkip(),
    setSpeed: (s: number) => match?.setSpeed(s),
    setBot: (on: boolean) => match?.setBot(on),
    runText: () => match?.runText() ?? '',
    checkInvariants: () => (match ? checkInvariants(match.world) : []),
  }
}

// ---- Boot: load persistent save + lightweight lobby models (Trooper + lobby weapon), then open Lobby ----
loadingScreen.show()
let bootTrooper = 0
let bootWeapon = 0
const emitBoot = () => loadingScreen.setProgress(bootTrooper * 0.7 + bootWeapon * 0.3)

const [loadedSave, loadedTrooper, loadedLobbyWeapon] = await Promise.all([
  loadSave(),
  loadPlayerTemplate((f) => {
    bootTrooper = f
    emitBoot()
  }).catch((e: unknown) => {
    console.error('Trooper model failed to load', e)
    bootTrooper = 1
    emitBoot()
    return null
  }),
  loadWeaponTemplate(LOBBY_WEAPON_ID, (f) => {
    bootWeapon = f
    emitBoot()
  }).catch((e: unknown) => {
    console.error('Lobby weapon model failed to load', e)
    bootWeapon = 1
    emitBoot()
    return null
  }),
])

save = loadedSave
playerTemplate = loadedTrooper
lobbyWeaponTemplate = loadedLobbyWeapon
loadingScreen.setProgress(1)
enterLobby()
