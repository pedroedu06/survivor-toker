import type { World } from '../core/world'
import { button, coinIcon, el, setText } from './dom'
import { HOTKEY_LABELS } from './hotkeys'
import { itemIcons } from './icons'
import { strings } from './strings'

/** Inventory items with a quick-use button during a round (keys 1, 2, 3 on PC). */
export const POTIONS = ['healthPotion', 'speedPotion', 'damagePotion'] as const

/** How long the "Round N" banner stays on screen, in ms. */
const BANNER_MS = 2000
/** Delay before showing the failed overlay on death so the fall + smoke play out (characters.ts). */
const DEATH_OVERLAY_DELAY_MS = 3250

export type HudCallbacks = {
  onSkip(): void
  onPlayAgain(): void
  onOpenShop(): void
  onUseItem(id: string): void
  onReload(): void
  onToggleAutoFire(): void
}

export type Hud = {
  /** Call once per rendered frame. Only touches the DOM when a shown value changes. */
  update(world: World, now: number): void
}

/** Formats seconds as m:ss (rounded up, so 0:00 only shows when time is really over). */
export function formatTime(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s < 10 ? '0' : ''}${s}`
}

export function createHud(parent: HTMLElement, callbacks: HudCallbacks): Hud {
  const root = el('div', 'hud', parent)

  const top = el('div', 'hud-top', root)
  const roundLabel = el('div', 'hud-round', top)
  const timerLabel = el('div', 'hud-timer', top)
  const zombiesLabel = el('div', 'hud-zombies', top)

  const bars = el('div', 'hud-bars', root)
  const shieldBar = createBar(bars, 'hud-bar--shield', strings.shield)
  const healthBar = createBar(bars, 'hud-bar--health', strings.health)

  const coins = el('div', 'hud-coins', root)
  coinIcon(coins)
  const coinsValue = el('span', 'hud-coins-value', coins)

  const banner = el('div', 'hud-banner', root)

  const intermission = el('div', 'hud-intermission', root)
  const clearedLabel = el('div', 'hud-cleared', intermission)
  const rewardRow = el('div', 'hud-reward', intermission)
  coinIcon(rewardRow)
  const rewardLabel = el('span', '', rewardRow)
  const nextLabel = el('div', 'hud-next', intermission)
  const intermissionButtons = el('div', 'hud-row', intermission)
  button('hud-button hud-button--shop', intermissionButtons, strings.shop, () =>
    callbacks.onOpenShop(),
  ).dataset.key = HOTKEY_LABELS.shop
  button('hud-button hud-button--ghost', intermissionButtons, strings.skip, () =>
    callbacks.onSkip(),
  ).dataset.key = HOTKEY_LABELS.skip

  // Quick-use potion buttons during a round (right side, above the aim stick area).
  const potions = el('div', 'hud-potions', root)
  const potionButtons = POTIONS.map((id, i) => {
    const b = button('hud-potion', potions, '', () => callbacks.onUseItem(id))
    b.dataset.key = HOTKEY_LABELS.potions[i] ?? ''
    el('span', 'hud-potion-icon', b).textContent = itemIcons[id] ?? '?'
    const count = el('span', 'hud-potion-count', b)
    b.hidden = true
    return { id, button: b, count, shown: -1 }
  })

  // Ammo (bottom right): weapon, rounds / magazine, reload button with a progress ring.
  const ammo = el('div', 'hud-ammo', root)
  const autoButton = button('hud-auto', ammo, 'AUTO', () => callbacks.onToggleAutoFire())
  autoButton.dataset.key = HOTKEY_LABELS.autoFire
  autoButton.setAttribute('aria-label', strings.autoFire)
  autoButton.setAttribute('aria-pressed', 'true')
  const ammoInfo = el('div', 'hud-ammo-info', ammo)
  const weaponLabel = el('div', 'hud-ammo-weapon', ammoInfo)
  const ammoCount = el('div', 'hud-ammo-count', ammoInfo)
  const reloadButton = button('hud-reload', ammo, '', () => callbacks.onReload())
  reloadButton.dataset.key = HOTKEY_LABELS.reload
  reloadButton.setAttribute('aria-label', strings.reload)
  el('span', 'hud-reload-icon', reloadButton).textContent = '⟳'
  const reloadHint = el('div', 'hud-reload-hint', ammo)

  const failed = el('div', 'hud-failed', root)
  const failedCard = el('div', 'hud-card', failed)
  el('h1', 'hud-failed-title', failedCard).textContent = strings.missionFailed
  const reasonLabel = el('p', 'hud-failed-reason', failedCard)
  const reachedLabel = el('p', 'hud-stat', failedCard)
  const killsLabel = el('p', 'hud-stat', failedCard)
  button('hud-button hud-button--primary', failedCard, strings.playAgain, () =>
    callbacks.onPlayAgain(),
  )

  // Last shown values: the DOM is only written when one changes.
  let shownSeed = Number.NaN
  let shownTick = 0
  let shownPhase = ''
  let shownRound = -1
  let shownTimer = ''
  let shownZombies = -1
  let shownCoins = -1
  let shownAmmo = ''
  let shownReload = -1
  let shownAuto: boolean | null = null
  let bannerUntil = 0
  let failShowAt = 0

  return {
    update(world, now) {
      const r = world.round
      // A new run (play again) gets a new seed: show everything again, banner included.
      if (world.seed !== shownSeed || world.tick < shownTick) {
        shownSeed = world.seed
        shownRound = -1
        shownPhase = ''
        failShowAt = 0
      }
      shownTick = world.tick
      if (r.number === 0) return

      if (r.number !== shownRound) {
        shownRound = r.number
        setText(roundLabel, strings.round(r.number))
        setText(banner, strings.round(r.number))
        banner.classList.add('show')
        bannerUntil = now + BANNER_MS
      }
      if (bannerUntil && now > bannerUntil) {
        banner.classList.remove('show')
        bannerUntil = 0
      }

      if (r.phase !== shownPhase) {
        shownPhase = r.phase
        if (r.phase === 'intermission') {
          setText(clearedLabel, strings.roundCleared(r.number))
          setText(rewardLabel, strings.coinsReward(r.lastReward))
        }
        if (r.phase === 'failed') {
          setText(reasonLabel, r.failReason === 'died' ? strings.died : strings.timeUp)
          setText(reachedLabel, strings.reachedRound(r.number))
          setText(killsLabel, strings.totalKills(world.kills))
          if (r.failReason === 'died') {
            // Wait for the death fall + smoke animation before showing the overlay.
            root.dataset.phase = 'dying'
            failShowAt = now + DEATH_OVERLAY_DELAY_MS
          } else {
            root.dataset.phase = 'failed'
            failShowAt = 0
          }
        } else {
          root.dataset.phase = r.phase
          failShowAt = 0
        }
      }
      if (failShowAt > 0 && now >= failShowAt) {
        failShowAt = 0
        if (r.phase === 'failed') root.dataset.phase = 'failed'
      }

      const time = formatTime(r.timer)
      if (time !== shownTimer) {
        shownTimer = time
        setText(timerLabel, time)
        setText(nextLabel, strings.nextRoundIn(time))
      }

      const left = r.total - r.killed
      if (left !== shownZombies) {
        shownZombies = left
        setText(zombiesLabel, strings.zombiesLeft(left))
      }

      const p = world.player
      shieldBar.set(p.shield, world.playerDef.maxShield)
      healthBar.set(p.hp, world.playerDef.maxHp)

      if (world.coins !== shownCoins) {
        shownCoins = world.coins
        setText(coinsValue, String(world.coins))
      }

      const w = world.weapon
      const reloading = p.reloadTimer > 0
      const ammoKey = `${w.id}|${p.ammo}|${w.magSize}|${reloading}`
      if (ammoKey !== shownAmmo) {
        shownAmmo = ammoKey
        setText(weaponLabel, strings.weapons[w.id] ?? w.id)
        setText(ammoCount, `${p.ammo} / ${w.magSize}`)
        const empty = p.ammo === 0 && !reloading
        ammo.classList.toggle('empty', empty)
        ammo.classList.toggle('reloading', reloading)
        ammo.classList.toggle('low', !empty && p.ammo <= Math.ceil(w.magSize * 0.2))
        setText(reloadHint, reloading ? strings.reloading : empty ? strings.emptyMag : '')
        reloadButton.disabled = reloading || p.ammo >= w.magSize
      }
      if (p.autoFire !== shownAuto) {
        shownAuto = p.autoFire
        autoButton.classList.toggle('on', p.autoFire)
        autoButton.setAttribute('aria-pressed', String(p.autoFire))
      }
      const progress = reloading ? Math.round((1 - p.reloadTimer / w.reloadTime) * 50) / 50 : 0
      if (progress !== shownReload) {
        shownReload = progress
        ammo.style.setProperty('--reload', String(progress))
      }

      for (const potion of potionButtons) {
        const n = r.phase === 'active' ? (world.inventory[potion.id] ?? 0) : 0
        if (n === potion.shown) continue
        potion.shown = n
        potion.button.hidden = n <= 0
        setText(potion.count, String(n))
      }
    },
  }
}

type Bar = { set(value: number, max: number): void }

/** Labelled bar (e.g. shield, health). Only writes the DOM when the shown integer changes. */
function createBar(parent: HTMLElement, modifier: string, label: string): Bar {
  const bar = el('div', `hud-bar ${modifier}`, parent)
  const fill = el('div', 'hud-bar-fill', bar)
  el('span', 'hud-bar-label', bar).textContent = label
  const value = el('span', 'hud-bar-value', bar)
  let shown = -1
  let shownMax = -1
  return {
    set(v, max) {
      // Round up so a sliver of HP never shows as 0.
      const n = Math.ceil(v)
      if (n === shown && max === shownMax) return
      shown = n
      shownMax = max
      fill.style.width = `${max > 0 ? (n / max) * 100 : 0}%`
      value.textContent = String(n)
      bar.classList.toggle('empty', n <= 0)
    },
  }
}
