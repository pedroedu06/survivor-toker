import {
  getMod,
  levelProgress,
  MAX_EQUIPPED_MODS,
  MAX_WEAPON_LEVEL,
  type ModDef,
  type ModId,
  maxEquippedFor,
  modAt,
  rewardTrackFor,
  type WeaponLevelReward,
  weaponLevel,
  weaponRewardTrack,
} from '../data/weaponMods'
import type { WeaponDef, WeaponId } from '../data/weapons'
import type { MetaStore } from '../meta/save'
import { buyWeaponMod, equippedMods, ownsMod, toggleMod } from '../meta/weaponModsOwned'
import { weaponXp } from '../meta/weaponXp'
import { createWeaponShowcase, type WeaponShowcase } from '../render/weaponShowcase'
import type { WeaponTemplate } from '../render/weapons'
import { currencyIcon } from './currency'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { strings } from './strings'
import { weaponIconUrl } from './weaponBar'

export type WeaponModsPanel = {
  readonly root: HTMLElement
  readonly isOpen: boolean
  open(def: WeaponDef): void
  close(): void
  /** Supplies loaded 3D weapon templates; swaps 2D fallback for 3D immediately if open. */
  setWeaponModels(models: Map<WeaponId, WeaponTemplate> | null): void
  /** Called by the Arsenal's capture-phase key listener while this view is open. */
  handleKeyDown(e: KeyboardEvent, tabOrder: () => HTMLElement[]): void
}

type NodeState = 'reached' | 'current' | 'locked'

/** Mod slot ownership: level not reached, reached and for sale, or bought (equipped). */
type SlotState = 'locked' | 'buyable' | 'owned'

/** One of the 5 equip squares next to the weapon. */
type EquipSlot = {
  button: HTMLButtonElement
  img: HTMLImageElement
  nameEl: HTMLElement
  mod: ModId | null
}

type TrackNode = {
  entry: WeaponLevelReward
  tierEl: HTMLElement
  button: HTMLButtonElement
  slot: HTMLElement
  stateEl: HTMLElement
  iconEl: HTMLElement
  img: HTMLImageElement
  titleEl: HTMLElement
  subEl: HTMLElement
  /** The open weapon's mod at this level (none while the class has no mods yet). */
  mod: ModDef | null
}

