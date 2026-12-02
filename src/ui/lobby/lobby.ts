import { DEFAULT_MODE_ID, getMode, type ModeId, modes } from '../../data/modes'
import { MAX_PLAYER_NAME_LENGTH, sanitizePlayerName } from '../../meta/save'
import { el } from '../dom'
import { strings } from '../strings'
import { createLobbyIcon, type LobbyIconName } from './icons'

export type LobbyState = {
  playerName: string
  walletCoins: number
  selectedMode?: ModeId
}

export type LobbyCallbacks = {
  onChangeName(name: string): void
  onSelectMode?(mode: ModeId): void
  onPlay(mode: ModeId): void
}

export type LobbyView = {
  setWalletCoins(coins: number): void
  setPlayerName(name: string): void
  destroy(): void
}

const MODE_ICON: Record<ModeId, LobbyIconName> = {
  story: 'modeStory',
  rush: 'modeRush',
  infinity: 'modeInfinity',
}

/**
 * Lobby 1.0 UI (mobile-first landscape, inspired by Brawl Stars layout proportions & density):
 * - Left column: editable player name, Loja, Personagens, Arsenal.
 * - Center: open window over the 3D Trooper + platform, flanked by two disabled "+" buttons.
 * - Right column: top bar (walletCoins, online friends 0, settings), stacked Amigos / Ranking /
 *   Chat buttons, mode selector button, and the large yellow JOGAR button at bottom right.
 */
