import {
  type DailySkinOffer,
  dailySkinOffers,
  msUntilRefresh,
  SKIN_RARITIES,
  type SkinRarity,
  STORE_CHESTS,
} from '../data/store'
import type { MetaStore } from '../meta/save'
import { walletCoins, walletGems } from '../meta/wallet'
import { renderStoreThumbs, type StoreThumbs } from '../render/storeThumbs'
import { currencyIcon } from './currency'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { strings } from './strings'

export type StorePanel = {
  readonly isOpen: boolean
  open(): void
  close(): void
}

const t = () => strings.store

/** Shown until the pictures are rendered (or if WebGL fails): a plain silhouette. */
const SKIN_FALLBACK =
  '<svg class="store-fallback" viewBox="0 0 100 140" aria-hidden="true"><circle cx="50" cy="30" r="14"/><path d="M34 48Q50 42 66 48L72 92H28Z"/><path d="M31 50 18 86l8 3 11-29zM69 50l13 36-8 3-11-29z"/><path d="M31 92h38l-4 44H53l-3-34-3 34H35z"/></svg>'
const CHEST_FALLBACK =
  '<svg class="store-fallback" viewBox="0 0 100 80" aria-hidden="true"><path d="M14 36Q14 12 50 12t36 24z"/><rect x="12" y="36" width="76" height="38" rx="3"/></svg>'

/** "05h 12m" (or "12m 08s" in the last hour). */
function formatCountdown(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const two = (n: number) => String(n).padStart(2, '0')
  return h > 0 ? `${two(h)}h ${two(m)}m` : `${two(m)}m ${two(s % 60)}s`
}

type Art = { node: HTMLElement; kind: 'skin' | SkinRarity }

/**
 * Lobby store, full screen, laid out like the user's reference (`images/`): blue background, a
 * strip that scrolls sideways with framed panels, each with a timer tag; the featured legendary
 * skin as a big card beside the daily 3x2 grid; the picture fills each card and a dark strip at
 * the bottom holds the price. A bottom bar split in two halves (Ofertas diárias / Baús) jumps to
 * each section and lights up with the scroll position.
 *
 * Pictures are the real models rendered once to images (`render/storeThumbs.ts`): the trooper
 * silhouette for every skin (a mystery until real skins exist) and the 4 reward chests. Buying is
 * "Em breve". It only reads `data/store.ts` and the wallet: nothing from `core/`.
 */
