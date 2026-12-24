import { RARITIES, RARITY_ORDER } from '../data/box'
import { type CardDef, type CardStat, cardById, cardList, DECK_SIZE } from '../data/cards'
import { equipCard, equippedDeck, ownedCards, ownsCard, unequipCard } from '../meta/deck'
import type { MetaStore } from '../meta/save'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { lobbyIcons } from './lobby/icons'
import { strings } from './strings'

/**
 * CARTAS view of the Arsenal: the 5 deck slots on top, every card under it (the ones not owned yet are locked).
 * Tapping a collection card puts it in the first free slot (or takes it out if it is already in
 * the deck); tapping a deck slot takes its card out. Like the rest of the Arsenal it only reads
 * `data/cards.ts` and writes the save: no `World`, nothing from `core/`. The run start reads the
 * deck (`meta/deck.ts`).
 */
export type CardsView = {
  readonly root: HTMLElement
  /** Rebuilds from the save (call when the tab is shown). */
  refresh(): void
  /** Focuses the first deck card, else the first collection card. */
  focusFirst(): void
  /** Arrow / Home / End navigation inside the focused group. True if it handled the key. */
  handleKey(e: KeyboardEvent): boolean
  /** Called after the deck changes (the Arsenal updates its tab). */
  onChange: (() => void) | null
}

const t = () => strings.arsenal.deck

/** Our own simple icons, one per stat (inline SVG, `currentColor`). */
const ICONS: Record<CardStat | 'meleeSpeed', string> = {
  damage:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M14.5 3 21 3l0 6.5-9.6 9.6 1.7 1.7-1.4 1.4-2.5-2.5-3 3-2-2 3-3-2.5-2.5 1.4-1.4 1.7 1.7z"/></svg>',
  blastDamage:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="m12 1 2.2 5.6L20 4.5l-2.1 5.8L23 12l-5.1 1.7 2.1 5.8-5.8-2.1L12 23l-2.2-5.6L4 19.5l2.1-5.8L1 12l5.1-1.7L4 4.5l5.8 2.1z"/><circle cx="12" cy="12" r="3.2" fill="#fff" opacity=".85"/></svg>',
  fireRate:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M13.5 1 4 13.5h6.5L9 23l10-13h-6.8z"/></svg>',
  meleeSpeed:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M20 2 9.5 12.5l2 2L22 4V2zM8.8 13.2 4 18l-2 4 4-2 4.8-4.8zM2 6h6v2H2zm0 4h4v2H2zm12 8h8v2h-8zm2-4h6v2h-6z"/></svg>',
  ignoreArmor:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" d="M12 1 3 5v6c0 5.5 3.8 10.7 9 12 5.2-1.3 9-6.5 9-12V5zm1.6 4.5-2.3 4.2 3.2.6-4.6 7.2 1-5.2-3-.6 2.8-6.2z"/></svg>',
}

/** What a card face shows, derived from its first effect (data, never hardcoded per card). */
function faceOf(def: CardDef) {
  const e = def.effects[0]
  const d = t()
  if (!e || e.op === 'flag') {
    return {
      icon: ICONS.ignoreArmor,
      value: '',
      label: d.stats[e?.stat ?? 'ignoreArmor'] ?? '',
      scope: d.ignoreArmorDesc,
    }
  }
  const meleeSpeed = e.stat === 'fireRate' && e.requiresTag === 'melee'
  const key = meleeSpeed ? 'meleeSpeed' : e.stat
  return {
    icon: ICONS[key],
    value: d.percent(e.value),
    label: d.stats[key] ?? key,
    scope: d.scopes[e.requiresTag ?? 'all'] ?? e.requiresTag ?? '',
  }
}

/** Plain-text name of a card (aria labels). */
function cardName(def: CardDef): string {
  const f = faceOf(def)
  return f.value ? `${f.label} ${f.value}, ${f.scope}` : `${f.label}: ${f.scope}`
}

