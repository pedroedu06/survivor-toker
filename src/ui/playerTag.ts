import type { World } from '../core/world'
import { el } from './dom'

/** Projects a world point to the screen (CSS px). */
export type WorldToScreen = (x: number, y: number, z: number, out: { x: number; y: number }) => void

export type PlayerTag = {
  /** Call after rendering (the camera is up to date). `x/z` = interpolated player position. */
  update(world: World, x: number, z: number): void
}

/** World heights (m) where the tag sits: above the head and at the feet. */
const HEAD_Y = 1.25
const FEET_Y = -0.05
/** Up to this many rounds the magazine shows one pip per round; above it, a continuous bar. */
const MAX_PIPS = 12

/**
 * Brawl Stars style info that follows the player: shield + health bar over the head, ammo pips
 * under the feet (a progress bar while reloading). DOM elements positioned every frame.
 */
export function createPlayerTag(parent: HTMLElement, project: WorldToScreen): PlayerTag {
  const root = el('div', 'ptag', parent)
  const vitals = el('div', 'ptag-vitals', root)
  const shield = el('div', 'ptag-bar ptag-bar--shield', vitals)
  const shieldFill = el('div', 'ptag-fill', shield)
  const health = el('div', 'ptag-bar ptag-bar--health', vitals)
  const healthFill = el('div', 'ptag-fill', health)

  const ammo = el('div', 'ptag-ammo', root)
  const pipsBox = el('div', 'ptag-pips', ammo)
  const pips: HTMLElement[] = []
  const ammoBar = el('div', 'ptag-ammobar', ammo)
  const ammoFill = el('div', 'ptag-fill', ammoBar)

  const head = { x: 0, y: 0 }
  const feet = { x: 0, y: 0 }
  let shownMag = -1
  let shownAmmo = -1
  let shownShield = -1
  let shownHealth = -1
  let shownMaxHealth = -1
  let shownReload = -1
  let shownVisible = true
  let shownMode = ''

  const setPips = (mag: number) => {
    pipsBox.textContent = ''
    pips.length = 0
    if (mag > MAX_PIPS) return
    for (let i = 0; i < mag; i++) pips.push(el('span', 'ptag-pip', pipsBox))
  }

  return {
    update(world, x, z) {
      const r = world.round
      const p = world.player
      const visible = r.number > 0 && r.phase !== 'failed'
      if (visible !== shownVisible) {
        shownVisible = visible
        root.hidden = !visible
      }
      if (!visible) return

      project(x, HEAD_Y, z, head)
      project(x, FEET_Y, z, feet)
      vitals.style.transform = `translate(${head.x}px, ${head.y}px) translate(-50%, -100%)`
      ammo.style.transform = `translate(${feet.x}px, ${feet.y}px) translate(-50%, 0)`

      // Vitals: hidden between rounds when everything is full (cleaner screen).
      const s = Math.ceil(p.shield)
      const h = Math.ceil(p.hp)
      if (s !== shownShield) {
        shownShield = s
        shieldFill.style.width = `${(s / world.playerDef.maxShield) * 100}%`
        shield.classList.toggle('empty', s <= 0)
      }
      if (h !== shownHealth || p.maxHp !== shownMaxHealth) {
        shownHealth = h
        shownMaxHealth = p.maxHp
        healthFill.style.width = `${(h / p.maxHp) * 100}%`
        health.classList.toggle('low', h <= p.maxHp * 0.3)
      }
      const full = s >= world.playerDef.maxShield && h >= p.maxHp
      vitals.classList.toggle('quiet', r.phase === 'intermission' && full)

      // Ammo: pips (small magazines) or a bar; a filling bar while reloading.
      const w = world.weapon
      if (w.magSize !== shownMag) {
        shownMag = w.magSize
        shownAmmo = -1
        setPips(w.magSize)
      }
      const reloading = p.reloadTimer > 0
      const mode =
        w.kind === 'melee' ? 'none' : reloading ? 'reload' : w.magSize > MAX_PIPS ? 'bar' : 'pips'
      if (mode !== shownMode) {
        shownMode = mode
        ammo.dataset.mode = mode
      }
      if (reloading) {
        const k = Math.round((1 - p.reloadTimer / p.reloadTime) * 40) / 40
        if (k !== shownReload) {
          shownReload = k
          ammoFill.style.width = `${k * 100}%`
        }
        shownAmmo = -1
      } else if (p.ammo !== shownAmmo) {
        shownAmmo = p.ammo
        shownReload = -1
        ammo.classList.toggle('empty', p.ammo === 0)
        if (mode === 'pips') {
          for (let i = 0; i < pips.length; i++) pips[i]?.classList.toggle('spent', i >= p.ammo)
        } else {
          ammoFill.style.width = `${(p.ammo / w.magSize) * 100}%`
        }
      }
    },
  }
}