export function createLobby(
  parent: HTMLElement,
  initial: LobbyState,
  callbacks: LobbyCallbacks,
): LobbyView {
  let playerName = sanitizePlayerName(initial.playerName)
  let selectedMode: ModeId = initial.selectedMode ?? DEFAULT_MODE_ID
  let toastTimer: ReturnType<typeof setTimeout> | null = null

  const root = el('div', 'lobby', parent)

  // ---- Toast feedback for placeholders ("Em construção" / "Em breve") ----
  const toast = el('div', 'lobby-toast', root)
  toast.setAttribute('role', 'status')
  toast.setAttribute('aria-live', 'polite')
  toast.hidden = true

  const showToast = (message: string) => {
    toast.textContent = message
    toast.hidden = false
    toast.classList.remove('show')
    void toast.offsetWidth
    toast.classList.add('show')
    if (toastTimer !== null) clearTimeout(toastTimer)
    toastTimer = setTimeout(() => {
      toast.classList.remove('show')
      toast.hidden = true
      toastTimer = null
    }, 2200)
  }
  toast.addEventListener('click', () => {
    if (toastTimer !== null) {
      clearTimeout(toastTimer)
      toastTimer = null
    }
    toast.classList.remove('show')
    toast.hidden = true
  })

  const makeColumnButton = (
    container: HTMLElement,
    icon: LobbyIconName,
    label: string,
    onClick: () => void,
  ): HTMLButtonElement => {
    const b = el('button', 'lobby-btn lobby-col-btn', container)
    b.type = 'button'
    b.setAttribute('aria-label', label)
    b.appendChild(createLobbyIcon(icon, 'lobby-icon lobby-col-icon'))
    const span = el('span', 'lobby-col-label', b)
    span.textContent = label
    b.addEventListener('click', onClick)
    return b
  }

  // ---- Left column ----
  const left = el('aside', 'lobby-col lobby-left', root)

  // 1. Player name (tap to type inline, max 16 chars, default "Jogador")
  const nameWrap = el('div', 'lobby-name-wrap', left)
  const nameBtn = el('button', 'lobby-btn lobby-name-btn', nameWrap)
  nameBtn.type = 'button'
  nameBtn.setAttribute('aria-label', strings.lobby.editName)
  const nameText = el('span', 'lobby-name-text', nameBtn)
  nameText.textContent = playerName
  nameBtn.appendChild(createLobbyIcon('edit', 'lobby-icon lobby-name-edit-icon'))

  const nameInput = el('input', 'lobby-name-input', nameWrap)
  nameInput.type = 'text'
  nameInput.maxLength = MAX_PLAYER_NAME_LENGTH
  nameInput.autocomplete = 'off'
  nameInput.spellcheck = false
  nameInput.setAttribute('aria-label', strings.lobby.editName)
  nameInput.hidden = true

  let editingName = false
  const startEditingName = () => {
    if (editingName) return
    editingName = true
    nameBtn.hidden = true
    nameInput.hidden = false
    nameInput.value = playerName
    nameInput.focus()
    nameInput.select()
  }
  const finishEditingName = (commit: boolean) => {
    if (!editingName) return
    editingName = false
    if (commit) {
      const next = sanitizePlayerName(nameInput.value)
      playerName = next
      nameText.textContent = next
      callbacks.onChangeName(next)
    }
    nameInput.hidden = true
    nameBtn.hidden = false
  }
  nameBtn.addEventListener('click', startEditingName)
  nameInput.addEventListener('blur', () => finishEditingName(true))
  nameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault()
      finishEditingName(true)
    } else if (e.key === 'Escape') {
      e.preventDefault()
      finishEditingName(false)
    }
  })

  // 2–4. Loja, Personagens, Arsenal (placeholders -> "Em construção")
  const leftStack = el('div', 'lobby-stack lobby-left-stack', left)
  makeColumnButton(leftStack, 'shop', strings.lobby.shop, () =>
    showToast(`${strings.lobby.shop} — ${strings.underConstruction}`),
  )
  makeColumnButton(leftStack, 'characters', strings.lobby.characters, () =>
    showToast(`${strings.lobby.characters} — ${strings.underConstruction}`),
  )
  makeColumnButton(leftStack, 'arsenal', strings.lobby.arsenal, () =>
    showToast(`${strings.lobby.arsenal} — ${strings.underConstruction}`),
  )

  // ---- Center: open area for the 3D Trooper + flanking disabled "+" buttons ----
  const center = el('div', 'lobby-center', root)
  const makePartyButton = (modifier: string) => {
    const b = el('button', `lobby-party-btn ${modifier}`, center)
    b.type = 'button'
    b.setAttribute('aria-disabled', 'true')
    b.setAttribute('aria-label', `${strings.lobby.partyInvite} (${strings.comingSoon})`)
    b.appendChild(createLobbyIcon('plus', 'lobby-icon lobby-party-icon'))
    b.addEventListener('click', () => showToast(strings.comingSoon))
    return b
  }
  makePartyButton('lobby-party-btn--left')
  makePartyButton('lobby-party-btn--right')

  // ---- Right column ----
  const right = el('aside', 'lobby-col lobby-right', root)

  // Top row: persistent walletCoins, online friends (0), settings gear
  const topRight = el('div', 'lobby-top-right', right)

  const coinsPill = el('div', 'lobby-stat-pill lobby-stat-pill--coins', topRight)
  coinsPill.setAttribute('aria-label', strings.lobby.walletCoins)
  coinsPill.appendChild(createLobbyIcon('coin', 'lobby-icon lobby-stat-icon'))
  const coinsValue = el('span', 'lobby-stat-value', coinsPill)
  coinsValue.textContent = String(initial.walletCoins)

  const onlineBtn = el('button', 'lobby-btn lobby-stat-pill lobby-stat-pill--friends', topRight)
  onlineBtn.type = 'button'
  onlineBtn.setAttribute('aria-label', `${strings.lobby.onlineFriends}: 0`)
  onlineBtn.appendChild(createLobbyIcon('friends', 'lobby-icon lobby-stat-icon'))
  const onlineCount = el('span', 'lobby-stat-value', onlineBtn)
  onlineCount.textContent = '0'
  onlineBtn.addEventListener('click', () => showToast(strings.comingSoon))

  const settingsBtn = el('button', 'lobby-btn lobby-gear-btn', topRight)
  settingsBtn.type = 'button'
  settingsBtn.setAttribute('aria-label', strings.lobby.settings)
  settingsBtn.appendChild(createLobbyIcon('settings', 'lobby-icon lobby-gear-icon'))
  settingsBtn.addEventListener('click', () =>
    showToast(`${strings.lobby.settings} — ${strings.underConstruction}`),
  )

  // Stacked equal-width right-aligned buttons: Amigos, Ranking, Chat
  const rightStack = el('div', 'lobby-stack lobby-right-stack', right)
  makeColumnButton(rightStack, 'friends', strings.lobby.friends, () =>
    showToast(`${strings.lobby.friends} — ${strings.underConstruction}`),
  )
  makeColumnButton(rightStack, 'ranking', strings.lobby.ranking, () =>
    showToast(`${strings.lobby.ranking} — ${strings.underConstruction}`),
  )
  makeColumnButton(rightStack, 'chat', strings.lobby.chat, () =>
    showToast(`${strings.lobby.chat} — ${strings.underConstruction}`),
  )

  // Bottom-right group: mode selector + big yellow JOGAR button
  const rightBottom = el('div', 'lobby-right-bottom', right)

  const modeBtn = el('button', 'lobby-btn lobby-mode-btn', rightBottom)
  modeBtn.type = 'button'
  modeBtn.setAttribute('aria-label', strings.lobby.selectMode)
  const modeIconHost = el('span', 'lobby-mode-icon-host', modeBtn)
  const modeNameLabel = el('span', 'lobby-mode-name', modeBtn)
  modeBtn.appendChild(createLobbyIcon('chevron', 'lobby-icon lobby-mode-chevron'))

  const playBtn = el('button', 'lobby-play-btn', rightBottom)
  playBtn.type = 'button'
  playBtn.textContent = strings.lobby.play
  playBtn.addEventListener('click', () => callbacks.onPlay(selectedMode))

  // ---- Mode list modal ----
  const modeOverlay = el('div', 'lobby-modes-overlay', root)
  modeOverlay.hidden = true
  const modeCard = el('div', 'lobby-modes-card', modeOverlay)
  const modeHeader = el('div', 'lobby-modes-header', modeCard)
  const modeTitle = el('h2', 'lobby-modes-title', modeHeader)
  modeTitle.textContent = strings.lobby.selectMode
  const modeClose = el('button', 'lobby-btn lobby-modes-close', modeHeader)
  modeClose.type = 'button'
  modeClose.textContent = '✕'
  modeClose.setAttribute('aria-label', strings.close)

  const modeList = el('div', 'lobby-modes-list', modeCard)
  const modeItems = new Map<ModeId, HTMLButtonElement>()

  const closeModes = () => {
    modeOverlay.hidden = true
  }
  const openModes = () => {
    modeOverlay.hidden = false
  }
  modeBtn.addEventListener('click', openModes)
  modeClose.addEventListener('click', closeModes)
  modeOverlay.addEventListener('click', (e) => {
    if (e.target === modeOverlay) closeModes()
  })

  const refreshModeUI = () => {
    const def = getMode(selectedMode)
    const copy = strings.lobby.modes[def.id]
    modeIconHost.textContent = ''
    modeIconHost.appendChild(createLobbyIcon(MODE_ICON[def.id], 'lobby-icon lobby-mode-icon'))
    modeNameLabel.textContent = copy?.name ?? def.name
    for (const [id, item] of modeItems) {
      item.classList.toggle('selected', id === selectedMode)
      item.setAttribute('aria-pressed', String(id === selectedMode))
    }
  }

  for (const m of modes) {
    const copy = strings.lobby.modes[m.id]
    const item = el(
      'button',
      `lobby-mode-option${m.available ? '' : ' lobby-mode-option--locked'}`,
      modeList,
    )
    item.type = 'button'
    if (!m.available) item.setAttribute('aria-disabled', 'true')
    item.appendChild(createLobbyIcon(MODE_ICON[m.id], 'lobby-icon lobby-mode-option-icon'))
    const info = el('div', 'lobby-mode-option-info', item)
    el('div', 'lobby-mode-option-name', info).textContent = copy?.name ?? m.name
    if (copy?.subtitle) {
      el('div', 'lobby-mode-option-sub', info).textContent = copy.subtitle
    }
    const badge = el('div', 'lobby-mode-option-badge', item)
    if (m.available) {
      badge.textContent = strings.lobby.selected
    } else {
      badge.appendChild(createLobbyIcon('lock', 'lobby-icon lobby-mode-lock-icon'))
      el('span', '', badge).textContent = strings.comingSoon
    }
    item.addEventListener('click', () => {
      if (!m.available) {
        showToast(`${copy?.name ?? m.name} — ${strings.comingSoon}`)
        return
      }
      selectedMode = m.id
      callbacks.onSelectMode?.(m.id)
      refreshModeUI()
      closeModes()
    })
    modeItems.set(m.id, item)
  }
  refreshModeUI()

  const onKeyDown = (e: KeyboardEvent) => {
    if (e.key === 'Escape' && !modeOverlay.hidden) {
      e.preventDefault()
      closeModes()
    }
  }
  window.addEventListener('keydown', onKeyDown)

  return {
    setWalletCoins(coins) {
      coinsValue.textContent = String(coins)
    },
    setPlayerName(name) {
      playerName = sanitizePlayerName(name)
      nameText.textContent = playerName
      if (editingName) nameInput.value = playerName
    },
    destroy() {
      if (toastTimer !== null) {
        clearTimeout(toastTimer)
        toastTimer = null
      }
      window.removeEventListener('keydown', onKeyDown)
      root.remove()
    },
  }
}