export function createStorePanel(parent: HTMLElement, store: MetaStore): StorePanel {
  const overlay = el('div', 'store', parent)
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', t().title)
  overlay.tabIndex = -1

  // ---- Top: back, title, wallet ----
  const header = el('div', 'store-header', overlay)
  const back = button('store-back', header, '', () => close())
  back.innerHTML =
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M15.5 3 6.5 12l9 9 2.8-2.8L12.1 12l6.2-6.2z"/></svg>'
  back.setAttribute('aria-label', strings.close)
  back.dataset.key = t().keys.close
  el('h2', 'store-title', header).textContent = t().title
  const wallet = el('div', 'store-wallet', header)
  const balance = el('div', 'store-balance', wallet)
  balance.setAttribute('aria-label', strings.arsenal.walletCoins)
  currencyIcon(balance, 'coin')
  const balanceValue = el('span', 'store-balance-value', balance)
  const gemsBalance = el('div', 'store-balance store-balance--gems', wallet)
  gemsBalance.setAttribute('aria-label', strings.arsenal.walletGems)
  currencyIcon(gemsBalance, 'gem')
  const gemsBalanceValue = el('span', 'store-balance-value', gemsBalance)

  // ---- Builders ----
  const arts: Art[] = []
  const timers: HTMLElement[] = []
  let thumbs: StoreThumbs | null = null

  function tag(panel: HTMLElement, label: string) {
    const node = el('div', 'store-tag', panel)
    timers.push(el('span', 'store-tag-time', node))
    if (label) el('span', 'store-tag-label', node).textContent = label
  }

  function itemCard(parentEl: HTMLElement, rarity: SkinRarity, extra: string): HTMLButtonElement {
    const card = button(`store-item ${extra}`.trim(), parentEl, '', () => soon(card))
    card.style.setProperty('--rc', SKIN_RARITIES[rarity].color)
    card.dataset.rarity = rarity
    return card
  }

  /** Puts the rendered picture (or the fallback silhouette) into an art slot. */
  function paint(a: Art) {
    const url = a.kind === 'skin' ? thumbs?.skin : thumbs?.chests[a.kind]
    if (url) {
      if (a.node.querySelector('img')?.getAttribute('src') === url) return
      const pic = document.createElement('img')
      pic.className = 'store-pic'
      pic.alt = ''
      pic.draggable = false
      pic.src = url
      a.node.replaceChildren(pic)
    } else if (!a.node.firstChild) {
      a.node.innerHTML = a.kind === 'skin' ? SKIN_FALLBACK : CHEST_FALLBACK
    }
  }

  function art(card: HTMLElement, kind: Art['kind']) {
    const a = { node: el('span', 'store-art', card), kind }
    arts.push(a)
    paint(a)
  }

  function priceBar(card: HTMLElement, value: number) {
    const p = el('span', 'store-price', card)
    currencyIcon(p, 'coin')
    el('span', 'store-price-value', p).textContent = String(value)
  }

  function skinCard(parentEl: HTMLElement, o: DailySkinOffer, featured: boolean) {
    const rarity = t().rarities[o.rarity] ?? o.rarity
    const card = itemCard(parentEl, o.rarity, featured ? 'store-item--featured' : '')
    card.setAttribute('aria-label', t().offerLabel(t().mysterySkin, rarity, o.price))
    art(card, 'skin')
    el('span', 'store-rarity', card).textContent = rarity
    el('span', 'store-item-name', card).textContent = t().mysterySkin
    priceBar(card, o.price)
  }

  // ---- Strip ----
  const strip = el('div', 'store-strip', overlay)

  // Daily: featured legendary card + the framed 3x2 panel.
  const daily = el('section', 'store-section', strip)
  daily.setAttribute('aria-label', t().dailyTitle)
  const offers = dailySkinOffers()
  const featuredOffer = offers.find((o) => o.slot < 0)
  if (featuredOffer) {
    const wrap = el('div', 'store-panel store-panel--featured', daily)
    tag(wrap, t().featured)
    skinCard(wrap, featuredOffer, true)
  }
  const dailyPanel = el('div', 'store-panel', daily)
  tag(dailyPanel, '')
  el('h3', 'store-panel-title', dailyPanel).textContent = t().dailyTitle
  const grid = el('div', 'store-grid', dailyPanel)
  for (const o of offers) if (o.slot >= 0) skinCard(grid, o, false)

  // Chests: one framed panel, 2x2.
  const chests = el('section', 'store-section', strip)
  chests.setAttribute('aria-label', t().chestsTitle)
  const chestPanel = el('div', 'store-panel', chests)
  el('h3', 'store-panel-title', chestPanel).textContent = t().chestsTitle
  const chestGrid = el('div', 'store-grid store-grid--chests', chestPanel)
  for (const c of STORE_CHESTS) {
    const name = t().chests[c.id] ?? c.id
    const rarity = t().rarities[c.rarity] ?? c.rarity
    const card = itemCard(chestGrid, c.rarity, 'store-item--chest')
    card.setAttribute('aria-label', t().offerLabel(name, rarity, c.price))
    art(card, c.rarity)
    el('span', 'store-rarity', card).textContent = rarity
    el('span', 'store-item-name', card).textContent = name
    priceBar(card, c.price)
  }
  const sections = [daily, chests]

  // ---- PC scrollbar (CSS shows it only with a mouse; touch drags the strip) ----
  const scrollTrack = el('div', 'store-scroll', overlay)
  scrollTrack.setAttribute('aria-hidden', 'true')
  const scrollThumb = el('div', 'store-scroll-thumb', scrollTrack)

  /** Thumb size and position from the strip's scroll. */
  function syncScrollbar() {
    const max = strip.scrollWidth - strip.clientWidth
    scrollTrack.hidden = max <= 1
    if (max <= 1) return
    const track = scrollTrack.clientWidth
    const thumb = Math.max(40, (track * strip.clientWidth) / strip.scrollWidth)
    scrollThumb.style.width = `${thumb}px`
    scrollThumb.style.transform = `translateX(${((track - thumb) * strip.scrollLeft) / max}px)`
  }

  /** Track x (px) -> strip scroll, keeping the grab point under the pointer. */
  function scrollFromTrack(x: number, grab: number) {
    const max = strip.scrollWidth - strip.clientWidth
    const room = scrollTrack.clientWidth - scrollThumb.offsetWidth
    if (room <= 0) return
    strip.scrollLeft = (Math.min(room, Math.max(0, x - grab)) / room) * max
  }

  scrollTrack.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return
    e.preventDefault()
    const rect = scrollTrack.getBoundingClientRect()
    const thumbLeft = scrollThumb.getBoundingClientRect().left - rect.left
    const onThumb = e.target === scrollThumb
    // On the thumb: drag from where it was grabbed. On the track: jump so its middle is there.
    const grab = onThumb ? e.clientX - rect.left - thumbLeft : scrollThumb.offsetWidth / 2
    if (!onThumb) scrollFromTrack(e.clientX - rect.left, grab)
    scrollTrack.setPointerCapture(e.pointerId)
    scrollTrack.classList.add('dragging')
    const move = (ev: PointerEvent) => scrollFromTrack(ev.clientX - rect.left, grab)
    const up = () => {
      scrollTrack.classList.remove('dragging')
      scrollTrack.removeEventListener('pointermove', move)
      scrollTrack.removeEventListener('pointerup', up)
      scrollTrack.removeEventListener('pointercancel', up)
    }
    scrollTrack.addEventListener('pointermove', move)
    scrollTrack.addEventListener('pointerup', up)
    scrollTrack.addEventListener('pointercancel', up)
  })
  const resizeObserver = new ResizeObserver(() => syncScrollbar())
  resizeObserver.observe(strip)

  // ---- Bottom bar: two halves ----
  const bar = el('nav', 'store-tabs', overlay)
  const tabs = [
    button('store-tab', bar, t().tabDaily, () => goTo(0)),
    button('store-tab', bar, t().tabChests, () => goTo(1)),
  ]

  const toastEl = el('div', 'store-toast', overlay)
  toastEl.setAttribute('role', 'status')
  let toastTimer = 0
  let clock = 0
  let isOpen = false
  let returnFocus: HTMLElement | null = null
  let rendering = false

  /** Renders the pictures once (lazy: the first time the store opens). */
  function ensureThumbs() {
    if (rendering) return
    rendering = true
    renderStoreThumbs()
      .then((result) => {
        thumbs = result
        for (const a of arts) paint(a)
      })
      .catch((e: unknown) => {
        rendering = false // try again on the next open
        console.warn('Store pictures could not be rendered', e)
      })
  }

  function tickClock() {
    const now = Date.now()
    const left = formatCountdown(msUntilRefresh(now, new Date(now).getTimezoneOffset()))
    for (const node of timers) setText(node, left)
  }

  function soon(card: HTMLElement) {
    haptics.tick()
    card.animate([{ transform: 'scale(0.95)' }, { transform: 'scale(1)' }], { duration: 160 })
    setText(toastEl, t().comingSoon)
    toastEl.classList.add('show')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1600)
  }

  // ---- Tabs <-> scroll position ----
  function goTo(i: number) {
    const target = sections[i]
    if (!target) return
    haptics.tick()
    strip.scrollTo({ left: target.offsetLeft - strip.offsetLeft, behavior: 'smooth' })
    setActive(i)
  }

  function setActive(i: number) {
    tabs.forEach((b, k) => {
      b.classList.toggle('active', k === i)
      b.setAttribute('aria-pressed', String(k === i))
    })
  }

  strip.addEventListener(
    'scroll',
    () => {
      const second = chests.offsetLeft - strip.offsetLeft
      const atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2
      setActive(strip.scrollLeft + strip.clientWidth / 3 >= second || atEnd ? 1 : 0)
      syncScrollbar()
    },
    { passive: true },
  )

  // Vertical mouse wheel scrolls the strip sideways on PC.
  strip.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      strip.scrollLeft += e.deltaY
      e.preventDefault()
    },
    { passive: false },
  )

  // ---- Keyboard: Esc closes, ←→ move between items, Tab stays inside ----
  const items = () => [...overlay.querySelectorAll<HTMLElement>('.store-item')]
  const focusables = () => [...overlay.querySelectorAll<HTMLElement>('button')]

  function onKeyDown(e: KeyboardEvent) {
    // Modal: no other handler sees keys while it is open (same as the Arsenal).
    e.stopImmediatePropagation()
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key
    if (key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) close()
      return
    }
    const list = items()
    const at = list.indexOf(document.activeElement as HTMLElement)
    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Home' || key === 'End') {
      e.preventDefault()
      if (at < 0) {
        list[0]?.focus()
        return
      }
      const last = list.length - 1
      const to = key === 'Home' ? 0 : key === 'End' ? last : at + (key === 'ArrowRight' ? 1 : -1)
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

  // A focused item scrolls into view (keyboard), and its section's tab lights up.
  overlay.addEventListener('focusin', (e) => {
    const target = e.target as HTMLElement
    if (!target.classList.contains('store-item')) return
    target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
    setActive(chests.contains(target) ? 1 : 0)
  })

  function open() {
    if (isOpen) return
    isOpen = true
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setText(balanceValue, String(walletCoins(store)))
    setText(gemsBalanceValue, String(walletGems(store)))
    tickClock()
    clock = window.setInterval(tickClock, 1000)
    overlay.classList.add('open')
    strip.scrollLeft = 0
    setActive(0)
    syncScrollbar()
    ensureThumbs()
    window.addEventListener('keydown', onKeyDown, true)
    // The dialog itself takes the focus (no ring on a tab that may stop being the active one).
    overlay.focus({ preventScroll: true })
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    window.clearInterval(clock)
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
  }
}
