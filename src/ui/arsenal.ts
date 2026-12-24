import { DECK_SIZE } from '../data/cards'
import { weaponPrice } from '../data/unlocks'
import { MAX_WEAPON_LEVEL, moddedWeapon, weaponLevel } from '../data/weaponMods'
import { SLOT_COUNT, slotOf, type WeaponDef, type WeaponId, weaponList } from '../data/weapons'
import { equippedDeck } from '../meta/deck'
import { equippedLoadout, setEquippedSlot } from '../meta/loadout'
import type { MetaStore } from '../meta/save'
import { walletCoins, walletGems } from '../meta/wallet'
import { equippedMods } from '../meta/weaponModsOwned'
import { buyWeapon, ownsWeapon } from '../meta/weaponsOwned'
import { weaponXp } from '../meta/weaponXp'
import type { WeaponTemplate } from '../render/weapons'
import { createCardsView } from './cardsPanel'
import { currencyIcon } from './currency'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { lobbyIcons } from './lobby/icons'
import { strings } from './strings'
import { weaponIconUrl, weaponIconWidth } from './weaponBar'
import { createWeaponModsPanel, modIcons } from './weaponModsPanel'

export type ArsenalPanel = {
  readonly isOpen: boolean
  open(): void
  close(): void
  /** Forwards loaded 3D weapon models to the MODIFICAR showcase. */
  setWeaponModels(models: Map<WeaponId, WeaponTemplate> | null): void
}

type SlotTab = {
  button: HTMLButtonElement
  icon: HTMLImageElement
  name: HTMLElement
}

type WeaponCard = {
  def: WeaponDef
  card: HTMLButtonElement
  chip: HTMLElement
  stats: HTMLElement
  /** Stats key last drawn (redrawn only when the equipped mods change them). */
  statsKey: string
}

/** Weapons that can go in each slot. Eligibility is `slotOf` and nothing else. */
const ELIGIBLE: readonly (readonly WeaponDef[])[] = Array.from({ length: SLOT_COUNT }, (_, slot) =>
  weaponList.filter((w) => slotOf(w) === slot),
)

/** Tab index of CARTAS: right after the weapon slots. */
const CARDS_TAB = SLOT_COUNT

/** What the focus trap cycles through (filtered by `tabIndex >= 0`, so the roving row counts once). */
const FOCUSABLE = 'button, [tabindex]'

const num = (n: number) => String(Number(n.toFixed(2)))

/** One stat line: label, shown value and whether equipped mods made it better. */
type StatLine = [label: string, value: string, improved: boolean]

/**
 * The stats a card shows, read from the definition (never hardcoded per weapon). `def` is the
 * weapon with its equipped mods (`moddedWeapon`); `base` flags what they improved.
 */
function statsOf(def: WeaponDef, base: WeaponDef = def): StatLine[] {
  const a = strings.arsenal
  const up = (v: number, b: number, lowerIsBetter = false) =>
    lowerIsBetter ? v < b - 1e-9 : v > b + 1e-9
  const common: StatLine[] = [
    [a.statDamage, num(def.damage), up(def.damage, base.damage)],
    [a.statFireRate, a.perSecond(num(def.fireRate)), up(def.fireRate, base.fireRate)],
  ]
  if (def.kind === 'melee') {
    return [
      ...common,
      [a.statRange, a.meters(num(def.meleeRange)), false],
      [a.statArc, a.degrees(num(def.meleeArcDeg)), false],
    ]
  }
  return [
    ...common,
    [a.statMagazine, a.rounds(num(def.magSize)), up(def.magSize, base.magSize)],
    [a.statReload, a.seconds(num(def.reloadTime)), up(def.reloadTime, base.reloadTime, true)],
  ]
}

const weaponName = (id: string) => strings.weapons[id] ?? id

