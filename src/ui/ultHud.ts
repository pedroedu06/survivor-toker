import type { World } from '../core/world'
import type { UltDef } from '../data/ults'
import { canUlt } from '../systems/ult'
import { pressButton } from './dom'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { strings } from './strings'

export type UltHud = { update(world: World): void }

const ICONS: Record<UltDef['kind'], string> = { dash: '⚔️', bullets: '🎯', cards: '🃏', spin: '🏴‍☠️' }

/** Ult button: shows up in the action arc once enough zombies were killed. */
export function createUltHud(arc: HTMLElement, onPress: () => void): UltHud {
  const button = pressButton('ult-button', arc, '', () => {
    haptics.tick()
    onPress()
  })
  button.dataset.key = HOTKEY_LABELS.ult
  button.setAttribute('aria-label', strings.ult)
  button.hidden = true
  const icon = document.createElement('span')
  icon.className = 'ult-icon'
  const label = document.createElement('span')
  label.className = 'ult-label'
  label.textContent = strings.ultShort
  button.append(icon, label)

  let shown = false
  return {
    update(world) {
      const ready = canUlt(world)
      if (ready === shown) return
      shown = ready
      button.hidden = !ready
      const def = world.character?.ult
      if (ready && def) icon.textContent = ICONS[def.kind]
    },
  }
}
