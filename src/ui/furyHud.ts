import type { World } from '../core/world'
import { FURY_COOLDOWN } from '../data/weaponMods'
import { canFury } from '../systems/melee'
import { pressButton, setText } from './dom'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { strings } from './strings'

export type FuryHud = { update(world: World): void }

/**
 * Pirate's fury button (cutlass mod): a round button in the action arc, only while the fury
 * cutlass is in hand during a round. While it recharges it shows the seconds left and a ring
 * filling up (`--p`), and is greyed out.
 */
export function createFuryHud(arc: HTMLElement, onPress: () => void): FuryHud {
  const button = pressButton('fury-button', arc, '', () => {
    haptics.tick()
    onPress()
  })
  button.dataset.key = HOTKEY_LABELS.special
  button.setAttribute('aria-label', strings.fury)
  button.hidden = true
  const icon = document.createElement('span')
  icon.className = 'fury-icon'
  icon.textContent = '🏴‍☠️'
  const label = document.createElement('span')
  label.className = 'fury-label'
  button.append(icon, label)

  let shown = ''
  return {
    update(world) {
      const w = world.weapon
      const has = w.kind === 'melee' && w.special?.fury === true
      const visible = has && world.round.phase === 'active'
      const cd = world.player.furyCooldown
      const ready = visible && canFury(world)
      const secs = Math.ceil(cd)
      const key = visible ? `${ready}|${secs}` : ''
      if (key !== shown) {
        shown = key
        button.hidden = !visible
        button.disabled = !ready
        setText(label, ready || cd <= 0 ? strings.furyShort : `${secs}s`)
      }
      if (visible) button.style.setProperty('--p', String(1 - cd / FURY_COOLDOWN))
    },
  }
}
