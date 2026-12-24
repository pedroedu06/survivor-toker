import { type MapDef, maps, startBase } from './data/maps'
import { getMenuMap } from './data/modes'
import { isDebugEnabled } from './dev/debug'
import { createGame, type Game } from './game'
import { selectedCharacter, setUnlockAllCharacters } from './meta/character'
import { equippedDeck, setUnlockAllCards } from './meta/deck'
import { equippedLoadout } from './meta/loadout'
import { selectedSetup } from './meta/matchSetup'
import { bestRound, recordRound } from './meta/records'
import { queueCrate } from './meta/runCrate'
import { createMetaStore, indexedDbBackend } from './meta/save'
import { equippedModsFor, setUnlockAllMods } from './meta/weaponModsOwned'
import { setUnlockAllWeapons } from './meta/weaponsOwned'
import { addWeaponXp, weaponXp } from './meta/weaponXp'
import { CHARACTER_URLS, type CharacterAssets, loadCharacterAssets } from './render/characters'
import { createProgress } from './render/loadProgress'
import { loadMapAssets, type MapAssets, mapUrls } from './render/mapAssets'
import { el } from './ui/dom'
import { createLobby } from './ui/lobby/lobby'
import { installLandscapeGuard } from './ui/orientation'
import { strings } from './ui/strings'

/**
 * App shell: the lobby first, then the run (see "Lobby" in agents/DESIGN.md).
 * - Boot: the lobby shows at once; the character models load in the background and the soldier
 *   appears when they arrive.
 * - JOGAR: loading screen with real progress (map + models; cached after the first time), the
 *   lobby's 3D scene is disposed, the run starts through the existing flow (`game.ts`).
 * - "Voltar ao lobby" (end-of-run summary): the run is suspended and the lobby is rebuilt.
 * The lobby never touches the simulation or the input state.
 */
const gameCanvas = document.querySelector<HTMLCanvasElement>('#game')
const ui = document.querySelector<HTMLElement>('#ui')
const lobbyRoot = document.querySelector<HTMLElement>('#lobby')
if (!gameCanvas || !ui || !lobbyRoot) throw new Error('Missing #game, #ui or #lobby')
gameCanvas.style.display = 'none'
/** The run's canvas. Replaced by a fresh one when the game is rebuilt for another map. */
let canvas: HTMLCanvasElement = gameCanvas

const store = createMetaStore(indexedDbBackend())
/** The map picked on the mode screen (the Forest while a map is not made). */
const pickedMap = (): MapDef => maps[getMenuMap(selectedSetup(store).map).mapId ?? ''] ?? startBase

// ---- Asset cache (shared by the lobby and the run) ----
let charactersLoading: Promise<CharacterAssets | null> | null = null
/** Loaded maps by id (null = failed to load). */
const mapAssets = new Map<string, MapAssets | null>()
const progressListeners = new Set<(fraction: number) => void>()
const progress = createProgress((f) => {
  for (const fn of progressListeners) fn(f)
})
progress.expect(CHARACTER_URLS)

const loadCharacters = () => {
  charactersLoading ??= loadCharacterAssets(progress.file)
    .then((c) => {
      for (const u of CHARACTER_URLS) progress.done(u)
      return c
    })
    .catch((e: unknown) => {
      console.error('Character models failed to load', e)
      for (const u of CHARACTER_URLS) progress.done(u)
      return null
    })
  return charactersLoading
}

const loadMap = async (map: MapDef) => {
  const cached = mapAssets.get(map.id)
  if (cached !== undefined) return cached
  progress.expect(mapUrls(map.id))
  const assets = await loadMapAssets(map.id, progress.file).catch((e: unknown) => {
    console.error('Map models failed to load', e)
    return null
  })
  for (const u of mapUrls(map.id)) progress.done(u)
  mapAssets.set(map.id, assets)
  return assets
}

