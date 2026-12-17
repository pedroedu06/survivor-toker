import { startBase } from './data/maps'
import { isDebugEnabled } from './dev/debug'
import { createGame, type Game } from './game'
import { selectedCharacter, setUnlockAllCharacters } from './meta/character'
import { equippedDeck } from './meta/deck'
import { equippedLoadout } from './meta/loadout'
import { selectedSetup } from './meta/matchSetup'
import { createMetaStore, indexedDbBackend } from './meta/save'
import { equippedModsFor, setUnlockAllMods } from './meta/weaponModsOwned'
import { addWeaponXp } from './meta/weaponXp'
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
 * - "Voltar ao lobby" (mission failed): the run is suspended and the lobby is rebuilt.
 * The lobby never touches the simulation or the input state.
 */
const canvas = document.querySelector<HTMLCanvasElement>('#game')
const ui = document.querySelector<HTMLElement>('#ui')
const lobbyRoot = document.querySelector<HTMLElement>('#lobby')
if (!canvas || !ui || !lobbyRoot) throw new Error('Missing #game, #ui or #lobby')
canvas.style.display = 'none'

const MAP = startBase
const store = createMetaStore(indexedDbBackend())

// ---- Asset cache (shared by the lobby and the run) ----
let charactersLoading: Promise<CharacterAssets | null> | null = null
let mapAssets: MapAssets | null | undefined
const progressListeners = new Set<(fraction: number) => void>()
const progress = createProgress((f) => {
  for (const fn of progressListeners) fn(f)
})
progress.expect([...CHARACTER_URLS, ...mapUrls(MAP.id)])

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

const loadMap = async () => {
  if (mapAssets !== undefined) return mapAssets
  mapAssets = await loadMapAssets(MAP.id, progress.file).catch((e: unknown) => {
    console.error('Map models failed to load', e)
    return null
  })
  for (const u of mapUrls(MAP.id)) progress.done(u)
  return mapAssets
}

// ---- Lobby ----
let game: Game | null = null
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
    const [c, assets] = await Promise.all([loadCharacters(), loadMap()])
    screen.set(1)
    if (!game) {
      const gameUi = el('div', 'game-ui', ui as HTMLElement)
      game = createGame({
        canvas: canvas as HTMLCanvasElement,
        ui: gameUi,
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
