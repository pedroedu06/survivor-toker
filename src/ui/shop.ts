import type { World } from '../core/world'
import { SIDES, type Side, sideIndex } from '../data/maps'
import { shopItems } from '../data/shop'
import { upgradeFitsWeapon, type WeaponUpgradeDef, weaponUpgrades } from '../data/upgrades'
import {
  canBuyTurret,
  canRepairSide,
  canUpgradeSide,
  repairSidePrice,
  sideLifeFraction,
  upgradeSidePrice,
} from '../systems/base'
import { type BuyResult, canBuy, canUpgrade, upgradePrice } from '../systems/shop'
import { weaponLevel } from '../systems/weaponStats'
import { button, coinIcon, el, setText } from './dom'
import { haptics } from './haptics'
import { bump, formatTime } from './hud'
import { baseIcons, itemIcons, upgradeIcons } from './icons'
import { strings } from './strings'

export type ShopPanelCallbacks = {
  onBuy(id: string): void
  onUpgrade(id: string): void
  /** Base command (`upgrade:<side>` / `repair:<side>`). */
  onBase(command: string): void
  /** "Buy turret": the caller closes the shop and lets the player pick a side. */
  onPlaceTurret(): void
}

export type ShopPanel = {
  readonly isOpen: boolean
  open(): void
  close(): void
  /** Call every frame; only touches the DOM when something shown changes. */
  update(world: World): void
}

type Tab = 'items' | 'weapon' | 'base'

/** A price button: coin + price, or a word when it cannot be bought (full, max, soon). */
type PriceButton = {
  button: HTMLButtonElement
  set(price: number, result: BuyResult, fullLabel?: string): void
}

type SideCard = {
  side: Side
  card: HTMLElement
  icon: HTMLElement
  tier: HTMLElement
  bar: HTMLElement
  upgrade: PriceButton
  repair: PriceButton
  shown: string
}

type ItemCard = {
  id: string
  price: number
  card: HTMLElement
  buy: PriceButton
  owned: HTMLElement
  shown: string
}

type UpgradeCard = {
  id: string
  card: HTMLElement
  /** The upgrade definition (its `classes` decide which weapons show it). */
  def: WeaponUpgradeDef
  perLevel: number
  maxLevel: number
  level: HTMLElement
  effect: HTMLElement
  buy: PriceButton
  shown: string
}

const percent = (fraction: number) => `+${Math.round(fraction * 100)}%`

/** What an upgrade gives at this level ("+25%", "+2 zumbis", "Vara armadura"). */
function upgradeEffect(id: string, perLevel: number, level: number): string {
  if (id === 'pierce') return strings.pierceEffect(perLevel * level)
  if (id === 'armorPierce') return level > 0 ? strings.armorPierceOn : strings.armorPierceOff
  return percent(perLevel * level)
}

const TAB_ICONS: Record<Tab, string> = { items: '🧪', weapon: '🔫', base: '🧱' }

/**
 * In-run shop, full screen (mobile first, like the shops of Brawl Stars / COD Mobile):
 * tabs in a column on the left, header with the intermission time, coins and a big close
 * button, and one row of big cards that scrolls sideways. The price is the buy button.
 */
