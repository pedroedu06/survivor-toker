import { CHARACTERS, DEFAULT_CHARACTER } from '../data/characters'
import { type CharacterPortraits, renderCharacterPortraits } from '../render/characterPortraits'
import type { CharacterAssets } from '../render/characters'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { strings } from './strings'

export type CharactersPanel = {
  readonly isOpen: boolean
  open(): void
  close(): void
  setCharacters(c: CharacterAssets | null): void
}

const t = () => strings.characters

/** How long the "Em breve" toast stays visible (ms). */
const TOAST_MS = 1400

/** Simple round head shown until the 3D portrait is rendered (or if WebGL fails). */
const HEAD_FALLBACK =
  '<svg class="chars-fallback" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="46" r="28"/><path d="M24 92c4-18 14-26 26-26s22 8 26 26z"/></svg>'

const LOCK_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10.5" rx="2" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>'

type PortraitSlot = {
  node: HTMLElement
  kind: 'soldier' | 'locked'
}

/**
 * Lobby Personagens tab, full screen over the lobby: square character cards with head-only
 * portraits rendered from the real 3D models (`render/characterPortraits.ts`).
 * Currently only Soldado is available (selected by default); the 5 locked slots show "Em breve".
 */
export function createCharactersPanel(parent: HTMLElement): CharactersPanel {
  const overlay = el('div', 'chars', parent)
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', t().title)
  overlay.tabIndex = -1

  // ---- Header: back + title ----
  const header = el('div', 'chars-header', overlay)
  const back = button('chars-back', header, '', () => close())
  back.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 3 6.5 12l9 9 2.8-2.8L12.1 12l6.2-6.2z"/></svg>'
  back.setAttribute('aria-label', strings.close)
  back.dataset.key = t().keys.close
  el('h2', 'chars-title', header).textContent = t().title

  // ---- Body: grid of square character cards ----
  const body = el('div', 'chars-body', overlay)
  const grid = el('div', 'chars-grid', body)

  const slots: PortraitSlot[] = []
  let assets: CharacterAssets | null = null
  const portraits: CharacterPortraits = { soldier: null, locked: null }
  let hasOpened = false
  let rendering = false
  let needsRetry = false

  function paint(slot: PortraitSlot) {
    const url = slot.kind === 'soldier' ? portraits.soldier : portraits.locked
    if (url) {
      const existing = slot.node.querySelector('img')
      if (existing) {
        if (existing.getAttribute('src') !== url) existing.src = url
        return
      }
      const pic = document.createElement('img')
      pic.className = 'chars-pic'
      pic.alt = ''
      pic.draggable = false
      pic.src = url
      slot.node.replaceChildren(pic)
    } else if (!slot.node.firstChild) {
      slot.node.innerHTML = HEAD_FALLBACK
    }
  }

  for (const c of CHARACTERS) {
    const isSelected = c.available && c.id === DEFAULT_CHARACTER
    const isLocked = !c.available
    const cls = `chars-card${isSelected ? ' selected' : ''}${isLocked ? ' locked' : ''}`
    const card = button(cls, grid, '', () => {
      if (isLocked) {
        showToast(t().comingSoon)
      } else {
        haptics.tick()
      }
    })
    const stateLabel = isSelected ? t().selected : isLocked ? t().locked : ''
    card.setAttribute('aria-label', stateLabel ? `${c.name}, ${stateLabel}` : c.name)

    const portrait = el('span', 'chars-portrait', card)
    const slot: PortraitSlot = { node: portrait, kind: c.available ? 'soldier' : 'locked' }
    slots.push(slot)
    paint(slot)

    if (isSelected) {
      el('span', 'chars-tag', card).textContent = t().selected
    }
    if (isLocked) {
      const lock = el('span', 'chars-lock', card)
      lock.innerHTML = LOCK_ICON
    }
    el('span', 'chars-name', card).textContent = c.name
  }

  const toastEl = el('div', 'chars-toast', overlay)
  toastEl.setAttribute('role', 'status')
  let toastTimer = 0
  let isOpen = false
  let returnFocus: HTMLElement | null = null

  function showToast(text: string) {
    haptics.tick()
    setText(toastEl, text)
    toastEl.classList.add('show')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), TOAST_MS)
  }

  /** Renders portraits lazily on first open, and retries once if the soldier model arrives later. */
  function ensurePortraits() {
    if (rendering) {
      if (assets?.player && !portraits.soldier) needsRetry = true
      return
    }
    if (portraits.soldier && portraits.locked) return
    if (!assets?.player && portraits.locked) return
    rendering = true
    needsRetry = false
    renderCharacterPortraits(assets?.player ?? null)
      .then((result) => {
        rendering = false
        if (result.soldier) portraits.soldier = result.soldier
        if (result.locked) portraits.locked = result.locked
        for (const s of slots) paint(s)
        if (needsRetry && assets?.player && !portraits.soldier) ensurePortraits()
      })
      .catch((e: unknown) => {
        rendering = false
        console.warn('Character portraits could not be rendered', e)
      })
  }

  // ---- Keyboard: Esc closes, arrows/Home/End move between cards, Tab stays inside ----
  const cards = () => [...overlay.querySelectorAll<HTMLElement>('.chars-card')]
  const focusables = () => [...overlay.querySelectorAll<HTMLElement>('button')]

  function gridCols(list: HTMLElement[]): number {
    const first = list[0]
    if (!first) return 1
    const top = first.getBoundingClientRect().top
    let cols = 1
    for (let i = 1; i < list.length; i++) {
      const item = list[i]
      if (!item || Math.abs(item.getBoundingClientRect().top - top) > 4) break
      cols++
    }
    return cols
  }

  function onKeyDown(e: KeyboardEvent) {
    e.stopImmediatePropagation()
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key
    if (key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) close()
      return
    }
    if (
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'Home' ||
      key === 'End'
    ) {
      e.preventDefault()
      const list = cards()
      if (list.length === 0) return
      const at = list.indexOf(document.activeElement as HTMLElement)
      if (at < 0) {
        list[0]?.focus()
        return
      }
      const last = list.length - 1
      let to = at
      if (key === 'Home') to = 0
      else if (key === 'End') to = last
      else if (key === 'ArrowLeft') to = at - 1
      else if (key === 'ArrowRight') to = at + 1
      else if (key === 'ArrowUp') to = at - gridCols(list)
      else if (key === 'ArrowDown') to = at + gridCols(list)
      list[Math.min(last, Math.max(0, to))]?.focus()
      return
    }
    if (key === 'Tab') {
      const order = focusables()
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
    hasOpened = true
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    overlay.classList.add('open')
    ensurePortraits()
    window.addEventListener('keydown', onKeyDown, true)
    overlay.focus({ preventScroll: true })
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    window.clearTimeout(toastTimer)
    toastEl.classList.remove('show')
    window.removeEventListener('keydown', onKeyDown, true)
    overlay.classList.remove('open')
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  return {
    get isOpen() {
      return isOpen
    },
    open,
    close,
    setCharacters(c) {
      assets = c
      if (hasOpened && assets?.player && !portraits.soldier) ensurePortraits()
    },
  }
}
