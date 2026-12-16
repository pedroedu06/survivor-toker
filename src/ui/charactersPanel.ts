import {
  CHARACTER_STAT_MAX,
  CHARACTERS,
  type CharacterDef,
  type CharacterId,
  type CharacterModel,
} from '../data/characters'
import {
  ownsCharacter,
  selectCharacter,
  selectedCharacter,
  unlockCharacter,
} from '../meta/character'
import type { MetaStore } from '../meta/save'
import { walletCoins, walletGems } from '../meta/wallet'
import { type CharacterPortraits, renderCharacterPortraits } from '../render/characterPortraits'
import { type CharacterShowcase, createCharacterShowcase } from '../render/characterShowcase'
import type { CharacterAssets } from '../render/characters'
import { currencyIcon } from './currency'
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
const STAT_SEGMENTS = 5

/** Simple round head shown until the 3D portrait is rendered (or if WebGL fails). */
const HEAD_FALLBACK =
  '<svg class="chars-fallback" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="46" r="28"/><path d="M24 92c4-18 14-26 26-26s22 8 26 26z"/></svg>'

const LOCK_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10.5" width="14" height="10.5" rx="2" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="2.2" fill="none"/></svg>'

const HEART_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 21.35 10.55 20C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54z"/></svg>'

const SPEED_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 2 4 13.5h6.5L9.5 22 20 10.5h-6.5z"/></svg>'

const STAR_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 2.5 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3l-5.9 3.2 1.2-6.5-4.8-4.6 6.6-.9z"/></svg>'

type PortraitSlot = {
  node: HTMLElement
  kind: CharacterModel | 'locked'
}

type CardEntry = {
  def: CharacterDef
  card: HTMLButtonElement
  tag: HTMLSpanElement
  lock: HTMLSpanElement
}

/**
 * Lobby Personagens tab, full screen over the lobby: square character cards with head-only
 * portraits rendered from the real 3D models (`render/characterPortraits.ts`), plus a full-screen
 * Character Detail view with a live 3D showcase (`render/characterShowcase.ts`), stats and special.
 */
