import { difficulties, type MenuMapId, type ModeId, menuMaps, modes } from '../../data/modes'
import { type MatchSetup, selectedSetup, selectSetup } from '../../meta/matchSetup'
import type { MetaStore } from '../../meta/save'
import { button, el } from '../dom'
import { haptics } from '../haptics'
import forestUrl from '../maps/forest.jpg?url'
import snowUrl from '../maps/snow.jpg?url'
import { strings } from '../strings'
import { type LobbyIcon, lobbyIcons } from './icons'

const t = () => strings.modeSelect

const MODE_ICON: Record<ModeId, LobbyIcon> = { story: 'story', rush: 'rush', infinity: 'infinity' }

/** Top-down picture of each map that exists. */
const MAP_PICTURE: Partial<Record<MenuMapId, string>> = { forest: forestUrl, snow: snowUrl }

export type ModeSelect = {
  readonly isOpen: boolean
  open(): void
  close(): void
}

/**
 * Full-screen "Modo de jogo" screen (DESIGN.md, Lobby): modes on the left, maps on top, the
 * difficulty below with SELECIONAR on its right. SELECIONAR saves the setup and goes back to
 * the lobby; back / Esc leave without saving.
 */
export function createModeSelect(
  parent: HTMLElement,
  store: MetaStore,
  callbacks: { toast(text: string): void; onSelect(setup: MatchSetup): void },
): ModeSelect {
  const overlay = el('div', 'msel', parent)
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', t().title)
  overlay.tabIndex = -1

  const header = el('div', 'chars-header', overlay)
  const back = button('chars-back', header, '', () => close())
  back.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 3 6.5 12l9 9 2.8-2.8L12.1 12l6.2-6.2z"/></svg>'
  back.setAttribute('aria-label', strings.close)
  back.dataset.key = 'Esc'
  el('h2', 'chars-title', header).textContent = t().title

  const body = el('div', 'msel-body', overlay)

  // Draft: what the screen shows; saved only by SELECIONAR.
  let draft: MatchSetup = selectedSetup(store)
  const locked = () => callbacks.toast(t().comingSoon)

  // ---- Modes (left column) ----
  const modeCol = el('div', 'msel-modes', body)
  const modeTiles = modes.map((m) => {
    const tile = button('msel-mode', modeCol, '', () => {
      if (!m.available) return locked()
      haptics.tick()
      draft = { ...draft, mode: m.id }
      sync()
    })
    tile.classList.toggle('locked', !m.available)
    el('span', 'msel-mode-icon', tile).innerHTML = lobbyIcons[MODE_ICON[m.id]]
    el('span', 'msel-mode-name', tile).textContent = m.name
    if (!m.available) el('span', 'msel-lock', tile).innerHTML = lobbyIcons.lock
    return { id: m.id, tile }
  })

  const main = el('div', 'msel-main', body)

  // ---- Maps (top) ----
  el('h3', 'msel-label', main).textContent = t().maps
  const mapRow = el('div', 'msel-maps', main)
  const mapCards = menuMaps.map((m) => {
    const card = button('msel-map', mapRow, '', () => {
      if (!m.available) return locked()
      haptics.tick()
      draft = { ...draft, map: m.id }
      sync()
    })
    card.classList.toggle('locked', !m.available)
    const pic = el('span', 'msel-map-pic', card)
    const url = MAP_PICTURE[m.id]
    if (m.available && url) {
      const img = el('img', 'msel-map-img', pic)
      img.src = url
      img.alt = ''
      img.draggable = false
    } else {
      pic.innerHTML = lobbyIcons.lock
    }
    el('span', 'msel-map-name', card).textContent = m.name
    card.setAttribute('aria-label', m.available ? m.name : `${t().lockedMap}, ${t().comingSoon}`)
    return { id: m.id, card }
  })

  // ---- Difficulty (bottom) + SELECIONAR ----
  el('h3', 'msel-label', main).textContent = t().difficulty
  const bottom = el('div', 'msel-bottom', main)
  const diffRow = el('div', 'msel-diffs', bottom)
  const diffButtons = difficulties.map((d) => {
    const b = button(`msel-diff msel-diff--${d.id}`, diffRow, d.name, () => {
      haptics.tick()
      draft = { ...draft, difficulty: d.id }
      sync()
    })
    return { id: d.id, b }
  })
  const select = button('msel-select', bottom, t().select, () => {
    if (!selectSetup(store, draft)) return locked()
    haptics.tick()
    callbacks.onSelect(draft)
    close()
  })
  select.dataset.key = 'Enter'

  function sync() {
    for (const m of modeTiles) mark(m.tile, m.id === draft.mode)
    for (const m of mapCards) mark(m.card, m.id === draft.map)
    for (const d of diffButtons) mark(d.b, d.id === draft.difficulty)
  }

  function mark(node: HTMLElement, on: boolean) {
    node.classList.toggle('selected', on)
    node.setAttribute('aria-pressed', on ? 'true' : 'false')
  }

  let isOpen = false
  let returnFocus: HTMLElement | null = null

  function onKeyDown(e: KeyboardEvent) {
    e.stopImmediatePropagation()
    if (e.key === 'Escape' && !e.repeat) {
      e.preventDefault()
      close()
    } else if (e.key === 'Enter' && !e.repeat && document.activeElement === overlay) {
      e.preventDefault()
      select.click()
    } else if (e.key === 'Tab') {
      const order = [...overlay.querySelectorAll<HTMLElement>('button')]
      const first = order[0]
      const last = order[order.length - 1]
      const active = document.activeElement
      if (!first || !last) return
      if (!overlay.contains(active) || active === overlay || (e.shiftKey && active === first)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  function open() {
    if (isOpen) return
    isOpen = true
    draft = selectedSetup(store)
    sync()
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    overlay.classList.add('open')
    window.addEventListener('keydown', onKeyDown, true)
    overlay.focus({ preventScroll: true })
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    overlay.classList.remove('open')
    window.removeEventListener('keydown', onKeyDown, true)
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  return {
    get isOpen() {
      return isOpen
    },
    open,
    close,
  }
}
