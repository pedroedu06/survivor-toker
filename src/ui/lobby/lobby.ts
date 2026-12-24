import { MAX_BOTS } from '../../data/bots'
import { DEFAULT_MODE, getDifficulty, getMode, type ModeId } from '../../data/modes'
import { selectedCharacter } from '../../meta/character'
import { selectedSetup } from '../../meta/matchSetup'
import { PLAYER_NAME_MAX, sanitizePlayerName } from '../../meta/profile'
import { hasPendingCrate, openNextCrate } from '../../meta/runCrate'
import type { MetaStore } from '../../meta/save'
import { walletCoins, walletGems } from '../../meta/wallet'
import type { CharacterAssets } from '../../render/characters'
import { crateModel } from '../../render/crateUrls'
import { createLobbyScene, type FreeArea, type LobbyScene } from '../../render/lobbyScene'
import { createArsenalPanel } from '../arsenal'
import { createCharactersPanel } from '../charactersPanel'
import { createChestOpening, type OpeningBox, type OpeningReward } from '../chestOpening'
import { currencyIcon } from '../currency'
import { el, onTap, setText } from '../dom'
import { haptics } from '../haptics'
import { createStorePanel } from '../storePanel'
import { strings } from '../strings'
import { type LobbyIcon, lobbyIcons } from './icons'
import { createModeSelect } from './modeSelect'

export type LobbyOptions = {
  store: MetaStore
  onPlay(mode: ModeId): void
  /**
   * Debug only (?debug=1): dev ally bots for the next runs (0-3, data/bots.ts). Left out = the
   * picker is not shown.
   */
  devBots?: { get(): number; set(n: number): void } | undefined
}

export type Lobby = {
  /** Shows the lobby and builds its 3D scene. */
  show(): void
  /** Hides it and disposes the 3D scene (nothing of it stays in memory). */
  hide(): void
  /** The character models arrived (boot loads them while the lobby is already up). */
  setCharacters(c: CharacterAssets | null): void
  readonly visible: boolean
  /** Debug: the 3D scene's renderer numbers and the measured character / platform. */
  debug(): unknown
  /** Debug: play a lobby one-shot now. */
  playOneShot(name: string): boolean
}

const MODE_ICON: Record<ModeId, LobbyIcon> = { story: 'story', rush: 'rush', infinity: 'infinity' }

/** How long a placeholder toast stays (ms). */
const TOAST_MS = 1400

/**
 * Lobby 1.0 (see "Lobby" in DESIGN.md), Brawl Stars-like landscape layout:
 * - left column: player name (tap to type), Loja, Personagens, Arsenal;
 * - center: the 3D soldier on its platform (render/lobbyScene.ts) and two "+" party slots;
 * - right: wallet coins, friends online and settings on top; Amigos, Ranking, Chat; the mode
 *   selector and JOGAR (the biggest button) in the thumb corner.
 * Everything that is not built yet shows "Em construção" / "Em breve". UI only: it never
 * touches the simulation or the input state.
 */