const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`

/** Simple flat inline SVGs (24x24, `currentColor`) matching the lobby icon style. */
export const modIcons = {
  wrench: svg(
    '<path d="M21 7.2a5.5 5.5 0 0 1-7.4 5.1l-6.9 6.9a2.1 2.1 0 1 1-3-3l6.9-6.9A5.5 5.5 0 0 1 16.8 3l-3 3 2.2 2.2 3-3A5.5 5.5 0 0 1 21 7.2z" fill="currentColor"/>',
  ),
  back: svg(
    '<path d="M15.5 5 8.5 12l7 7" stroke="currentColor" stroke-width="2.8" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  lock: svg(
    '<rect x="5" y="10.5" width="14" height="10.5" rx="2" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="2.2" fill="none"/>',
  ),
} as const

/** How many mod slots PageUp / PageDown jump along the track. */
const PAGE_STEP = 5

/** How long the placeholder toast stays visible (ms). */
const TOAST_MS = 1400

const weaponName = (id: string) => strings.weapons[id] ?? id

/** Mod icons rendered from art/weapons/mods.blend (see agents/MODELS.md "Mod icons"). */
const MOD_ICONS = import.meta.glob<string>('./modIcons/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
export const modIconUrl = (id: string) => MOD_ICONS[`./modIcons/${id}.png`] ?? ''

const modText = (id: string) => strings.arsenal.modDefs[id] ?? { name: id, desc: '' }

/** Sets a mod icon on an <img> (hidden when the PNG is missing). */
function setModImg(img: HTMLImageElement, id: string | null) {
  const url = id ? modIconUrl(id) : ''
  if (img.getAttribute('src') !== url) {
    if (url) img.src = url
    else img.removeAttribute('src')
  }
  img.hidden = !url
}

const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches

/** Coin PNG + price (wallet coins), replacing the element's content. */
function setPrice(target: HTMLElement, price: number) {
  target.replaceChildren()
  target.classList.add('wmod-price')
  currencyIcon(target, 'coin')
  el('span', 'wmod-price-value', target).textContent = String(price)
}

function setPlainText(target: HTMLElement, text: string) {
  target.classList.remove('wmod-price')
  if (target.childElementCount > 0) target.replaceChildren()
  setText(target, text)
}

/**
 * Populates one reward slot from its track entry. Real rewards will add new `entry.status`
 * branches here without restructuring the node DOM or the track layout.
 */
function renderRewardSlot(node: TrackNode, owned: SlotState, equipped: boolean): string {
  const { entry, slot, iconEl, img, titleEl, subEl, mod } = node
  const m = strings.arsenal.mods
  if (mod) {
    // A real mod: its 3D icon, name and short effect; a lock badge while not reached.
    slot.dataset.status = 'mod'
    setModImg(img, mod.id)
    iconEl.innerHTML = owned === 'locked' ? modIcons.lock : ''
    const text = modText(mod.id)
    setText(titleEl, text.name)
    if (owned === 'buyable') setPrice(subEl, entry.price)
    else setPlainText(subEl, text.desc)
    return equipped ? m.equipped : owned === 'owned' ? m.equip : text.desc
  }
  // No mod on this slot yet: nothing to buy or equip, it only says what is coming.
  slot.dataset.status = entry.status
  setModImg(img, null)
  iconEl.innerHTML = owned === 'locked' ? modIcons.lock : modIcons.wrench
  setPlainText(subEl, m.levelShort(entry.level))
  setText(titleEl, m.underConstruction)
  return m.underConstruction
}

/**
 * Battle-pass style weapon progression track ("MODIFICAR" view inside the Arsenal).
 * Built once over `weaponRewardTrack` (one node per mod slot, `MOD_SLOT_COUNT`) and refreshed for whichever
 * weapon is opened. Owns no global key listener: the Arsenal forwards key events to `handleKeyDown`.
 */
export function createWeaponModsPanel(
  parent: HTMLElement,
  store: MetaStore,
  onClose: () => void,
  /** Called after a purchase changes the wallet (the Arsenal refreshes its balance). */
  onWalletChange: () => void = () => {},
): WeaponModsPanel {
  const m = strings.arsenal.mods
  const root = el('div', 'wmod', parent)
  root.hidden = true
  root.setAttribute('role', 'region')
  root.setAttribute('aria-label', m.title)

  // ---- Header: Back, weapon identity and equipped mods counter ----
  const header = el('div', 'wmod-header', root)
  const backButton = button('wmod-back', header, '', onClose)
  backButton.setAttribute('aria-label', m.back)
  backButton.dataset.key = m.keys.back
  const backIcon = el('span', 'wmod-back-icon', backButton)
  backIcon.innerHTML = modIcons.back
  backIcon.setAttribute('aria-hidden', 'true')
  el('span', 'wmod-back-label', backButton).textContent = m.back

  const weaponBox = el('div', 'wmod-weapon', header)
  const weaponIcon = el('img', 'wmod-weapon-icon', weaponBox)
  weaponIcon.alt = ''
  weaponIcon.draggable = false
  const weaponTitle = el('h2', 'wmod-weapon-name', weaponBox)

  const counterBadge = el('div', 'wmod-showcase-count', header)
  const counterIcon = el('span', 'wmod-showcase-count-icon', counterBadge)
  counterIcon.innerHTML = modIcons.wrench
  counterIcon.setAttribute('aria-hidden', 'true')
  const counterText = el('span', 'wmod-showcase-count-text', counterBadge)

  // ---- Showcase: 3D weapon model (or 2D fallback) surrounded by placeholder mod slots ----
  const showcaseEl = el('section', 'wmod-showcase', root)
  const showcaseBg = el('div', 'wmod-showcase-bg', showcaseEl)
  showcaseBg.setAttribute('aria-hidden', 'true')
  el('div', 'wmod-showcase-grid', showcaseBg)
  const rings = el('div', 'wmod-showcase-rings', showcaseBg)
  el('span', 'wmod-showcase-ring wmod-showcase-ring--outer', rings)
  el('span', 'wmod-showcase-ring wmod-showcase-ring--inner', rings)

  const stageEl = el('div', 'wmod-showcase-stage', showcaseEl)
  const viewportEl = el('div', 'wmod-showcase-viewport', stageEl)
  const fallbackImg = el('img', 'wmod-showcase-fallback', stageEl)
  fallbackImg.alt = ''
  fallbackImg.draggable = false

  const slotsWrap = el('div', 'wmod-showcase-slots', showcaseEl)
  const leftCol = el('div', 'wmod-showcase-col wmod-showcase-col--left', slotsWrap)
  const rightCol = el('div', 'wmod-showcase-col wmod-showcase-col--right', slotsWrap)

  // ---- XP progress bar (between showcase and track) ----
  const progressBox = el('div', 'wmod-progress', root)
  const progressMeta = el('div', 'wmod-progress-meta', progressBox)
  const levelText = el('span', 'wmod-level', progressMeta)
  const xpText = el('span', 'wmod-xp-text', progressMeta)
  const xpBar = el('div', 'wmod-xpbar', progressBox)
  xpBar.setAttribute('role', 'progressbar')
  xpBar.setAttribute('aria-valuemin', '0')
  const xpFill = el('div', 'wmod-xpbar-fill', xpBar)
  /** Name and effect of the last mod touched (or a hint), above the track. */
  const descEl = el('div', 'wmod-desc', progressBox)
  descEl.setAttribute('aria-live', 'polite')

  // ---- Horizontal scrollable battle-pass track ----
  const trackWrap = el('div', 'wmod-track-wrap', root)
  trackWrap.dataset.key = m.keys.track
  const track = el('div', 'wmod-track', trackWrap)
  track.setAttribute('role', 'group')

  track.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) <= Math.abs(e.deltaX)) return
      if (track.scrollWidth <= track.clientWidth) return
      e.preventDefault()
      track.scrollLeft += e.deltaY
    },
    { passive: false },
  )

  const toastEl = el('div', 'wmod-toast', root)
  toastEl.setAttribute('role', 'status')
  let toastTimer = 0

  let isOpen = false
  /** Index into `nodes` of the one track item currently in the tab order. */
  let roving = 0
  let scrollRaf = 0
  let currentWeapon: WeaponDef | null = null
  let weaponModels: Map<WeaponId, WeaponTemplate> | null = null
  let showcase: WeaponShowcase | null = null
  /** Slot index waiting for the confirming second tap (-1 = none). */
  let armed = -1
  /** Ownership state of each slot for the open weapon. */
  let slotStates: SlotState[] = []

  function disposeShowcase() {
    showcase?.dispose()
    showcase = null
    fallbackImg.hidden = false
    stageEl.classList.remove('wmod-showcase-stage--3d')
  }

  function syncShowcase() {
    if (!isOpen || !currentWeapon) return
    const id = currentWeapon.id
    const url = weaponIconUrl(id)
    if (fallbackImg.getAttribute('src') !== url) fallbackImg.src = url

    if (!weaponModels?.has(id)) {
      disposeShowcase()
      return
    }

    if (!showcase) {
      try {
        showcase = createWeaponShowcase(viewportEl)
      } catch {
        showcase = null
      }
    }

    const shown3d = showcase ? showcase.show(id, weaponModels) : false
    fallbackImg.hidden = shown3d
    stageEl.classList.toggle('wmod-showcase-stage--3d', shown3d)
  }

  function showToast(text: string) {
    haptics.tick()
    setText(toastEl, text)
    toastEl.classList.add('show')
    window.clearTimeout(toastTimer)
    toastTimer = window.setTimeout(() => toastEl.classList.remove('show'), TOAST_MS)
  }

  function setRoving(index: number) {
    if (nodes.length === 0) return
    roving = Math.min(nodes.length - 1, Math.max(0, index))
    nodes.forEach((n, i) => {
      n.button.tabIndex = i === roving ? 0 : -1
    })
  }

  function scrollNodeIntoView(index: number, behavior: ScrollBehavior) {
    const node = nodes[index]?.button
    if (!node) return
    const target = node.offsetLeft + node.offsetWidth / 2 - track.clientWidth / 2
    const maxScroll = Math.max(0, track.scrollWidth - track.clientWidth)
    const left = Math.min(maxScroll, Math.max(0, target))
    if (typeof track.scrollTo === 'function') {
      track.scrollTo({ left, behavior })
    } else {
      track.scrollLeft = left
    }
  }

  function focusNode(index: number, behavior: ScrollBehavior = 'smooth') {
    const clamped = Math.min(nodes.length - 1, Math.max(0, index))
    const node = nodes[clamped]?.button
    if (!node) return
    setRoving(clamped)
    node.focus({ preventScroll: true })
    scrollNodeIntoView(clamped, behavior)
  }

  const activeNode = () => nodes.findIndex((n) => n.button === document.activeElement)

  function setArmed(index: number) {
    armed = index
    nodes.forEach((n, i) => {
      n.button.classList.toggle('wmod-node--armed', i === armed)
    })
  }

  /** Shows a mod's name and effect above the track (or the hint when none). */
  function describe(mod: ModDef | null) {
    if (!mod) {
      setText(descEl, currentHasMods() ? m.tapToEquip : '')
      return
    }
    const t = modText(mod.id)
    setText(descEl, `${t.name} · ${t.desc}`)
  }

  const currentHasMods = () => nodes.some((n) => n.mod !== null)

  /** A copy of the node's icon flies into the equip square (skipped with reduced motion). */
  function flyToSlot(node: TrackNode, modId: ModId) {
    const target = equipSlots.find((sl) => sl.mod === modId)
    if (!target || reducedMotion() || typeof node.img.animate !== 'function') return
    const from = node.img.getBoundingClientRect()
    const to = target.img.getBoundingClientRect()
    if (from.width === 0 || to.width === 0) return
    const ghost = el('img', 'wmod-fly', root)
    ghost.src = node.img.src
    ghost.alt = ''
    Object.assign(ghost.style, {
      left: `${from.left}px`,
      top: `${from.top}px`,
      width: `${from.width}px`,
      height: `${from.height}px`,
    })
    const dx = to.left + to.width / 2 - (from.left + from.width / 2)
    const dy = to.top + to.height / 2 - (from.top + from.height / 2)
    const k = to.width / from.width
    target.button.classList.add('wmod-equip--incoming')
    const anim = ghost.animate(
      [
        { transform: 'translate(0, 0) scale(1)', opacity: 1 },
        {
          transform: `translate(${dx * 0.5}px, ${dy * 0.5 - 30}px) scale(${(1 + k) / 2 + 0.15})`,
          opacity: 1,
          offset: 0.55,
        },
        { transform: `translate(${dx}px, ${dy}px) scale(${k})`, opacity: 0.9 },
      ],
      { duration: 420, easing: 'cubic-bezier(.3,.7,.4,1)' },
    )
    const done = () => {
      ghost.remove()
      target.button.classList.remove('wmod-equip--incoming')
      target.button.classList.add('wmod-equip--landed')
      window.setTimeout(() => target.button.classList.remove('wmod-equip--landed'), 260)
    }
    anim.onfinish = done
    anim.oncancel = done
  }

  /** Equips / unequips a bought mod and explains the result. */
  function toggle(mod: ModDef, node: TrackNode | null) {
    if (!currentWeapon) return
    const before = equippedMods(store, currentWeapon.id)
    const result = toggleMod(store, currentWeapon.id, mod.id)
    const name = modText(mod.id).name
    if (result === 'full') {
      showToast(m.modsFull(maxEquippedFor(currentWeapon)))
      return
    }
    render(currentWeapon)
    if (result === 'equipped' || result === 'swapped') {
      haptics.tick()
      if (node) flyToSlot(node, mod.id)
      const old = before.find((id) => getMod(id)?.group === mod.group && id !== mod.id)
      showToast(
        result === 'swapped' && old ? m.swappedMod(name, modText(old).name) : m.equippedMod(name),
      )
    } else if (result === 'unequipped') {
      showToast(m.unequippedMod(name))
    }
  }

  /** Shared by track nodes and showcase slots: buy (two taps) when for sale, else explain. */
  function activateSlot(index: number) {
    const node = nodes[index]
    const entry = node?.entry
    if (!entry || !currentWeapon || !node) return
    describe(node.mod)
    if (!node.mod) {
      // A slot without a mod yet is never sold (coins for nothing) nor equipped.
      setArmed(-1)
      showToast(m.underConstruction)
      return
    }
    const state = slotStates[index] ?? 'locked'
    if (state === 'locked') {
      setArmed(-1)
      showToast(m.reachLevel(entry.level))
      return
    }
    if (state === 'owned') {
      setArmed(-1)
      if (node.mod) toggle(node.mod, node)
      else showToast(m.underConstruction)
      return
    }
    if (armed !== index) {
      setArmed(index)
      showToast(m.confirmBuy(entry.price))
      return
    }
    setArmed(-1)
    const result = buyWeaponMod(store, currentWeapon.id, entry.level)
    if (result === 'ok') {
      onWalletChange()
      // A bought mod goes straight onto the weapon when a square is free.
      if (
        node.mod &&
        equippedMods(store, currentWeapon.id).length < maxEquippedFor(currentWeapon)
      ) {
        toggle(node.mod, node)
      } else {
        render(currentWeapon)
        showToast(node.mod ? m.boughtMod : m.bought)
      }
    } else if (result === 'insufficient') {
      showToast(m.notEnoughCoins)
    } else {
      render(currentWeapon)
    }
  }

  function activateNode(index: number) {
    setRoving(index)
    activateSlot(index)
  }

  /** Tapping a filled square takes the mod off; an empty one explains how to fill it. */
  function activateEquipSlot(index: number) {
    const slot = equipSlots[index]
    if (!slot || !currentWeapon) return
    setArmed(-1)
    const mod = slot.mod ? getMod(slot.mod) : undefined
    if (!mod) {
      describe(null)
      showToast(currentHasMods() ? m.tapToEquip : m.underConstruction)
      return
    }
    describe(mod)
    toggle(mod, null)
  }

  // Up to 5 equip squares around the weapon; `render` shows the weapon's count and splits them
  // between the sides (5: 3 + 2, melee 3: 2 + 1).
  const equipSlots: EquipSlot[] = Array.from({ length: MAX_EQUIPPED_MODS }, (_, i) => {
    const slotBtn = button('wmod-equip', leftCol, '', () => activateEquipSlot(i))
    const frame = el('span', 'wmod-equip-frame', slotBtn)
    const img = el('img', 'wmod-equip-img', frame)
    img.alt = ''
    img.draggable = false
    img.hidden = true
    el('span', 'wmod-equip-plus', frame).textContent = '+'
    const nameEl = el('span', 'wmod-equip-name', slotBtn)
    return { button: slotBtn, img, nameEl, mod: null }
  })

  // Build one node per entry of the longest track (guns: levels 5..50); a weapon with a shorter
  // track (melee: 10..50) hides the extra nodes, see `render`.
  const allNodes: TrackNode[] = weaponRewardTrack.map((entry, i) => {
    const nodeBtn = button('wmod-node', track, '', () => activateNode(i))
    nodeBtn.dataset.level = String(entry.level)

    const rail = el('span', 'wmod-rail', nodeBtn)
    rail.setAttribute('aria-hidden', 'true')
    el('span', 'wmod-rail-line wmod-rail-line--left', rail)
    const tierEl = el('span', 'wmod-tier', rail)
    tierEl.textContent = String(entry.level)
    el('span', 'wmod-rail-line wmod-rail-line--right', rail)

    const slot = el('span', 'wmod-slot', nodeBtn)
    const stateEl = el('span', 'wmod-slot-state', slot)
    const art = el('span', 'wmod-slot-art', slot)
    const img = el('img', 'wmod-slot-img', art)
    img.alt = ''
    img.draggable = false
    img.hidden = true
    const iconEl = el('span', 'wmod-slot-icon', art)
    iconEl.setAttribute('aria-hidden', 'true')
    const titleEl = el('span', 'wmod-slot-title', slot)
    const subEl = el('span', 'wmod-slot-sub', slot)

    nodeBtn.addEventListener('focus', () => {
      setRoving(i)
      describe(nodes[i]?.mod ?? null)
    })
    return {
      entry,
      tierEl,
      button: nodeBtn,
      slot,
      stateEl,
      iconEl,
      img,
      titleEl,
      subEl,
      mod: null,
    }
  })
  /** The nodes of the open weapon's track (a prefix of `allNodes`). */
  let nodes: TrackNode[] = allNodes

  /** Fills every label, slot and node for `def` (no focus or scroll changes). */
  function render(def: WeaponDef): number {
    const name = weaponName(def.id)
    const xp = weaponXp(store, def.id)
    const level = weaponLevel(xp)
    const progress = levelProgress(xp)
    // The weapon's own track: guns 10 slots, melee 5 (the extra nodes are hidden).
    const levels = rewardTrackFor(def)
    allNodes.forEach((n, i) => {
      const entry = levels[i]
      n.button.hidden = !entry
      // Inline too, so no stylesheet rule giving `.wmod-node` a display can bring it back.
      n.button.style.display = entry ? '' : 'none'
      // The last shown node ends the rail line (the hidden ones after it are still children).
      n.button.classList.toggle('wmod-node--last', i === levels.length - 1)
      if (!entry || n.entry === entry) return
      n.entry = entry
      n.button.dataset.level = String(entry.level)
      setText(n.tierEl, String(entry.level))
    })
    nodes = allNodes.slice(0, levels.length)
    slotStates = levels.map((entry) =>
      ownsMod(store, def.id, entry.level) ? 'owned' : entry.level <= level ? 'buyable' : 'locked',
    )

    // Header: weapon icon and name; XP progress bar below the showcase.
    const url = weaponIconUrl(def.id)
    if (weaponIcon.getAttribute('src') !== url) weaponIcon.src = url
    setText(weaponTitle, name)
    showcaseEl.setAttribute('aria-label', m.showcaseLabel(name))
    setText(levelText, m.levelOf(level, MAX_WEAPON_LEVEL))
    setText(
      xpText,
      progress.maxed ? m.maxLevel : m.xpProgress(progress.xpIntoLevel, progress.xpForNext),
    )

    // Equip squares: the weapon's equipped mods in order, the rest empty.
    for (const n of nodes) n.mod = modAt(def, n.entry.level) ?? null
    const equipped = equippedMods(store, def.id)
    const hasMods = nodes.some((n) => n.mod !== null)
    showcaseEl.classList.toggle('wmod-showcase--nomods', !hasMods)
    const maxEquipped = maxEquippedFor(def)
    const half = Math.ceil(maxEquipped / 2)
    equipSlots.forEach((slot, i) => {
      const shown = i < maxEquipped
      slot.button.style.display = shown ? '' : 'none'
      const col = i < half ? leftCol : rightCol
      if (slot.button.parentElement !== col) col.append(slot.button)
      const id = equipped[i] ?? null
      slot.mod = id
      slot.button.classList.toggle('wmod-equip--filled', id !== null)
      slot.button.disabled = !hasMods
      setModImg(slot.img, id)
      const name = id ? modText(id).name : ''
      setText(slot.nameEl, id ? name : m.emptySlot)
      slot.button.setAttribute(
        'aria-label',
        id ? m.equipSlotLabel(i + 1, name) : m.equipSlotEmptyLabel(i + 1),
      )
    })
    setText(counterText, hasMods ? m.equipCount(equipped.length, maxEquipped) : m.underConstruction)

    const fillFraction = progress.maxed ? 1 : Math.min(1, Math.max(0, progress.fraction))
    xpFill.style.setProperty('--p', String(fillFraction))
    xpBar.classList.toggle('wmod-xpbar--maxed', progress.maxed)
    xpBar.setAttribute('aria-valuemax', String(progress.xpForNext))
    xpBar.setAttribute('aria-valuenow', String(progress.xpIntoLevel))
    xpBar.setAttribute('aria-label', m.xpBarLabel(name, level, MAX_WEAPON_LEVEL))
    track.setAttribute('aria-label', m.trackLabel(name))

    // Track nodes (one per mod slot): unlocked slots are reached, the next one to unlock is
    // current, the rest are locked. At max level every slot is reached.
    const nextIndex = nodes.findIndex((n) => n.entry.level > level)
    nodes.forEach((node, i) => {
      const state: NodeState =
        i === nextIndex ? 'current' : node.entry.level <= level ? 'reached' : 'locked'
      node.button.dataset.state = state
      node.button.classList.toggle('wmod-node--reached', state === 'reached')
      node.button.classList.toggle('wmod-node--current', state === 'current')
      node.button.classList.toggle('wmod-node--locked', state === 'locked')
      if (state === 'current') node.button.setAttribute('aria-current', 'step')
      else node.button.removeAttribute('aria-current')

      const owned = slotStates[i] ?? 'locked'
      const isOn = node.mod !== null && equipped.includes(node.mod.id)
      node.button.classList.toggle('wmod-node--buyable', owned === 'buyable' && node.mod !== null)
      node.button.classList.toggle('wmod-node--owned', owned === 'owned' && node.mod !== null)
      node.button.classList.toggle('wmod-node--equipped', isOn)
      const stateLabel = !node.mod
        ? m.comingSoon
        : owned === 'buyable'
          ? m.buy
          : owned === 'owned'
            ? node.mod && !isOn
              ? m.equip
              : m.equipped
            : state === 'current'
              ? m.currentLevel
              : m.locked
      setText(node.stateEl, stateLabel)
      const rewardStatus = renderRewardSlot(node, owned, isOn)
      node.button.setAttribute(
        'aria-label',
        owned === 'buyable' && node.mod
          ? m.slotBuyLabel(node.entry.level, node.entry.price)
          : node.mod
            ? m.modNodeLabel(
                node.entry.level,
                modText(node.mod.id).name,
                stateLabel,
                modText(node.mod.id).desc,
              )
            : m.nodeLabel(node.entry.level, stateLabel, rewardStatus),
      )
    })
    currentWeapon = def
    setArmed(-1)
    return nextIndex
  }

  function open(def: WeaponDef) {
    const nextIndex = render(def)
    describe(null)
    // Focus the first slot for sale, else the next one to unlock.
    const buyIndex = slotStates.indexOf('buyable')
    const currentIndex =
      buyIndex !== -1 ? buyIndex : nextIndex === -1 ? nodes.length - 1 : nextIndex
    setRoving(currentIndex)
    isOpen = true
    root.hidden = false
    window.clearTimeout(toastTimer)
    toastEl.classList.remove('show')
    syncShowcase()

    nodes[roving]?.button.focus({ preventScroll: true })
    cancelAnimationFrame(scrollRaf)
    scrollRaf = requestAnimationFrame(() => scrollNodeIntoView(roving, 'auto'))
  }

  function close() {
    if (!isOpen) return
    isOpen = false
    currentWeapon = null
    setArmed(-1)
    disposeShowcase()
    root.hidden = true
    cancelAnimationFrame(scrollRaf)
    window.clearTimeout(toastTimer)
    toastEl.classList.remove('show')
  }

  function setWeaponModels(models: Map<WeaponId, WeaponTemplate> | null) {
    weaponModels = models
    if (isOpen) syncShowcase()
  }

  function handleKeyDown(e: KeyboardEvent, tabOrder: () => HTMLElement[]) {
    const key = e.key

    if (key === 'Escape') {
      e.preventDefault()
      if (!e.repeat) onClose()
      return
    }

    const active = document.activeElement
    const inside = !!active && root.contains(active)

    if (key === 'Tab') {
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

    if (
      key === 'ArrowLeft' ||
      key === 'ArrowRight' ||
      key === 'ArrowUp' ||
      key === 'ArrowDown' ||
      key === 'Home' ||
      key === 'End' ||
      key === 'PageUp' ||
      key === 'PageDown'
    ) {
      e.preventDefault()
      const at = activeNode()
      if (at < 0) {
        focusNode(roving, 'smooth')
        return
      }
      const last = nodes.length - 1
      let to = at
      if (key === 'Home') to = 0
      else if (key === 'End') to = last
      else if (key === 'ArrowRight' || key === 'ArrowDown') to = at + 1
      else if (key === 'ArrowLeft' || key === 'ArrowUp') to = at - 1
      else if (key === 'PageDown') to = at + PAGE_STEP
      else if (key === 'PageUp') to = at - PAGE_STEP
      focusNode(Math.min(last, Math.max(0, to)), 'smooth')
      return
    }

    if ((key === 'Enter' || key === ' ') && !inside) {
      e.preventDefault()
      focusNode(roving, 'smooth')
    }
  }

  return {
    root,
    get isOpen() {
      return isOpen
    },
    open,
    close,
    setWeaponModels,
    handleKeyDown,
  }
}
