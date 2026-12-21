import type { World } from '../core/world'
import { bossHpForRound, enemyKinds } from '../data/enemies'
import { scaleBossHp } from '../data/rounds'
import { isDebugEnabled } from '../dev/debug'
import { createBoxHud } from './boxHud'
import { button, coinIcon, el, pressButton, setText, tapButton } from './dom'
import { createFuryHud } from './furyHud'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { itemIcons } from './icons'
import { strings } from './strings'
import { createUltHud } from './ultHud'
import { createWeaponBar } from './weaponBar'

/** Inventory items with a quick-use button during a round (keys 1, 2, 3 on PC). */
export const POTIONS = ['healthPotion', 'speedPotion', 'damagePotion'] as const

/** How long the "Round N" banner stays on screen, in ms. */
const BANNER_MS = 2000
/** Delay before showing the failed overlay on death so the fall + smoke play out (characters.ts). */
const DEATH_OVERLAY_DELAY_MS = 3250
/** Health fraction under which the screen edges pulse red. */
const LOW_HEALTH = 0.3

export type HudCallbacks = {
  onSkip(): void
  onPlayAgain(): void
  /** Mission failed screen: back to the lobby. */
  onBackToLobby(): void
  onOpenShop(): void
  onUseItem(id: string): void
  onReload(): void
  onToggleAutoFire(): void
  /** Switch to this loadout slot (weapon bar). */
  onSwitchWeapon(slot: number): void
  /** Open the Mystery Box (button shown next to it in the intermission). */
  onOpenBox(): void
  /** The character's ult button. */
  onUlt(): void
  /** The weapon special button (pirate's fury). */
  onSpecial(): void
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

/**
 * In-game HUD, laid out for phones in landscape (see agents/DESIGN.md "Mobile UI"):
 * - top: round pill (round · time · zombies) with a small shield/health summary, coins on the
 *   right (pause and DEV sit on the left, created elsewhere);
 * - bottom right: the action arc around the fixed aim stick (reload with the ammo count,
 *   AUTO, potions), all within reach of the right thumb;
 * - screen edges: red flash on damage, red pulse on low health;
 * - bottom center: the weapon bar (ui/weaponBar.ts);
 * - intermission card (above the weapon bar) and the end-of-run card.
 * Health/shield/ammo also follow the player (ui/playerTag.ts).
 */
export function createHud(parent: HTMLElement, callbacks: HudCallbacks): Hud {
  const root = el('div', 'hud', parent)
  const vignette = el('div', 'hud-vignette', root)

  // ---- Top ----
  const top = el('div', 'hud-top', root)
  const pill = el('div', 'hud-pill', top)
  const roundLabel = el('div', 'hud-round', pill)
  const timerLabel = el('div', 'hud-timer', pill)
  const zombiesLabel = el('div', 'hud-zombies', pill)
  const vitals = el('div', 'hud-vitals', top)
  const shieldChip = createChip(vitals, 'hud-chip--shield', '🛡️')
  const healthChip = createChip(vitals, 'hud-chip--health', '❤️')
  const bossBar = el('div', 'hud-boss', top)
  bossBar.hidden = true
  const bossHeader = el('div', 'hud-boss-header', bossBar)
  const bossName = el('span', 'hud-boss-name', bossHeader)
  const bossValue = el('span', 'hud-boss-value', bossHeader)
  const bossTrack = el('div', 'hud-boss-track', bossBar)
  const bossFill = el('div', 'hud-boss-fill', bossTrack)

  // Top right: Mystery Box keys next to the coins.
  const wallet = el('div', 'hud-wallet', root)
  const keysPill = el('div', 'hud-keys', wallet)
  el('span', 'hud-keys-icon', keysPill).textContent = '🔑'
  const keysValue = el('span', 'hud-keys-value', keysPill)
  keysPill.setAttribute('aria-label', strings.keys)
  const coins = el('div', 'hud-coins', wallet)
  coinIcon(coins)
  const coinsValue = el('span', 'hud-coins-value', coins)

  const banner = el('div', 'hud-banner', root)

  // ---- Action arc around the fixed aim stick (bottom right) ----
  const combat = el('div', 'hud-combat', root)
  const autoButton = pressButton('hud-auto', combat, 'AUTO', () => callbacks.onToggleAutoFire())
  autoButton.dataset.key = HOTKEY_LABELS.autoFire
  autoButton.setAttribute('aria-label', strings.autoFire)
  autoButton.setAttribute('aria-pressed', 'true')
  const reloadButton = pressButton('hud-reload', combat, '', () => callbacks.onReload())
  reloadButton.dataset.key = HOTKEY_LABELS.reload
  reloadButton.setAttribute('aria-label', strings.reload)
  el('span', 'hud-reload-icon', reloadButton).textContent = '⟳'
  const ammoCount = el('span', 'hud-reload-ammo', reloadButton)
  const potionButtons = POTIONS.map((id, i) => {
    const b = pressButton(`hud-potion hud-potion--${i}`, combat, '', () => callbacks.onUseItem(id))
    b.dataset.key = HOTKEY_LABELS.potions[i] ?? ''
    b.setAttribute('aria-label', strings.items[id]?.name ?? id)
    el('span', 'hud-potion-icon', b).textContent = itemIcons[id] ?? '?'
    const count = el('span', 'hud-potion-count', b)
    b.hidden = true
    return { id, button: b, count, shown: -1 }
  })

  // ---- Weapon bar (bottom center) ----
  const weaponBar = createWeaponBar(root, (slot) => callbacks.onSwitchWeapon(slot))

  // ---- Intermission (bottom center, above the weapon bar) ----
  const intermission = el('div', 'hud-intermission', root)
  const clearedLabel = el('div', 'hud-cleared', intermission)
  const rewardRow = el('div', 'hud-reward', intermission)
  coinIcon(rewardRow)
  const rewardLabel = el('span', '', rewardRow)
  const countdown = el('div', 'hud-countdown', intermission)
  el('div', 'hud-next', intermission).textContent = strings.nextRound
  const intermissionButtons = el('div', 'hud-row', intermission)
  tapButton('hud-button hud-button--shop', intermissionButtons, `🛒 ${strings.shop}`, () =>
    callbacks.onOpenShop(),
  ).dataset.key = HOTKEY_LABELS.shop
  tapButton('hud-button hud-button--ghost', intermissionButtons, `${strings.skip} ▶`, () =>
    callbacks.onSkip(),
  ).dataset.key = HOTKEY_LABELS.skip

  // ---- Mystery Box: open button + roulette strip ----
  const boxHud = createBoxHud(root, combat, () => callbacks.onOpenBox())
  // ---- Pirate's fury (cutlass mod) ----
  const furyHud = createFuryHud(combat, () => callbacks.onSpecial())
  // ---- Character ult (unlocked by kills) ----
  const ultHud = createUltHud(combat, () => callbacks.onUlt())

  // ---- End of run ----
  const failed = el('div', 'hud-failed', root)
  const failedCard = el('div', 'hud-card', failed)
  el('h1', 'hud-failed-title', failedCard).textContent = strings.missionFailed
  const reasonLabel = el('p', 'hud-failed-reason', failedCard)
  const reachedLabel = el('p', 'hud-stat', failedCard)
  const killsLabel = el('p', 'hud-stat', failedCard)
  const failedButtons = el('div', 'hud-row hud-failed-buttons', failedCard)
  button('hud-button hud-button--primary', failedButtons, strings.playAgain, () =>
    callbacks.onPlayAgain(),
  )
  button('hud-button hud-button--ghost', failedButtons, strings.backToLobby, () =>
    callbacks.onBackToLobby(),
  )

  // Last shown values: the DOM is only written when one changes.
  let shownSeed = Number.NaN
  let shownTick = 0
  let shownPhase = ''
  let shownRound = -1
  let shownTimer = ''
  let shownZombies = -1
  let shownCoins = -1
  let shownKeys = -1
  let shownAmmo = ''
  let shownReload = -1
  let shownAuto: boolean | null = null
  let shownLow = false
  let shownBossHp = -1
  let shownBossMax = -1
  let shownBossId = ''
  let lastHurt = 0
  let lastReloading = false
  let bannerUntil = 0
  let failShowAt = 0

  return {
    update(world, now) {
      const r = world.round
      const p = world.player
      // A new run (play again) gets a new seed: show everything again, banner included.
      if (world.seed !== shownSeed || world.tick < shownTick) {
        shownSeed = world.seed
        shownRound = -1
        shownPhase = ''
        failShowAt = 0
        shownCoins = -1
        shownKeys = -1
        shownBossHp = -1
        shownBossMax = -1
        bossBar.hidden = true
        lastHurt = 0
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
        const cleared = shownPhase === 'active' && r.phase === 'intermission'
        shownPhase = r.phase
        if (r.phase === 'intermission') {
          setText(clearedLabel, strings.roundCleared(r.number))
          setText(rewardLabel, strings.coinsReward(r.lastReward))
          if (cleared) haptics.success()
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
        setText(countdown, time)
      }

      const left = r.total - r.killed
      if (left !== shownZombies) {
        shownZombies = left
        setText(zombiesLabel, strings.zombiesLeft(left))
      }

      shieldChip.set(p.shield, world.playerDef.maxShield)
      healthChip.set(p.hp, world.playerDef.maxHp)

      // Boss HP bar: shown while a boss is alive on the field.
      let bossHp = -1
      let bossMax = 100
      let bossId = ''
      for (let i = 0; i < world.enemies.length; i++) {
        const e = world.enemies[i]
        if (!e?.active) continue
        const kind = enemyKinds[e.kind]
        if (!kind?.boss) continue
        bossHp = Math.ceil(e.hp)
        bossId = kind.id
        bossMax =
          scaleBossHp(
            world.roundsDef,
            bossHpForRound(kind, world.round.number, world.roundsDef.bossEvery),
          ) || 100
        break
      }
      if (bossId && bossId !== shownBossId) {
        shownBossId = bossId
        setText(bossName, strings.bossNames[bossId] ?? bossId)
      }
      if (bossHp !== shownBossHp || bossMax !== shownBossMax) {
        shownBossHp = bossHp
        shownBossMax = bossMax
        bossBar.hidden = bossHp < 0
        if (bossHp >= 0) {
          setText(bossValue, `${bossHp}/${bossMax}`)
          bossFill.style.width = `${Math.max(0, Math.min(100, (bossHp / bossMax) * 100))}%`
        }
      }

      // Damage feedback: red flash + short vibration; red pulse while health is low.
      if (p.hurtTimer > lastHurt && r.phase !== 'failed') {
        vignette.classList.remove('hit')
        void vignette.offsetWidth // restart the animation
        vignette.classList.add('hit')
        haptics.hit()
      }
      lastHurt = p.hurtTimer
      const low = r.phase !== 'failed' && p.hp > 0 && p.hp <= world.playerDef.maxHp * LOW_HEALTH
      if (low !== shownLow) {
        shownLow = low
        vignette.classList.toggle('low', low)
      }

      if (world.coins !== shownCoins) {
        if (shownCoins >= 0 && world.coins > shownCoins) bump(coins)
        shownCoins = world.coins
        setText(coinsValue, String(world.coins))
      }

      if (world.keys !== shownKeys) {
        if (shownKeys >= 0 && world.keys > shownKeys) bump(keysPill)
        shownKeys = world.keys
        // DEV has plenty of keys: shown as infinite.
        setText(keysValue, isDebugEnabled() ? '∞' : String(world.keys))
      }

      weaponBar.update(world)
      boxHud.update(world, now)
      furyHud.update(world)
      ultHud.update(world)

      // Action arc.
      const w = world.weapon
      const reloading = p.reloadTimer > 0
      if (lastReloading && !reloading && p.ammo === w.magSize) haptics.tick()
      lastReloading = reloading
      const ammoKey = `${w.id}|${p.ammo}|${w.magSize}|${reloading}`
      if (ammoKey !== shownAmmo) {
        shownAmmo = ammoKey
        setText(ammoCount, w.kind === 'melee' ? '∞' : String(p.ammo))
        const empty = w.kind !== 'melee' && p.ammo === 0 && !reloading
        combat.classList.toggle('empty', empty)
        combat.classList.toggle('reloading', reloading)
        combat.classList.toggle(
          'low',
          w.kind !== 'melee' && !empty && p.ammo <= Math.ceil(w.magSize * 0.25),
        )
        reloadButton.disabled = reloading || p.ammo >= w.magSize
      }
      const progress = reloading ? Math.round((1 - p.reloadTimer / w.reloadTime) * 50) / 50 : 0
      if (progress !== shownReload) {
        shownReload = progress
        combat.style.setProperty('--reload', String(progress))
      }
      if (p.autoFire !== shownAuto) {
        shownAuto = p.autoFire
        autoButton.classList.toggle('on', p.autoFire)
        autoButton.setAttribute('aria-pressed', String(p.autoFire))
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

/** Short "pop" animation (coins going up, a purchase...). */
export function bump(node: HTMLElement): void {
  node.classList.remove('bump')
  void node.offsetWidth
  node.classList.add('bump')
}

type Chip = { set(value: number, max: number): void }

/** Small icon + number + thin bar (top summary of shield / health). */
function createChip(parent: HTMLElement, modifier: string, icon: string): Chip {
  const chip = el('div', `hud-chip ${modifier}`, parent)
  el('span', 'hud-chip-icon', chip).textContent = icon
  const value = el('span', 'hud-chip-value', chip)
  const bar = el('span', 'hud-chip-bar', chip)
  const fill = el('span', 'hud-chip-fill', bar)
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
      chip.classList.toggle('empty', n <= 0)
    },
  }
}