export function createLobby(parent: HTMLElement, options: LobbyOptions): Lobby {
  const root = el('div', 'lobby', parent)
  root.hidden = true
  const stage = el('div', 'lobby-stage', root)

  // ---- Left column ----
  const left = el('div', 'lobby-left', root)
  const nameBox = el('label', 'lobby-name', left)
  el('span', 'lobby-name-icon', nameBox).innerHTML = lobbyIcons.profile
  const nameInput = el('input', 'lobby-name-input', nameBox)
  nameInput.type = 'text'
  nameInput.maxLength = PLAYER_NAME_MAX
  nameInput.autocomplete = 'off'
  nameInput.spellcheck = false
  nameInput.enterKeyHint = 'done'
  nameInput.setAttribute('aria-label', strings.lobby.playerName)
  const leftTiles = el('div', 'lobby-tiles', left)
  tile(leftTiles, 'shop', strings.lobby.shop, () => storePanel.open())
  tile(leftTiles, 'characters', strings.lobby.characters, () => charactersPanel.open())
  tile(leftTiles, 'arsenal', strings.lobby.arsenal, () => arsenal.open())

  // ---- Right side ----
  const right = el('div', 'lobby-right', root)
  const top = el('div', 'lobby-top', right)
  const coins = el('div', 'lobby-pill lobby-coins', top)
  coins.setAttribute('aria-label', strings.lobby.walletCoins)
  currencyIcon(coins, 'coin', 'lobby-pill-icon currency-icon')
  const coinsValue = el('span', 'lobby-pill-value', coins)
  const gems = el('div', 'lobby-pill lobby-gems', top)
  gems.setAttribute('aria-label', strings.lobby.walletGems)
  currencyIcon(gems, 'gem', 'lobby-pill-icon currency-icon')
  const gemsValue = el('span', 'lobby-pill-value', gems)
  const friendsOnline = button(top, 'lobby-pill lobby-online', () =>
    toast(strings.lobby.underConstruction),
  )
  friendsOnline.setAttribute('aria-label', strings.lobby.friendsOnline)
  el('span', 'lobby-pill-icon', friendsOnline).innerHTML = lobbyIcons.friends
  el('span', 'lobby-pill-value', friendsOnline).textContent = '0'
  const gear = button(top, 'lobby-icon-btn', () => toast(strings.lobby.underConstruction))
  gear.setAttribute('aria-label', strings.lobby.settings)
  gear.innerHTML = lobbyIcons.settings

  const rightTiles = el('div', 'lobby-tiles lobby-tiles--right', right)
  tile(rightTiles, 'friends', strings.lobby.friends, () => toast(strings.lobby.underConstruction))
  tile(rightTiles, 'ranking', strings.lobby.ranking, () => toast(strings.lobby.underConstruction))
  tile(rightTiles, 'chat', strings.lobby.chat, () => toast(strings.lobby.underConstruction))

  const bottom = el('div', 'lobby-bottom', right)
  let mode: ModeId = DEFAULT_MODE
  const modeButton = button(bottom, 'lobby-mode', () => openModes())
  const modeIcon = el('span', 'lobby-mode-icon', modeButton)
  const modeText = el('span', 'lobby-mode-text', modeButton)
  el('span', 'lobby-mode-caption', modeText).textContent = strings.lobby.mode
  const modeName = el('span', 'lobby-mode-name', modeText)
  el('span', 'lobby-mode-chevron', modeButton).innerHTML = lobbyIcons.chevron
  const play = button(bottom, 'lobby-play', () => {
    haptics.tick()
    options.onPlay(mode)
  })
  el('span', 'lobby-play-icon', play).innerHTML = lobbyIcons.play
  el('span', 'lobby-play-label', play).textContent = strings.lobby.play

  // ---- DEV: ally bots for the next runs (co-op stand-ins to balance the difficulties) ----
  const devBots = options.devBots
  if (devBots) {
    const box = el('div', 'lobby-devbots', root)
    el('span', 'lobby-devbots-label', box).textContent = 'DEV · Bots'
    const minus = button(box, 'lobby-devbots-btn', () => change(-1))
    minus.textContent = '−'
    const value = el('span', 'lobby-devbots-value', box)
    const plus = button(box, 'lobby-devbots-btn', () => change(1))
    plus.textContent = '+'
    minus.setAttribute('aria-label', 'Menos bots')
    plus.setAttribute('aria-label', 'Mais bots')
    const change = (d: number) => {
      devBots.set(Math.max(0, Math.min(MAX_BOTS, devBots.get() + d)))
      showBots()
    }
    const showBots = () => setText(value, String(devBots.get()))
    showBots()
  }

  // ---- Party slots ("+", disabled: future multiplayer) ----
  const plusLeft = button(root, 'lobby-plus', () => toast(strings.lobby.comingSoon))
  const plusRight = button(root, 'lobby-plus', () => toast(strings.lobby.comingSoon))
  for (const b of [plusLeft, plusRight]) {
    b.innerHTML = lobbyIcons.plus
    b.setAttribute('aria-disabled', 'true')
    b.setAttribute('aria-label', strings.lobby.invite)
  }

  // ---- Mode screen (modes, maps, difficulty; full screen over the lobby) ----
  const modeSelect = createModeSelect(root, options.store, {
    toast: (text) => toast(text),
    onSelect: () => showMode(),
  })

  // ---- Arsenal (loadout screen, full screen over the lobby) ----
  const arsenal = createArsenalPanel(root, options.store, () => syncWalletPills())
  // ---- Store (daily skins + Reward Crates, full screen over the lobby) ----
  const storePanel = createStorePanel(root, options.store, () => syncWalletPills())
  // ---- Characters (roster cards, full screen over the lobby) ----
  const charactersPanel = createCharactersPanel(
    root,
    options.store,
    () => syncWalletPills(),
    () => {
      if (!root.hidden) buildScene()
    },
  )

  function syncWalletPills() {
    setText(coinsValue, String(walletCoins(options.store)))
    setText(gemsValue, String(walletGems(options.store)))
  }

  const toastEl = el('div', 'lobby-toast', root)
  let toastTimer = 0

  function toast(text: string) {
    haptics.tick()
    setText(toastEl, text)
    toastEl.classList.add('show')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), TOAST_MS)
  }

  function showMode() {
    const setup = selectedSetup(options.store)
    mode = setup.mode
    const m = getMode(mode)
    modeIcon.innerHTML = lobbyIcons[MODE_ICON[m.id]]
    setText(modeName, `${m.name} · ${getDifficulty(setup.difficulty).name}`)
  }

  function openModes() {
    modeSelect.open()
  }

  function closeModes() {
    modeSelect.close()
  }

  // ---- Name: saved when the field loses focus or on Enter ----
  const commitName = () => {
    const name = sanitizePlayerName(nameInput.value)
    nameInput.value = name
    if (name !== options.store.data.playerName) void options.store.save({ playerName: name })
  }
  nameInput.addEventListener('focus', () => nameInput.select())
  nameInput.addEventListener('blur', commitName)
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') nameInput.blur()
    e.stopPropagation() // typing a name never reaches game shortcuts
  })

  // ---- Crates of finished runs: they open by themselves, one after the other ----
  const opening = createChestOpening(root, () => null)
  // Capture phase, like the other full-screen lobby panels: nothing behind sees the keys.
  const onOpeningKey = (e: KeyboardEvent) => {
    if (!opening.isOpen) return
    e.stopImmediatePropagation()
    opening.handleKey(e)
  }

  function openCrates() {
    const crate = openNextCrate(options.store) // already granted and saved from here on
    if (!crate) {
      window.removeEventListener('keydown', onOpeningKey, true)
      return
    }
    window.addEventListener('keydown', onOpeningKey, true)
    const rewards: OpeningReward[] = [{ kind: 'coins', amount: crate.coins }]
    if (crate.gems > 0) rewards.push({ kind: 'gems', amount: crate.gems })
    rewards.push(...crate.items)
    const box: OpeningBox = {
      model: crateModel(crate.rarity),
      title: strings.summary.crates[crate.rarity],
    }
    if (hasPendingCrate(options.store)) box.lastHint = strings.store.opening.nextCrate
    opening.open(box, rewards, () => {
      syncWalletPills()
      openCrates()
    })
  }

  // ---- 3D scene: created on show, disposed on hide ----
  let characters: CharacterAssets | null = null
  let scene: LobbyScene | null = null
  let raf = 0
  const anchors = { left: { x: 0, y: 0 }, right: { x: 0, y: 0 } }

  const freeArea = (): FreeArea => {
    const host = root.getBoundingClientRect()
    const l = left.getBoundingClientRect()
    const r = rightTiles.getBoundingClientRect()
    const t = top.getBoundingClientRect()
    return {
      left: l.right - host.left,
      right: r.left - host.left,
      top: t.bottom - host.top,
      bottom: host.height,
    }
  }

  const layout = () => {
    if (!scene) return
    scene.resize(freeArea())
    scene.plusAnchors(anchors)
    placePlus(plusLeft, anchors.left)
    placePlus(plusRight, anchors.right)
  }

  const buildScene = () => {
    scene?.dispose()
    scene = createLobbyScene(stage, characters, selectedCharacter(options.store))
    layout()
  }

  const observer = new ResizeObserver(() => layout())
  // Keep the "+" buttons on the character even while the layout settles (fonts, safe area).
  const tick = () => {
    raf = requestAnimationFrame(tick)
    if (!scene) return
    scene.plusAnchors(anchors)
    placePlus(plusLeft, anchors.left)
    placePlus(plusRight, anchors.right)
  }

  return {
    get visible() {
      return !root.hidden
    },
    show() {
      if (!root.hidden) return
      root.hidden = false
      nameInput.value = options.store.data.playerName
      syncWalletPills()
      closeModes()
      showMode()
      buildScene()
      observer.observe(root)
      observer.observe(left)
      observer.observe(right)
      raf = requestAnimationFrame(tick)
      openCrates()
    },
    hide() {
      if (root.hidden) return
      opening.close()
      window.removeEventListener('keydown', onOpeningKey, true)
      if (document.activeElement === nameInput) nameInput.blur()
      arsenal.close() // also drops its key listener
      storePanel.close() // same, and stops its countdown
      charactersPanel.close() // same, drops its key listener
      modeSelect.close() // same
      root.hidden = true
      observer.disconnect()
      cancelAnimationFrame(raf)
      scene?.dispose()
      scene = null
    },
    setCharacters(c) {
      characters = c
      arsenal.setWeaponModels(c?.weapons ?? null)
      charactersPanel.setCharacters(c)
      if (!root.hidden) buildScene()
    },
    playOneShot: (name) => scene?.playOneShot(name) ?? false,
    debug() {
      return { renderer: scene?.info() ?? null, measures: scene?.measures() ?? null }
    },
  }
}

function placePlus(b: HTMLElement, p: { x: number; y: number }) {
  const off = p.x < -100
  b.hidden = off
  if (!off)
    b.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -50%)`
}

function button(parent: HTMLElement, className: string, fn: () => void): HTMLButtonElement {
  const b = el('button', className, parent)
  b.type = 'button'
  onTap(b, fn)
  return b
}

function tile(parent: HTMLElement, icon: LobbyIcon, label: string, fn: () => void) {
  const b = button(parent, 'lobby-tile', fn)
  b.setAttribute('aria-label', label)
  el('span', 'lobby-tile-icon', b).innerHTML = lobbyIcons[icon]
  el('span', 'lobby-tile-label', b).textContent = label
  return b
}