/** Fills `node` with a card face (rarity ribbon, icon, value, label, scope). */
export function renderCardFace(def: CardDef, node: HTMLElement, mini: boolean): void {
  const f = faceOf(def)
  node.style.setProperty('--rc', RARITIES[def.rarity].color)
  node.dataset.rarity = def.rarity
  el('span', 'cards-face-rarity', node).textContent = t().rarities[def.rarity] ?? def.rarity
  const icon = el('span', 'cards-face-icon', node)
  icon.innerHTML = f.icon
  if (f.value) el('span', 'cards-face-value', node).textContent = f.value
  el('span', 'cards-face-label', node).textContent = f.label
  if (!mini || !f.value) el('span', 'cards-face-scope', node).textContent = f.scope
}

/** Collection order: rarest first, then the `cardList` order. */
const byRarity = (a: CardDef, b: CardDef) =>
  RARITY_ORDER.indexOf(b.rarity) - RARITY_ORDER.indexOf(a.rarity) ||
  cardList.indexOf(a) - cardList.indexOf(b)

/** `card` undefined = not drawn yet (forces the first draw). */
type Slot = { button: HTMLButtonElement; face: HTMLElement; card: CardDef | null | undefined }
type Entry = { def: CardDef; button: HTMLButtonElement; locked: boolean }