/**
 * Arsenal (loadout screen), full screen, opened from the lobby. Same structure as the shop
 * (tabs in a column on the left, header with title / wallet / close, one row of big cards) in its
 * own `.arsenal-*` namespace. It only reads the weapon definitions and writes the equipped ids to
 * the meta save: no `World`, nothing from `core/`.
 *
 * Keyboard (PC): Left/Right move inside the weapon row (roving tabindex), Up/Down change the slot,
 * Enter/Space equip the focused weapon, Tab stays inside the panel, Escape closes it. The key
 * listener only exists while the panel is open (see `onKeyDown`).
 */
export function createArsenalPanel(
  parent: HTMLElement,
  store: MetaStore,
  /** Called after a mod purchase spends coins (the lobby refreshes its wallet pills). */
  onWalletChange: () => void = () => {},
): ArsenalPanel {
  const overlay = el('div', 'arsenal', parent)
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.setAttribute('aria-label', strings.arsenal.title)

  // ---- Slot tabs (left column) ----
  const side = el('nav', 'arsenal-side', overlay)
  side.setAttribute('role', 'tablist')
  side.setAttribute('aria-orientation', 'vertical')
  side.dataset.key = strings.arsenal.keys.slot
  const tabs: SlotTab[] = Array.from({ length: SLOT_COUNT }, (_, slot) => {
    const b = button('arsenal-tab', side, '', () => selectSlot(slot))
    b.setAttribute('role', 'tab')
    el('span', 'arsenal-tab-slot', b).textContent = strings.arsenal.slots[slot] ?? ''
    const icon = el('img', 'arsenal-tab-icon', b)
    icon.alt = ''
    icon.draggable = false
    const name = el('span', 'arsenal-tab-name', b)
    return { button: b, icon, name }
  })
  // CARTAS: the deck of 5 cards (see `ui/cardsPanel.ts`).
  const cardsTab = button('arsenal-tab arsenal-tab--cards', side, '', () => selectSlot(CARDS_TAB))
  cardsTab.setAttribute('role', 'tab')
  el('span', 'arsenal-tab-slot', cardsTab).textContent = strings.arsenal.cards
  const cardsPips = el('span', 'arsenal-tab-pips', cardsTab)
  cardsPips.setAttribute('aria-hidden', 'true')
  const pips = Array.from({ length: DECK_SIZE }, () => el('span', 'arsenal-tab-pip', cardsPips))
  const cardsTabName = el('span', 'arsenal-tab-name', cardsTab)

  // ---- Header ----
  const main = el('div', 'arsenal-main', overlay)
  const header = el('div', 'arsenal-header', main)
  el('h2', 'arsenal-title', header).textContent = strings.arsenal.title
  const wallet = el('div', 'arsenal-wallet', header)
  const balance = el('div', 'arsenal-balance', wallet)
  balance.setAttribute('aria-label', strings.arsenal.walletCoins)
  currencyIcon(balance, 'coin')
  const balanceValue = el('span', 'arsenal-balance-value', balance)
  const gemsBalance = el('div', 'arsenal-balance arsenal-balance--gems', wallet)
  gemsBalance.setAttribute('aria-label', strings.arsenal.walletGems)
  currencyIcon(gemsBalance, 'gem')
  const gemsBalanceValue = el('span', 'arsenal-balance-value', gemsBalance)
  const closeButton = button('arsenal-close', header, '✕', () => close())
  closeButton.setAttribute('aria-label', strings.close)
  closeButton.dataset.key = strings.arsenal.keys.close

  // ---- Weapons of the selected slot ----
  const content = el('div', 'arsenal-content', main)
  const row = el('div', 'arsenal-row', content)
  row.setAttribute('role', 'group')
  row.dataset.key = strings.arsenal.keys.weapon
  const note = el('p', 'arsenal-note', content)
  note.textContent = strings.arsenal.onlyOptionNote

  // ---- Selected weapon bar + MODIFICAR trigger ----
  const modBar = el('div', 'wmod-bar', content)
  const modBarInfo = el('div', 'wmod-bar-info', modBar)
  const modBarIcon = el('img', 'wmod-bar-icon', modBarInfo)
  modBarIcon.alt = ''
  modBarIcon.draggable = false
  const modBarText = el('div', 'wmod-bar-text', modBarInfo)
  const modBarName = el('span', 'wmod-bar-name', modBarText)
  const modBarLevel = el('span', 'wmod-bar-level', modBarText)
  const modButton = button('wmod-open', modBar, '', () => openSelectedMods())
  modButton.dataset.key = strings.arsenal.mods.keys.open
  const modBtnIcon = el('span', 'wmod-open-icon', modButton)
  modBtnIcon.innerHTML = modIcons.wrench
  modBtnIcon.setAttribute('aria-hidden', 'true')
  el('span', 'wmod-open-label', modButton).textContent = strings.arsenal.mods.button

  // ---- Cards of the deck (shown instead of the weapon row on the CARTAS tab) ----
  const cardsView = createCardsView(main, store, (text) => toast(text))
  cardsView.root.hidden = true
  cardsView.onChange = () => refreshCardsTab()

  const mods = createWeaponModsPanel(
    overlay,
    store,
    () => closeMods(),
    () => {
      setText(balanceValue, String(walletCoins(store)))
      onWalletChange()
    },
  )
  const toastEl = el('div', 'arsenal-toast', overlay)
  toastEl.setAttribute('role', 'status')
  let toastTimer = 0

  let isOpen = false
  let slot = 0
  /** Index (in the current row) of the one weapon card in the tab order. */
  let roving = 0
  /** Locked weapon waiting for the confirming second tap. */
  let armed: WeaponId | null = null
  let cards: WeaponCard[] = []
  let returnFocus: HTMLElement | null = null

  function toast(text: string = strings.arsenal.comingSoon) {
    setText(toastEl, text)
    toastEl.classList.add('show')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), 1600)
  }

  const onCardsTab = () => slot === CARDS_TAB

  function refreshCardsTab() {
    const n = equippedDeck(store).length
    pips.forEach((p, i) => {
      p.classList.toggle('on', i < n)
    })
    setText(cardsTabName, strings.arsenal.deck.tabName(n, DECK_SIZE))
    cardsTab.setAttribute('aria-label', strings.arsenal.deck.tabLabel(n, DECK_SIZE))
  }

  const equippedId = (s: number): WeaponId | '' => equippedLoadout(store)[s] ?? ''

  function refreshTab(s: number) {
    const tab = tabs[s]
    if (!tab) return
    const id = equippedId(s)
    const label = id ? weaponName(id) : strings.arsenal.emptySlot
    const url = id ? weaponIconUrl(id) : ''
    if (tab.icon.getAttribute('src') !== url) {
      if (url) tab.icon.src = url
      else tab.icon.removeAttribute('src')
    }
    tab.icon.hidden = !url
    setText(tab.name, label)
    tab.button.setAttribute(
      'aria-label',
      strings.arsenal.slotLabel(strings.arsenal.slots[s] ?? '', label),
    )
  }

  function refreshModBar() {
    const selected = cards[roving]?.def
    modBar.hidden = !selected
    modButton.disabled = !selected || !ownsWeapon(store, selected.id)
    if (!selected) return
    const name = weaponName(selected.id)
    const url = weaponIconUrl(selected.id)
    const lvl = weaponLevel(weaponXp(store, selected.id))
    if (modBarIcon.getAttribute('src') !== url) modBarIcon.src = url
    setText(modBarName, name)
    setText(modBarLevel, strings.arsenal.mods.levelOf(lvl, MAX_WEAPON_LEVEL))
    modButton.setAttribute('aria-label', strings.arsenal.mods.openLabel(name))
  }

  function refreshCards() {
    const id = equippedId(slot)
    cards.forEach((c, i) => {
      const equipped = c.def.id === id
      c.card.classList.toggle('equipped', equipped)
      c.card.classList.toggle('wmod-selected', i === roving)
      c.card.setAttribute('aria-pressed', String(equipped))
      c.card.tabIndex = i === roving ? 0 : -1
      const locked = !ownsWeapon(store, c.def.id)
      c.card.classList.toggle('arsenal-card--locked', locked)
      c.card.classList.toggle('arsenal-card--armed', locked && armed === c.def.id)
      const price = weaponPrice(c.def.id)
      const name = weaponName(c.def.id)
      c.card.setAttribute('aria-label', locked ? strings.arsenal.lockedWeapon(name, price) : name)
      if (locked) {
        c.chip.replaceChildren()
        currencyIcon(c.chip, 'coin')
        el('span', '', c.chip).textContent = String(price)
      } else setText(c.chip, equipped ? strings.arsenal.equipped : strings.arsenal.equip)
      refreshStats(c)
    })
    refreshModBar()
  }

  /** Card stats with the weapon's equipped mods (MODIFICAR); improved ones are highlighted. */
  function refreshStats(c: WeaponCard) {
    const modded = moddedWeapon(c.def, equippedMods(store, c.def.id))
    const lines = statsOf(modded, c.def)
    const key = lines.map((l) => l[1] + (l[2] ? '+' : '')).join('|')
    if (key === c.statsKey) return
    c.statsKey = key
    c.stats.replaceChildren()
    for (const [label, value, improved] of lines) {
      const line = el('div', 'arsenal-stat', c.stats)
      line.classList.toggle('arsenal-stat--up', improved)
      el('dt', 'arsenal-stat-label', line).textContent = label
      el('dd', 'arsenal-stat-value', line).textContent = improved ? `▲ ${value}` : value
    }
  }

  function renderRow() {
    row.replaceChildren()
    row.scrollLeft = 0
    const eligible = ELIGIBLE[slot] ?? []
    row.setAttribute('aria-label', strings.arsenal.slots[slot] ?? '')
    // One option = nothing to choose: shown as equipped, with a label that says why.
    const single = eligible.length === 1
    note.hidden = !single
    row.classList.toggle('arsenal-row--single', single)
    const id = equippedId(slot)
    roving = Math.max(
      0,
      eligible.findIndex((w) => w.id === id),
    )
    const slotIds = eligible.map((w) => w.id)
    cards = eligible.map((def, i) => {
      const card = button('arsenal-card', row, '', () => {
        roving = i
        equip(def)
        refreshCards()
      })
      card.classList.toggle('arsenal-card--only', single)
      if (single) el('span', 'arsenal-card-badge', card).textContent = strings.arsenal.onlyOption
      el('span', 'arsenal-card-lock', card).innerHTML = lobbyIcons.lock
      const lvl = weaponLevel(weaponXp(store, def.id))
      el('span', 'wmod-card-lvl', card).textContent = strings.arsenal.mods.levelShort(lvl)
      const icon = el('img', 'arsenal-card-icon', card)
      icon.alt = ''
      icon.draggable = false
      icon.src = weaponIconUrl(def.id)
      // One scale for every weapon of the slot (an Uzi is drawn smaller than a sniper).
      icon.style.width = `${(weaponIconWidth(def.id, slotIds) * 100).toFixed(1)}%`
      el('span', 'arsenal-card-class', card).textContent =
        strings.weaponClasses[def.weaponClass] ?? def.weaponClass
      el('span', 'arsenal-card-name', card).textContent = weaponName(def.id)
      const stats = el('dl', 'arsenal-stats', card)
      const chip = el('span', 'arsenal-card-chip', card)
      card.addEventListener('focus', () => {
        roving = i
        refreshCards()
      })
      return { def, card, chip, stats, statsKey: '' }
    })
    refreshCards()
  }

  function selectSlot(next: number) {
    slot = next
    armed = null
    tabs.forEach((t, i) => {
      t.button.classList.toggle('active', i === slot)
      t.button.setAttribute('aria-selected', String(i === slot))
    })
    const cardsOn = onCardsTab()
    cardsTab.classList.toggle('active', cardsOn)
    cardsTab.setAttribute('aria-selected', String(cardsOn))
    content.hidden = cardsOn
    cardsView.root.hidden = !cardsOn
    if (cardsOn) {
      cardsView.refresh()
      refreshCardsTab()
    } else {
      renderRow()
    }
  }

  /** A locked weapon: the first tap asks, the second one pays and equips it. */
  function buy(def: WeaponDef) {
    const price = weaponPrice(def.id)
    if (walletCoins(store) < price) {
      armed = null
      haptics.tick()
      toast(strings.arsenal.notEnoughCoins(price))
    } else if (armed !== def.id) {
      armed = def.id
      haptics.tick()
      toast(strings.arsenal.confirmBuy(price))
    } else if (buyWeapon(store, def.id) === 'ok') {
      armed = null
      haptics.success()
      setText(balanceValue, String(walletCoins(store)))
      onWalletChange()
      toast(strings.arsenal.bought)
      equip(def)
    }
    refreshCards()
  }

  function equip(def: WeaponDef) {
    if (!ownsWeapon(store, def.id)) {
      buy(def)
      return
    }
    armed = null
    // Only weapons whose slot matches are ever offered; `setEquippedSlot` throws otherwise.
    if (equippedId(slot) === def.id) return
    setEquippedSlot(store, slot, def.id)
    haptics.tick()
    refreshTab(slot)
    refreshCards()
    const card = cards.find((c) => c.def.id === def.id)?.card
    card?.animate([{ transform: 'scale(0.94)' }, { transform: 'scale(1)' }], { duration: 160 })
  }

  function openSelectedMods() {
    const selected = cards[roving]?.def
    if (!selected || mods.isOpen || !ownsWeapon(store, selected.id)) return
    haptics.tick()
    side.setAttribute('aria-hidden', 'true')
    main.setAttribute('aria-hidden', 'true')
    mods.open(selected)
  }

  function closeMods(restoreFocus = true) {
    if (!mods.isOpen) return
    mods.close()
    side.removeAttribute('aria-hidden')
    main.removeAttribute('aria-hidden')
    refreshCards()
    if (restoreFocus && isOpen) {
      ;(cards[roving]?.card ?? tabs[slot]?.button)?.focus({ preventScroll: true })
    }
  }

  // ---- Keyboard and focus ----
  const activeScope = () => (mods.isOpen ? mods.root : overlay)
  const tabOrder = () =>
    [...activeScope().querySelectorAll<HTMLElement>(FOCUSABLE)].filter(
      (n) =>
        !n.hidden &&
        !n.closest('[hidden]') &&
        n.tabIndex >= 0 &&
        !(n as HTMLButtonElement).disabled,
    )

  const focusCard = (i: number) => cards[i]?.card.focus()
  const activeCard = () => cards.findIndex((c) => c.card === document.activeElement)

  function onKeyDown(e: KeyboardEvent) {
    // The panel is modal: while it is open no other key handler (pause, shortcuts) sees keys.
    // This runs on `window` in the CAPTURE phase, so it goes first, and `stopImmediatePropagation`
    // keeps the event from reaching the bubble-phase listeners of `ui/pause.ts` and `hotkeys.ts`.
    e.stopImmediatePropagation()
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return

    if (mods.isOpen) {
      mods.handleKeyDown(e, tabOrder)
      return
    }

    const key = e.key

    if (key === 'Escape') {
      e.preventDefault()
      if (e.repeat) return
      close()
      return
    }

    if (onCardsTab() && cardsView.handleKey(e)) return

    if ((key === 'm' || key === 'M') && !onCardsTab()) {
      e.preventDefault()
      if (!e.repeat) openSelectedMods()
      return
    }

    const active = document.activeElement
    const inside = !!active && overlay.contains(active)

    if (key === 'Tab') {
      // Focus trap: Tab and Shift+Tab wrap around inside the panel.
      const order = tabOrder()
      const first = order[0]
      const last = order[order.length - 1]
      if (!first || !last) return
      if (!inside || (e.shiftKey && active === first)) {
        e.preventDefault()
        ;(e.shiftKey ? last : first).focus()
      } else if (!e.shiftKey && active === last) {
        e.preventDefault()
        first.focus()
      }
      return
    }

    if (key === 'ArrowLeft' || key === 'ArrowRight' || key === 'Home' || key === 'End') {
      e.preventDefault()
      const at = activeCard()
      if (at < 0) {
        // Focus is on a tab (or lost): the first press lands on the row.
        focusCard(roving)
        return
      }
      const last = cards.length - 1
      const to = key === 'Home' ? 0 : key === 'End' ? last : at + (key === 'ArrowRight' ? 1 : -1)
      focusCard(Math.min(last, Math.max(0, to)))
      return
    }

    if (key === 'ArrowUp' || key === 'ArrowDown') {
      e.preventDefault()
      const next = Math.min(CARDS_TAB, Math.max(0, slot + (key === 'ArrowDown' ? 1 : -1)))
      const inRow = activeCard() >= 0
      if (next !== slot) selectSlot(next)
      // Focus stays where the player was: on the tab column, or in the row.
      if (onCardsTab()) {
        if (inRow) cardsView.focusFirst()
        else cardsTab.focus()
      } else if (inRow) focusCard(roving)
      else tabs[slot]?.button.focus()
      return
    }

    if ((key === 'Enter' || key === ' ') && !onCardsTab()) {
      const at = activeCard()
      if (at >= 0) {
        e.preventDefault()
        const card = cards[at]
        if (card && !e.repeat) equip(card.def)
      } else if (!inside) {
        e.preventDefault()
        focusCard(roving)
      }
      // Anything else focused inside (tabs, close) activates natively through its click.
    }
  }

  /** Focus left the active panel view (script, screen reader): bring it back. */
  const onFocusIn = (e: FocusEvent) => {
    const scope = activeScope()
    if (e.target instanceof Node && !scope.contains(e.target)) (tabOrder()[0] ?? scope).focus()
  }

  // There is deliberately no "swallow the Escape auto-repeat after closing" helper here. It would
  // guard against repeats reaching `pause.ts`, but the Arsenal only opens from the lobby, where
  // `pause.ts` ignores Escape anyway (its `canPause` requires a run on screen). The helper that
  // used to live here only removed its two capture-phase `window` listeners on an Escape `keyup`,
  // so losing window focus with the key held leaked them for good, and each close stacked another
  // pair. Redundant code that leaks is worse than no code.

  function open() {
    if (isOpen) return
    isOpen = true
    returnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    setText(balanceValue, String(walletCoins(store)))
    setText(gemsBalanceValue, String(walletGems(store)))
    for (let s = 0; s < SLOT_COUNT; s++) refreshTab(s)
    refreshCardsTab()
    selectSlot(slot)
    overlay.classList.add('open')
    window.addEventListener('keydown', onKeyDown, true)
    document.addEventListener('focusin', onFocusIn)
    // The equipped weapon of the slot gets the focus (the screen is usable at once from the keyboard).
    if (onCardsTab()) cardsView.focusFirst()
    else (cards[roving]?.card ?? tabs[slot]?.button)?.focus({ preventScroll: true })
  }

  function close() {
    if (!isOpen) return
    closeMods(false)
    isOpen = false
    window.removeEventListener('keydown', onKeyDown, true)
    document.removeEventListener('focusin', onFocusIn)
    overlay.classList.remove('open')
    window.clearTimeout(toastTimer)
    toastEl.classList.remove('show')
    if (returnFocus?.isConnected) returnFocus.focus({ preventScroll: true })
    returnFocus = null
  }

  return {
    get isOpen() {
      return isOpen
    },
    open,
    close,
    setWeaponModels: (models) => mods.setWeaponModels(models),
  }
}
