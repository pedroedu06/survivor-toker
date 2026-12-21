import type { World } from '../core/world'
import { activeUlt } from '../systems/ult'
import { el } from './dom'

export type UltOverlay = { update(world: World): void }

/** Brown "dead eye" screen while an ult slows time down (John). */
export function createUltOverlay(parent: HTMLElement): UltOverlay {
  const overlay = el('div', 'ult-overlay', parent)
  let shown = false
  return {
    update(world) {
      const def = activeUlt(world)
      const on = def !== null && def.timeScale < 1 && world.round.phase !== 'failed'
      if (on === shown) return
      shown = on
      overlay.classList.toggle('on', on)
    },
  }
}