// ---- Lobby ----
let game: Game | null = null
/** The map the current `game` plays, and its UI root. */
let gameMap = ''
let gameUi: HTMLElement | null = null
let starting = false

/** Dev ally bots for the next runs (picked in the lobby with ?debug=1; not saved). */
let devBots = 0
const lobby = createLobby(lobbyRoot, {
  store,
  onPlay: () => void play(),
  devBots: isDebugEnabled()
    ? {
        get: () => devBots,
        set: (n) => {
          devBots = n
        },
      }
    : undefined,
})

async function play() {
  if (starting) return
  starting = true
  const screen = createLoadingScreen()
  const listener = (f: number) => screen.set(f)
  progressListeners.add(listener)
  try {
    const map = pickedMap()
    const [c, assets] = await Promise.all([loadCharacters(), loadMap(map)])
    screen.set(1)
    // Another map was picked: a game plays one map, so build a new one (fresh canvas too).
    if (game && gameMap !== map.id) {
      game.dispose()
      gameUi?.remove()
      game = null
      const fresh = canvas.cloneNode(false) as HTMLCanvasElement
      canvas.replaceWith(fresh)
      canvas = fresh
    }
    if (!game) {
      gameUi = el('div', 'game-ui', ui as HTMLElement)
      gameMap = map.id
      game = createGame({
        canvas,
        ui: gameUi,
        map,
        assets,
        characters: c,
        onBackToLobby: () => backToLobby(),
        // Read at every run start, so changing the Arsenal between runs takes effect.
        loadout: () => equippedLoadout(store),
        deck: () => equippedDeck(store),
        character: () => selectedCharacter(store),
        difficulty: () => selectedSetup(store).difficulty,
        mods: () => equippedModsFor(store, equippedLoadout(store)),
        bots: () => devBots,
        addXp: (id, amount) => addWeaponXp(store, id, amount),
        saveCrate: (difficulty, round, kills, gems) =>
          queueCrate(store, difficulty, round, kills, Date.now(), gems),
        weaponXp: (id) => weaponXp(store, id),
        bestRound: (difficulty) => bestRound(store, difficulty),
        saveRound: (difficulty, round) => recordRound(store, difficulty, round),
      })
    }
    lobby.hide() // disposes the lobby's 3D scene
    game.startRun()
  } finally {
    progressListeners.delete(listener)
    screen.remove()
    starting = false
  }
}

function backToLobby() {
  game?.suspend()
  lobby.show()
}

/** Placeholder loading screen (final design later): lobby background, text, real progress bar. */
function createLoadingScreen() {
  const root = el('div', 'lobby-loading', document.body)
  root.setAttribute('role', 'progressbar')
  el('div', 'lobby-loading-text', root).textContent = strings.lobby.loading
  const bar = el('div', 'lobby-loading-bar', root)
  el('div', 'lobby-loading-fill', bar)
  return {
    set(fraction: number) {
      const f = Math.max(0, Math.min(1, fraction))
      bar.style.setProperty('--p', f.toFixed(3))
      root.setAttribute('aria-valuenow', String(Math.round(f * 100)))
    },
    remove() {
      root.remove()
    },
  }
}

installLandscapeGuard(document.body, () => game?.pauseIfActive())

setUnlockAllCharacters(isDebugEnabled())
setUnlockAllMods(isDebugEnabled())
setUnlockAllWeapons(isDebugEnabled())
setUnlockAllCards(isDebugEnabled())
await store.load()
lobby.show()
void loadCharacters().then((c) => lobby.setCharacters(c))

// ---- Debug: memory of both renderers (lobby ↔ run must not leak) ----
if (isDebugEnabled()) {
  ;(window as unknown as { __app: unknown }).__app = {
    lobby: () => lobby.debug(),
    oneShot: (name: string) => lobby.playOneShot(name),
    game: () => game?.info() ?? null,
    play: () => play(),
    backToLobby: () => backToLobby(),
    store,
  }
}