export function createCharactersPanel(
  parent: HTMLElement,
  store: MetaStore,
  /** Called after an unlock spends coins (the lobby refreshes its wallet pills). */
  onWalletChange: () => void = () => {},
  /** Called after the selected character changes (the lobby swaps its 3D character). */
  onSelect: () => void = () => {},
): CharactersPanel {
  const overlay = el('div', 'chars', parent)
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', t().title)
  overlay.tabIndex = -1

  // ---- Header: back + title ----
  const header = el('div', 'chars-header', overlay)
  const back = button('chars-back', header, '', () => {
    if (detailChar) closeDetail()
    else close()
  })
  back.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 3 6.5 12l9 9 2.8-2.8L12.1 12l6.2-6.2z"/></svg>'
  back.setAttribute('aria-label', strings.close)
  back.dataset.key = t().keys.close
  const titleEl = el('h2', 'chars-title', header)
  titleEl.textContent = t().title

  // ---- Wallet (coins unlock characters; gems shown like the other lobby screens) ----
  const wallet = el('div', 'chars-wallet', header)
  const coinsPill = el('div', 'chars-balance', wallet)
  coinsPill.setAttribute('aria-label', strings.arsenal.walletCoins)
  currencyIcon(coinsPill, 'coin')
  const coinsValue = el('span', 'chars-balance-value', coinsPill)
  const gemsPill = el('div', 'chars-balance chars-balance--gems', wallet)
  gemsPill.setAttribute('aria-label', strings.arsenal.walletGems)
  currencyIcon(gemsPill, 'gem')
  const gemsValue = el('span', 'chars-balance-value', gemsPill)

  function syncWallet() {
    setText(coinsValue, String(walletCoins(store)))
    setText(gemsValue, String(walletGems(store)))
  }

  // ---- Body: grid + detail ----
  const body = el('div', 'chars-body', overlay)
  const grid = el('div', 'chars-grid', body)

  // ---- Detail view (hidden while browsing the grid) ----
  const detail = el('div', 'chars-detail', body)
  detail.hidden = true

  // Left column: name, role, description, select button
  const infoCol = el('div', 'chars-info', detail)
  const detailName = el('h3', 'chars-detail-name', infoCol)
  const detailRole = el('div', 'chars-detail-role', infoCol)
  const detailDesc = el('p', 'chars-detail-desc', infoCol)
  const selectBtn = button('chars-select', infoCol, '', () => {
    if (!detailChar) return
    if (!ownsCharacter(store, detailChar.id)) {
      tryUnlock(detailChar)
      return
    }
    if (selectedCharacter(store) === detailChar.id) return
    if (selectCharacter(store, detailChar.id)) {
      haptics.tick()
      syncSelection()
      onSelect()
    }
  })
  /** True after the first tap on DESBLOQUEAR; the second tap pays. */
  let unlockArmed = false

  // Center column: 3D showcase (or portrait fallback)
  const stage = el('div', 'chars-stage', detail)

  // Right column: stats + special
  const statsCol = el('div', 'chars-stats', detail)
  const statsBox = el('div', 'chars-stats-box', statsCol)
  el('div', 'chars-stats-heading', statsBox).textContent = t().stats

  function makeStatRow(iconSvg: string, label: string, colorClass: string) {
    const row = el('div', `chars-stat ${colorClass}`, statsBox)
    const icon = el('span', 'chars-stat-icon', row)
    icon.innerHTML = iconSvg
    const content = el('div', 'chars-stat-content', row)
    const top = el('div', 'chars-stat-top', content)
    el('span', 'chars-stat-label', top).textContent = label
    const value = el('span', 'chars-stat-value', top)
    const bar = el('div', 'chars-stat-bar', content)
    const segs: HTMLSpanElement[] = []
    for (let i = 0; i < STAT_SEGMENTS; i++) {
      segs.push(el('span', 'chars-stat-seg', bar))
    }
    return { value, segs }
  }

  const hpRow = makeStatRow(HEART_ICON, t().hp, 'chars-stat--hp')
  const speedRow = makeStatRow(SPEED_ICON, t().speed, 'chars-stat--speed')

  const specialBox = el('div', 'chars-special', statsCol)
  const specialHead = el('div', 'chars-special-head', specialBox)
  const specialIcon = el('span', 'chars-special-icon', specialHead)
  specialIcon.innerHTML = STAR_ICON
  el('span', 'chars-special-heading', specialHead).textContent = t().special
  const specialName = el('div', 'chars-special-name', specialBox)
  const specialDesc = el('p', 'chars-special-desc', specialBox)

  // ---- Grid cards ----
  const slots: PortraitSlot[] = []
  const cardEntries: CardEntry[] = []
  let assets: CharacterAssets | null = null
  const portraits: CharacterPortraits = { byModel: {}, locked: null }
  let hasOpened = false
  let rendering = false
  let needsRetry = false
  let detailChar: CharacterDef | null = null
  let detailReturnCard: HTMLButtonElement | null = null
  let showcase: CharacterShowcase | null = null

  function paint(slot: PortraitSlot) {
    const url = (slot.kind === 'locked' ? portraits.locked : portraits.byModel[slot.kind]) ?? null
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

  function paintStageFallback() {
    if (showcase || !detailChar) return
    const url = portraits.byModel[detailChar.model] ?? null
    if (url) {
      const existing = stage.querySelector('img')
      if (existing) {
        if (existing.getAttribute('src') !== url) existing.src = url
        return
      }
      const pic = document.createElement('img')
      pic.className = 'chars-stage-fallback'
      pic.alt = ''
      pic.draggable = false
      pic.src = url
      stage.replaceChildren(pic)
    } else {
      stage.innerHTML = HEAD_FALLBACK
    }
  }

  function mountShowcase() {
    if (showcase || !detailChar) return
    if (assets) {
      stage.replaceChildren()
      try {
        showcase = createCharacterShowcase(stage, assets, detailChar.id)
        return
      } catch (e) {
        console.warn('Character showcase could not be created', e)
        showcase = null
      }
    }
    paintStageFallback()
  }

  function disposeShowcase() {
    if (!showcase) return
    showcase.dispose()
    showcase = null
  }

  function syncSelectButton() {
    if (!detailChar) return
    const owned = ownsCharacter(store, detailChar.id)
    const isSel = owned && selectedCharacter(store) === detailChar.id
    selectBtn.classList.toggle('done', isSel)
    selectBtn.classList.toggle('unlock', !owned)
    selectBtn.classList.toggle('armed', !owned && unlockArmed)
    selectBtn.setAttribute('aria-disabled', isSel ? 'true' : 'false')
    if (owned) {
      selectBtn.replaceChildren()
      setText(selectBtn, isSel ? t().selectedBtn : t().select)
      selectBtn.removeAttribute('aria-label')
      return
    }
    selectBtn.replaceChildren()
    el('span', 'chars-select-label', selectBtn).textContent = unlockArmed
      ? t().confirmUnlock
      : t().unlock
    const price = el('span', 'chars-select-price', selectBtn)
    currencyIcon(price, 'coin')
    el('span', '', price).textContent = String(detailChar.unlockPrice)
    selectBtn.setAttribute('aria-label', t().priceLabel(detailChar.name, detailChar.unlockPrice))
  }

  function tryUnlock(def: CharacterDef) {
    if (!unlockArmed) {
      unlockArmed = true
      syncSelectButton()
      showToast(t().confirmUnlockToast(def.unlockPrice))
      return
    }
    unlockArmed = false
    const result = unlockCharacter(store, def.id)
    if (result === 'ok') {
      selectCharacter(store, def.id)
      syncWallet()
      onWalletChange()
      showToast(t().unlocked(def.name))
    } else if (result === 'insufficient') {
      showToast(t().notEnoughCoins)
    } else if (result === 'unavailable') {
      showToast(t().comingSoon)
    }
    syncSelection()
  }

  function syncGridSelection() {
    const sel: CharacterId = selectedCharacter(store)
    for (const entry of cardEntries) {
      const { def, card, tag, lock } = entry
      const owned = def.available && ownsCharacter(store, def.id)
      const isSelected = owned && def.id === sel
      const isLocked = !owned
      card.classList.toggle('selected', isSelected)
      card.classList.toggle('locked', isLocked)
      tag.hidden = !isSelected
      lock.hidden = !isLocked
      const label = isSelected
        ? `${def.name}, ${t().selected}`
        : isLocked
          ? `${def.name}, ${t().locked}`
          : def.name
      card.setAttribute('aria-label', label)
    }
  }

  function syncSelection() {
    syncGridSelection()
    syncSelectButton()
  }

  function setStat(row: { value: HTMLElement; segs: HTMLSpanElement[] }, val: number, max: number) {
    setText(row.value, String(val))
    const filled = Math.min(STAT_SEGMENTS, Math.max(0, Math.round((val / max) * STAT_SEGMENTS)))
    for (let i = 0; i < row.segs.length; i++) {
      row.segs[i]?.classList.toggle('filled', i < filled)
    }
  }

  function openDetail(def: CharacterDef, sourceCard: HTMLButtonElement) {
    haptics.tick()
    detailChar = def
    detailReturnCard = sourceCard
    grid.hidden = true
    detail.hidden = false
    overlay.classList.add('in-detail')
    setText(titleEl, def.name)
    setText(detailName, def.name)
    setText(detailRole, def.role)
    setText(detailDesc, def.description)
    setStat(hpRow, def.playerDef.maxHp, CHARACTER_STAT_MAX.maxHp)
    setStat(speedRow, def.playerDef.speed, CHARACTER_STAT_MAX.speed)
    if (def.special) {
      specialBox.hidden = false
      setText(specialName, def.special.name)
      setText(specialDesc, def.special.description)
    } else {
      specialBox.hidden = true
    }
    unlockArmed = false
    syncSelectButton()
    disposeShowcase()
    mountShowcase()
    selectBtn.focus({ preventScroll: true })
  }

  function closeDetail(restoreFocus = true) {
    if (!detailChar) return
    detailChar = null
    disposeShowcase()
    stage.replaceChildren()
    detail.hidden = true
    grid.hidden = false
    overlay.classList.remove('in-detail')
    setText(titleEl, t().title)
    const target = detailReturnCard
    detailReturnCard = null
    if (restoreFocus && target?.isConnected) target.focus({ preventScroll: true })
  }

  for (const c of CHARACTERS) {
    // The price only shows after a tap: the detail screen (DESBLOQUEAR + price), or a toast for
    // the "???" placeholders, which have no content yet.
    const card = button('chars-card', grid, '', () => {
      if (!c.available) {
        showToast(t().comingSoonPrice(c.unlockPrice))
      } else {
        openDetail(c, card)
      }
    })

    const portrait = el('span', 'chars-portrait', card)
    const slot: PortraitSlot = { node: portrait, kind: c.available ? c.model : 'locked' }
    slots.push(slot)
    paint(slot)

    const tag = el('span', 'chars-tag', card)
    tag.textContent = t().selected
    tag.hidden = true

    const lock = el('span', 'chars-lock', card)
    lock.innerHTML = LOCK_ICON
    el('span', 'chars-name', card).textContent = c.name
    cardEntries.push({ def: c, card, tag, lock })
  }
  syncGridSelection()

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

  /** True while a loaded model still has no portrait. */
  const missingPortraits = () =>
    [...(assets?.players.keys() ?? [])].some((m) => !portraits.byModel[m])

  /** Renders portraits lazily on first open, and retries once if the models arrive later. */
  function ensurePortraits() {
    if (rendering) {
      if (missingPortraits()) needsRetry = true
      return
    }
    if (portraits.locked && !missingPortraits()) return
    if (!assets && portraits.locked) return
    rendering = true
    needsRetry = false
    renderCharacterPortraits(assets?.players ?? null)
      .then((result) => {
        rendering = false
        Object.assign(portraits.byModel, result.byModel)
        if (result.locked) portraits.locked = result.locked
        for (const s of slots) paint(s)
        if (detailChar && !showcase) paintStageFallback()
        if (needsRetry && missingPortraits()) ensurePortraits()
      })
      .catch((e: unknown) => {
        rendering = false
        console.warn('Character portraits could not be rendered', e)
      })
  }

  // ---- Keyboard: Esc backs out of detail then closes; arrows in grid; Tab stays inside ----
  const cards = () => [...grid.querySelectorAll<HTMLElement>('.chars-card')]
  const focusables = (): HTMLElement[] => (detailChar ? [back, selectBtn] : [back, ...cards()])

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
      if (!e.repeat) {
        if (detailChar) closeDetail()
        else close()
      }
      return
    }
    if (
      !detailChar &&
      (key === 'ArrowLeft' ||
        key === 'ArrowRight' ||
        key === 'ArrowUp' ||
        key === 'ArrowDown' ||
        key === 'Home' ||
        key === 'End')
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
    syncGridSelection()
    syncWallet()
    overlay.classList.add('open')
    ensurePortraits()
    window.addEventListener('keydown', onKeyDown, true)
    overlay.focus({ preventScroll: true })
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    closeDetail(false)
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
      if (hasOpened && missingPortraits()) ensurePortraits()
      if (isOpen && detailChar && !showcase && assets) mountShowcase()
    },
  }
}