export function createShopPanel(parent: HTMLElement, callbacks: ShopPanelCallbacks): ShopPanel {
  const overlay = el('div', 'shop', parent)

  // ---- Tabs (left column) ----
  const side = el('nav', 'shop-side', overlay)
  const tabButton = (tab: Tab, label: string) => {
    const b = button('shop-tab', side, '', () => selectTab(tab))
    el('span', 'shop-tab-icon', b).textContent = TAB_ICONS[tab]
    el('span', 'shop-tab-label', b).textContent = label
    return b
  }
  const itemsTab = tabButton('items', strings.tabItems)
  const weaponTab = tabButton('weapon', strings.tabWeapon)
  const baseTab = tabButton('base', strings.tabBase)

  // ---- Header ----
  const main = el('div', 'shop-main', overlay)
  const header = el('div', 'shop-header', main)
  const title = el('h2', 'shop-title', header)
  const timer = el('div', 'shop-timer', header)
  const balance = el('div', 'shop-balance', header)
  coinIcon(balance)
  const balanceValue = el('span', 'shop-balance-value', balance)
  const closeButton = button('shop-close', header, '✕', () => close())
  closeButton.setAttribute('aria-label', strings.close)

  const content = el('div', 'shop-content', main)

  // ---- Items tab ----
  const itemsRow = el('div', 'shop-row shop-section shop-section--items', content)
  const itemCards: ItemCard[] = shopItems.map((item) => {
    const card = el('div', `shop-card${item.available ? '' : ' shop-card--soon'}`, itemsRow)
    el('div', 'shop-card-icon', card).textContent = itemIcons[item.id] ?? '?'
    const text = strings.items[item.id]
    el('div', 'shop-card-name', card).textContent = text?.name ?? item.id
    el('div', 'shop-card-desc', card).textContent = text?.desc ?? ''
    const owned = el('div', 'shop-card-owned', card)
    const buy = priceButton(card, '', () => callbacks.onBuy(item.id))
    return { id: item.id, price: item.price, card, buy, owned, shown: '' }
  })

  // ---- Weapon tab (upgrades for the equipped weapon) ----
  const weaponSection = el('div', 'shop-section shop-section--weapon', content)
  const weaponName = el('div', 'shop-weapon-name', weaponSection)
  const upgradeRow = el('div', 'shop-row', weaponSection)
  const upgradeCards: UpgradeCard[] = weaponUpgrades.map((up) => {
    const card = el('div', 'shop-card', upgradeRow)
    el('div', 'shop-card-icon', card).textContent = upgradeIcons[up.id] ?? '?'
    el('div', 'shop-card-name', card).textContent = strings.upgrades[up.id] ?? up.id
    const level = el('div', 'shop-card-level', card)
    const effect = el('div', 'shop-card-desc', card)
    const buy = priceButton(card, '', () => callbacks.onUpgrade(up.id))
    return {
      id: up.id,
      card,
      def: up,
      perLevel: up.perLevel,
      maxLevel: up.maxLevel,
      level,
      effect,
      buy,
      shown: '',
    }
  })

  // ---- Base tab (walls per side + turrets) ----
  const baseRow = el('div', 'shop-row shop-section shop-section--base', content)
  const sideCards: SideCard[] = SIDES.map((s) => {
    const card = el('div', 'shop-card shop-side-card', baseRow)
    el('div', 'shop-card-name', card).textContent = strings.wallSide(strings.sides[s] ?? s)
    const tierRow = el('div', 'shop-card-level', card)
    const icon = el('span', 'shop-side-icon', tierRow)
    const tier = el('span', '', tierRow)
    const barBox = el('div', 'shop-life', card)
    const bar = el('div', 'shop-life-fill', barBox)
    const actions = el('div', 'shop-side-actions', card)
    const upgrade = priceButton(actions, strings.upgrade, () => callbacks.onBase(`upgrade:${s}`))
    const repair = priceButton(actions, strings.repair, () => callbacks.onBase(`repair:${s}`))
    repair.button.classList.add('shop-repair')
    return { side: s, card, icon, tier, bar, upgrade, repair, shown: '' }
  })
  const turretCard = el('div', 'shop-card', baseRow)
  el('div', 'shop-card-icon', turretCard).textContent = baseIcons.turret
  el('div', 'shop-card-name', turretCard).textContent = strings.turret.name
  el('div', 'shop-card-desc', turretCard).textContent = strings.turret.desc
  const turretOwned = el('div', 'shop-card-owned', turretCard)
  const turretBuy = priceButton(turretCard, '', () => callbacks.onPlaceTurret())
  let shownTurret = ''

  let isOpen = false
  let tab: Tab = 'items'
  let shownCoins = -1
  let shownWeapon = ''
  let shownTime = ''

  const TITLES: Record<Tab, string> = {
    items: strings.tabItems,
    weapon: strings.tabWeapon,
    base: strings.tabBase,
  }

  function selectTab(next: Tab) {
    tab = next
    overlay.dataset.tab = next
    itemsTab.classList.toggle('active', next === 'items')
    weaponTab.classList.toggle('active', next === 'weapon')
    baseTab.classList.toggle('active', next === 'base')
    setText(title, TITLES[next])
    for (const row of content.querySelectorAll<HTMLElement>('.shop-row')) row.scrollLeft = 0
  }
  selectTab('items')

  function open() {
    isOpen = true
    overlay.classList.add('open')
  }
  function close() {
    isOpen = false
    overlay.classList.remove('open')
  }

  /** A card whose state moved forward after a purchase gets a "pop" + vibration. */
  const purchased = (card: HTMLElement) => {
    bump(card)
    haptics.tick()
  }

  function updateBase(world: World) {
    const hasBase = (world.map.slots?.length ?? 0) > 0
    baseTab.hidden = !hasBase
    if (!hasBase) {
      if (tab === 'base') selectTab('items')
      return
    }
    for (const c of sideCards) {
      const tier = world.sideTier[sideIndex(c.side)] ?? 1
      const life = sideLifeFraction(world, c.side)
      const up = canUpgradeSide(world, c.side)
      const fix = canRepairSide(world, c.side)
      const upPrice = upgradeSidePrice(world, c.side)
      const fixPrice = repairSidePrice(world, c.side)
      const key = `${tier}|${life.toFixed(3)}|${up}|${fix}|${upPrice}|${fixPrice}`
      if (key === c.shown) continue
      const [oldTier = '0', oldLife = '0'] = c.shown.split('|')
      if (c.shown && (tier > Number(oldTier) || life > Number(oldLife) + 1e-3)) purchased(c.card)
      c.shown = key
      setText(c.icon, baseIcons.tiers[tier] ?? '')
      setText(c.tier, strings.tiers[tier] ?? '')
      c.bar.style.width = `${Math.round(life * 100)}%`
      c.bar.classList.toggle('low', life < 0.35)
      c.upgrade.set(upPrice, up, strings.maxed)
      c.repair.set(fixPrice, fix, strings.intact)
    }
    const slots = world.map.turretSlots ?? []
    const placed = world.turrets.filter((t) => t.active).length
    const anyFree = SIDES.some((s) => canBuyTurret(world, s) === 'ok')
    const full = placed >= slots.length
    const key = `${placed}|${anyFree}|${world.turretDef.price}`
    if (key !== shownTurret) {
      shownTurret = key
      setText(turretOwned, placed > 0 ? strings.turretsPlaced(placed, slots.length) : '')
      turretBuy.set(world.turretDef.price, full ? 'full' : anyFree ? 'ok' : 'noCoins')
    }
  }

  return {
    get isOpen() {
      return isOpen
    },
    open,
    close,
    update(world) {
      // The shop only exists in the intermission.
      if (isOpen && world.round.phase !== 'intermission') close()
      if (!isOpen) return

      if (world.coins !== shownCoins) {
        if (shownCoins >= 0) bump(balance)
        shownCoins = world.coins
        setText(balanceValue, String(world.coins))
      }
      const time = formatTime(world.round.timer)
      if (time !== shownTime) {
        shownTime = time
        setText(timer, `⏱ ${time}`)
        timer.classList.toggle('urgent', world.round.timer <= 10)
      }

      for (const card of itemCards) {
        const result = canBuy(world, card.id)
        const count = world.inventory[card.id] ?? 0
        const key = `${result}|${count}`
        if (key === card.shown) continue
        if (card.shown && count > Number(card.shown.split('|')[1])) purchased(card.card)
        card.shown = key
        card.buy.set(card.price, result)
        setText(card.owned, count > 0 ? strings.owned(count) : '')
      }

      if (world.weapon.id !== shownWeapon) {
        shownWeapon = world.weapon.id
        setText(weaponName, `🔫 ${strings.weapons[world.weapon.id] ?? world.weapon.id}`)
        for (const card of upgradeCards) {
          card.shown = '' // new weapon: refresh levels
          card.card.hidden = !upgradeFitsWeapon(card.def, world.weapon)
        }
      }

      for (const card of upgradeCards) {
        if (card.card.hidden) continue
        const level = weaponLevel(world, card.id)
        const result = canUpgrade(world, card.id)
        const price = upgradePrice(world, card.id)
        const key = `${level}|${result}|${price}`
        if (key === card.shown) continue
        if (card.shown && level > Number(card.shown.split('|')[0])) purchased(card.card)
        card.shown = key
        const maxed = level >= card.maxLevel
        setText(card.level, strings.level(level, card.maxLevel))
        setText(
          card.effect,
          maxed
            ? upgradeEffect(card.id, card.perLevel, level)
            : `${upgradeEffect(card.id, card.perLevel, level)} → ${upgradeEffect(card.id, card.perLevel, level + 1)}`,
        )
        card.buy.set(price, result, strings.maxed)
      }

      updateBase(world)
    },
  }
}

/** Gold button with an optional label, a coin and the price ("Melhorar 🪙 30"). */
function priceButton(parent: HTMLElement, label: string, onClick: () => void): PriceButton {
  const b = button('shop-buy', parent, '', onClick)
  if (label) el('span', 'shop-buy-label', b).textContent = label
  const tag = el('span', 'shop-buy-price', b)
  const coin = coinIcon(tag)
  const value = el('span', '', tag)
  let shown = ''
  return {
    button: b,
    set(price, result, fullLabel = strings.full) {
      const key = `${price}|${result}|${fullLabel}`
      if (key === shown) return
      shown = key
      // Words instead of a price when it can never be bought right now.
      const word =
        result === 'full' ? fullLabel : result === 'unavailable' ? strings.comingSoon : ''
      coin.hidden = !!word
      setText(value, word || String(price))
      b.disabled = result !== 'ok'
      b.classList.toggle('word', !!word)
      b.classList.toggle('poor', result === 'noCoins')
    },
  }
}
