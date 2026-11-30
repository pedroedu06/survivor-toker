import type { World } from '../core/world'
import { RARITIES } from '../data/box'
import { SWAP_TIME } from '../data/weapons'
import { el, pressButton, setText } from './dom'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { strings } from './strings'

/** White silhouettes made from art/weapons/previews (see agents/MODELS.md "HUD icons"). */
const ICONS = import.meta.glob<string>('./weaponIcons/*.png', {
  eager: true,
  query: '?url',
  import: 'default',
})
export const weaponIconUrl = (id: string) => ICONS[`./weaponIcons/${id}.png`] ?? ''

export type WeaponBar = { update(world: World): void }

/**
 * Weapon bar (bottom center, shooter style): one slanted slot per loadout slot
 * [primary, secondary, melee] with the weapon silhouette and its magazine. The equipped slot is
 * wide and lit, with its name on top; the others are smaller. One touch switches (pointerdown,
 * so it works with another finger on a stick). PC: Q / mouse wheel cycle.
 */
export function createWeaponBar(parent: HTMLElement, onSwitch: (slot: number) => void): WeaponBar {
  const root = el('div', 'wbar', parent)
  const slots = [0, 1, 2].map((slot) => {
    const b = pressButton('wbar-slot', root, '', () => {
      if (b.classList.contains('active')) return
      haptics.tick()
      onSwitch(slot)
    })
    b.dataset.slot = String(slot)
    const name = el('span', 'wbar-name', b)
    const icon = el('img', 'wbar-icon', b)
    icon.alt = ''
    icon.draggable = false
    const ammo = el('span', 'wbar-ammo', b)
    const swap = el('span', 'wbar-swap', b)
    return { b, name, icon, ammo, swap, key: '' }
  })
  if (HOTKEY_LABELS.nextWeapon) root.dataset.key = HOTKEY_LABELS.nextWeapon
  let shownSwap = -1

  return {
    update(world) {
      const p = world.player
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]
        const w = world.loadout[i]
        if (!s) continue
        if (!w) {
          s.b.hidden = true
          continue
        }
        const active = i === p.slot
        const ammo = active ? p.ammo : (p.slotAmmo[i] ?? 0)
        const melee = w.kind === 'melee'
        const reloading = active && p.reloadTimer > 0
        const rarity = world.slotRarity[i] ?? 'common'
        const key = `${w.id}|${active}|${ammo}|${reloading}|${rarity}`
        if (key === s.key) continue
        s.key = key
        s.b.hidden = false
        s.b.classList.toggle('active', active)
        // Box weapons show their rarity color (common keeps the normal look).
        s.b.classList.toggle('rare', rarity !== 'common')
        s.b.style.setProperty('--rarity', RARITIES[rarity].color)
        s.b.setAttribute('aria-label', strings.weapons[w.id] ?? w.id)
        s.b.setAttribute('aria-pressed', String(active))
        setText(s.name, strings.weapons[w.id] ?? w.id)
        const url = weaponIconUrl(w.id)
        if (s.icon.getAttribute('src') !== url) s.icon.src = url
        s.ammo.replaceChildren()
        if (melee) {
          s.ammo.textContent = '∞'
        } else {
          el('b', '', s.ammo).textContent = reloading ? '…' : String(ammo)
          el('span', 'wbar-reserve', s.ammo).textContent = ' | ∞'
        }
        const empty = !melee && ammo === 0 && !reloading
        s.b.classList.toggle('empty', empty)
        s.b.classList.toggle('low', !melee && !empty && ammo <= Math.ceil(w.magSize * 0.25))
      }
      // Switch progress: a bar filling under the newly equipped slot.
      const swap = p.swapTimer > 0 ? Math.round((1 - p.swapTimer / SWAP_TIME) * 20) / 20 : 1
      if (swap !== shownSwap) {
        shownSwap = swap
        root.style.setProperty('--swap', String(swap))
        root.classList.toggle('swapping', swap < 1)
      }
    },
  }
}