export function createCardsView(
  parent: HTMLElement,
  store: MetaStore,
  toast: (text: string) => void,
): CardsView {
  const root = el('div', 'cards-view', parent)

  // ---- Deck (5 slots) ----
  const deckHead = el('div', 'cards-head', root)
  el('h3', 'cards-head-title', deckHead).textContent = t().title
  const deckCount = el('span', 'cards-head-count', deckHead)
  el('p', 'cards-head-hint', deckHead).textContent = t().hint
  const deckRow = el('div', 'cards-deck', root)
  deckRow.setAttribute('role', 'group')
  deckRow.setAttribute('aria-label', t().title)
  const slots: Slot[] = Array.from({ length: DECK_SIZE }, (_, i) => {
    const b = button('cards-slot', deckRow, '', () => {
      const card = slots[i]?.card
      if (card) toggle(card)
    })
    const face = el('span', 'cards-slot-face', b)
    return { button: b, face, card: undefined }
  })

  // ---- Collection ----
  const colHead = el('div', 'cards-head', root)
  el('h3', 'cards-head-title', colHead).textContent = t().collection
  const colCount = el('span', 'cards-head-count', colHead)
  const grid = el('div', 'cards-grid', root)
  grid.setAttribute('role', 'group')
  grid.setAttribute('aria-label', t().collection)
  grid.dataset.key = t().keys.cards
  let entries: Entry[] = []
  /** Owned ids the grid was built with. */
  let builtFor = ''
  /** Roving tabindex: the one tabbable item of each group. */
  let deckFocus = 0
  let gridFocus = 0

  function buildCollection() {
    grid.replaceChildren()
    const ids = ownedCards(store)
    builtFor = ids.join()
    const locks = (def: CardDef) => Number(!ownsCard(store, def.id))
    const defs = [...cardList].sort((a, b) => locks(a) - locks(b) || byRarity(a, b))
    entries = defs.map((def, i) => {
      const b = button('cards-card', grid, '', () => {
        gridFocus = i
        toggle(def)
      })
      const locked = !ownsCard(store, def.id)
      renderCardFace(def, b, false)
      if (locked) {
        b.classList.add('cards-card--locked')
        el('span', 'cards-card-lock', b).innerHTML = lobbyIcons.lock
      }
      el('span', 'cards-card-check', b).textContent = '✓'
      el('span', 'cards-card-tag', b).textContent = t().inDeck
      b.addEventListener('focus', () => {
        gridFocus = i
        syncTabIndex()
      })
      return { def, button: b, locked }
    })
    setText(colCount, t().count(ids.length, cardList.length))
  }

  function syncTabIndex() {
    slots.forEach((s, i) => {
      s.button.tabIndex = i === deckFocus ? 0 : -1
    })
    entries.forEach((o, i) => {
      o.button.tabIndex = i === gridFocus ? 0 : -1
    })
  }

  function renderDeck() {
    const deck = equippedDeck(store).map(cardById)
    slots.forEach((s, i) => {
      const card = deck[i] ?? null
      if (s.card === card) return
      s.card = card
      s.face.replaceChildren()
      s.face.removeAttribute('style')
      s.button.classList.toggle('filled', !!card)
      if (card) {
        renderCardFace(card, s.face, true)
        const x = el('span', 'cards-slot-remove', s.face)
        x.textContent = '✕'
        x.setAttribute('aria-hidden', 'true')
        s.button.setAttribute('aria-label', t().slotLabel(i + 1, cardName(card)))
      } else {
        s.face.removeAttribute('data-rarity')
        el('span', 'cards-slot-plus', s.face).textContent = '+'
        el('span', 'cards-slot-num', s.face).textContent = String(i + 1)
        s.button.setAttribute('aria-label', t().emptySlotLabel(i + 1))
      }
    })
    const inDeck = new Set(deck)
    for (const o of entries) {
      const on = inDeck.has(o.def)
      o.button.classList.toggle('in-deck', on)
      o.button.setAttribute('aria-pressed', String(on))
      o.button.setAttribute(
        'aria-label',
        o.locked
          ? t().lockedLabel(cardName(o.def), t().rarities[o.def.rarity] ?? '')
          : t().cardLabel(cardName(o.def), t().rarities[o.def.rarity] ?? '', on),
      )
    }
    setText(deckCount, t().count(deck.length, DECK_SIZE))
    deckCount.classList.toggle('full', deck.length >= DECK_SIZE)
    syncTabIndex()
  }

  const pop = (node: Element | undefined) =>
    node?.animate(
      [{ transform: 'scale(0.9)' }, { transform: 'scale(1.06)' }, { transform: 'scale(1)' }],
      { duration: 220, easing: 'ease-out' },
    )

  function toggle(def: CardDef) {
    if (!ownsCard(store, def.id)) {
      haptics.tick()
      toast(t().lockedCard)
      return
    }
    if (equippedDeck(store).includes(def.id)) {
      unequipCard(store, def.id)
      haptics.tick()
    } else {
      const result = equipCard(store, def.id)
      if (result === 'full') {
        haptics.hit()
        toast(t().full)
        deckRow.animate(
          [
            { transform: 'translateX(0)' },
            { transform: 'translateX(-6px)' },
            { transform: 'translateX(6px)' },
            { transform: 'translateX(0)' },
          ],
          { duration: 200 },
        )
        return
      }
      if (result !== 'equipped') return
      haptics.tick()
    }
    renderDeck()
    const at = equippedDeck(store).indexOf(def.id)
    if (at >= 0) pop(slots[at]?.button)
    pop(entries.find((o) => o.def === def)?.button)
    view.onChange?.()
  }

  function handleKey(e: KeyboardEvent): boolean {
    const key = e.key
    if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Home' && key !== 'End') {
      return false
    }
    const active = document.activeElement
    const inDeck = slots.findIndex((s) => s.button === active)
    const inGrid = entries.findIndex((o) => o.button === active)
    e.preventDefault()
    const move = (at: number, length: number) => {
      const last = length - 1
      const to = key === 'Home' ? 0 : key === 'End' ? last : at + (key === 'ArrowRight' ? 1 : -1)
      return Math.min(last, Math.max(0, to))
    }
    if (inDeck >= 0) {
      deckFocus = move(inDeck, slots.length)
      syncTabIndex()
      slots[deckFocus]?.button.focus()
    } else if (inGrid >= 0) {
      gridFocus = move(inGrid, entries.length)
      syncTabIndex()
      entries[gridFocus]?.button.focus()
    } else {
      focusFirst()
    }
    return true
  }

  function focusFirst() {
    ;(entries[gridFocus]?.button ?? slots[deckFocus]?.button)?.focus({ preventScroll: true })
  }

  slots.forEach((s, i) => {
    s.button.addEventListener('focus', () => {
      deckFocus = i
      syncTabIndex()
    })
  })

  const view: CardsView = {
    root,
    refresh() {
      // Owned cards only change outside the panel (save load, crates).
      if (builtFor !== ownedCards(store).join()) buildCollection()
      for (const s of slots) s.card = undefined
      renderDeck()
    },
    focusFirst,
    handleKey,
    onChange: null,
  }
  buildCollection()
  renderDeck()
  return view
}
