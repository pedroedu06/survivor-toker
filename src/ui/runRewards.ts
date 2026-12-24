import type { DifficultyId } from '../data/modes'
import {
  CRATE_RARITIES,
  type CrateStep,
  crateFraction,
  crateReward,
  crateSteps,
  crateTier,
  crateTiers,
  crateXp,
} from '../data/runReward'
import { levelProgress } from '../data/weaponMods'
import type { WeaponId } from '../data/weapons'
import { currencyIcon } from './currency'
import { el, setText } from './dom'
import { haptics } from './haptics'
import { strings } from './strings'
import { weaponIconUrl } from './weaponBar'

/** Pictures of `art/props/reward_crate_<rarity>.glb`, cropped (rendered with `renderStoreThumbs`). */
const CRATES = import.meta.glob<string>('./crateIcons/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
})

/** The weapon bars fill together. */
const WEAPONS_MS = 1600
/** [provisional] Pace of the crate bar: a step takes MIN plus its share of FULL (a whole bar). */
const CRATE_DELAY_MS = 500
const STEP_MIN_MS = 250
const STEP_FULL_MS = 850
const EVOLVE_HOLD_MS = 180
/** Pause between the XP of the zombies and the XP of the rounds. */
const SOURCE_GAP_MS = 450

export type WeaponXpGain = {
  id: WeaponId
  /** Total XP before this run. */
  before: number
  /** XP this run added to the save. */
  gained: number
}

export type RunRewardsData = {
  /** One per loadout slot: primary, secondary, melee. */
  weapons: readonly WeaponXpGain[]
  round: number
  kills: number
  /** Gems dropped by zombies. */
  gems: number
  /** Which crates exist (the best one only on the harder ones); null = none picked. */
  difficultyId: DifficultyId | null
}

export type RunRewards = {
  set(data: RunRewardsData): void
  /**
   * Draws everything as it is `ms` after the screen opened (Infinity = the end result). Returns
   * whether the animation is over.
   */
  draw(ms: number): boolean
}

/** Rewards of the end screen: a weapon XP card per slot on the left, the crate on the right. */
export function createRunRewards(parent: HTMLElement): RunRewards {
  const t = strings.summary
  const root = el('div', 'summary-rewards', parent)

  const bar = (box: HTMLElement) => {
    const track = el('div', 'summary-bar', box)
    track.setAttribute('role', 'progressbar')
    track.setAttribute('aria-valuemin', '0')
    track.setAttribute('aria-valuemax', '100')
    const fill = el('div', 'summary-bar-fill', track)
    return (fraction: number, label: string) => {
      fill.style.transform = `scaleX(${fraction.toFixed(4)})`
      track.setAttribute('aria-valuenow', String(Math.round(fraction * 100)))
      track.setAttribute('aria-label', label)
    }
  }

  const list = el('div', 'summary-weapons', root)
  const cards = [0, 1, 2].map(() => {
    const box = el('div', 'summary-weapon', list)
    const icon = el('img', 'summary-weapon-icon', box)
    icon.alt = ''
    icon.draggable = false
    const text = el('div', 'summary-weapon-text', box)
    const name = el('span', 'summary-weapon-name', text)
    const level = el('span', 'summary-weapon-level', text)
    const gain = el('span', 'summary-weapon-gain', box)
    return { box, icon, name, level, gain, setBar: bar(box) }
  })

  const crate = el('div', 'summary-crate', root)
  // Coins and gems inside; the items are a surprise until it opens in the lobby.
  const loot = el('div', 'summary-crate-loot', crate)
  const lootLine = (kind: 'coin' | 'gem') => {
    const box = el('span', 'summary-crate-amount', loot)
    currencyIcon(box, kind)
    return { box, value: el('b', '', box) }
  }
  const coins = lootLine('coin')
  const gems = lootLine('gem')
  const none = el('span', 'summary-crate-none', crate)
  none.textContent = t.crateNone
  const picture = el('div', 'summary-crate-picture', crate)
  const burst = el('div', 'summary-crate-burst', picture)
  const images = CRATE_RARITIES.map((rarity) => {
    const img = el('img', 'summary-crate-image', picture)
    img.alt = ''
    img.draggable = false
    img.src = CRATES[`./crateIcons/${rarity}.webp`] ?? ''
    return img
  })
  const title = el('div', 'summary-crate-title', crate)
  const crateName = el('span', 'summary-crate-name', title)
  const crateNext = el('span', 'summary-crate-next', title)
  const crateFoot = el('div', 'summary-crate-foot', crate)
  const sources = el('div', 'summary-crate-sources', crateFoot)
  const source = (label: string) => {
    const box = el('span', 'summary-crate-source', sources)
    el('span', '', box).textContent = label
    return { box, value: el('b', '', box) }
  }
  const fromKills = source(t.fromKills)
  const fromRounds = source(t.fromRounds)
  const setCrateBar = bar(crateFoot)

  let data: RunRewardsData = { weapons: [], round: 0, kills: 0, gems: 0, difficultyId: null }
  let tiers = crateTiers(null)
  let steps: CrateStep[] = []
  let killXp = 0
  let shownTier = -1

  /** Shows crate `tier` with its bar at `fraction`; `xp` = counted so far, `active` = its source. */
  function paintCrate(
    tier: number,
    fraction: number,
    xp: number,
    active: CrateStep['source'] | null,
  ) {
    if (tier !== shownTier) {
      const def = tiers[tier]
      const next = tiers[tier + 1]
      if (!def) return
      crate.style.setProperty('--rarity', def.color)
      crate.dataset.rarity = def.rarity
      images.forEach((img, i) => {
        img.classList.toggle('on', i === tier)
      })
      setText(crateName, t.crates[def.rarity])
      setText(crateNext, next ? t.crateNext(t.crates[next.rarity]) : t.crateBest)
      if (active && tier > shownTier && shownTier >= 0) evolve(images[tier])
      shownTier = tier
    }
    setCrateBar(fraction, t.crates[tiers[tier]?.rarity ?? 'common'])
    setText(fromKills.value, t.xpGain(Math.round(Math.min(xp, killXp))))
    setText(fromRounds.value, t.xpGain(Math.round(Math.max(0, xp - killXp))))
    fromKills.box.classList.toggle('on', active === 'kills')
    fromRounds.box.classList.toggle('on', active === 'rounds')
  }

  /** The bar got full: the new crate pops in over a flash of its color. */
  function evolve(img: HTMLElement | undefined) {
    haptics.tick()
    img?.animate(
      [
        { transform: 'scale(0.6) rotate(-6deg)' },
        { transform: 'scale(1.07) rotate(2deg)', offset: 0.45 },
        { transform: 'none' },
      ],
      { duration: 480, easing: 'ease-out' },
    )
    burst.animate(
      [
        { opacity: 1, transform: 'scale(0.8)' },
        { opacity: 0.9, transform: 'scale(1.7)', offset: 0.4 },
        { opacity: 0, transform: 'scale(2.2)' },
      ],
      { duration: 700, easing: 'ease-out' },
    )
  }

  /** The crate `ms` after the screen opened. Returns whether it is done. */
  function drawCrate(ms: number): boolean {
    let at = CRATE_DELAY_MS
    let before: CrateStep | undefined
    for (const step of steps) {
      if (before && before.source !== step.source) at += SOURCE_GAP_MS
      const start = crateFraction(tiers, step.tier, step.from)
      const end = crateFraction(tiers, step.tier, step.to)
      const length = STEP_MIN_MS + STEP_FULL_MS * (end - start)
      if (ms < at + length) {
        const u = Math.max(0, ms - at) / length
        const xp = step.from + (step.to - step.from) * u
        const waiting = ms < at && !before
        paintCrate(step.tier, start + (end - start) * u, xp, waiting ? null : step.source)
        return false
      }
      at += length
      if (step.evolves) {
        // The full bar holds for a moment before the crate changes.
        if (ms < at + EVOLVE_HOLD_MS) {
          paintCrate(step.tier, 1, step.to, step.source)
          return false
        }
        at += EVOLVE_HOLD_MS
      }
      before = step
    }
    const total = before?.to ?? 0
    const tier = crateTier(tiers, total)
    // Still "active" once, so a crate that evolves with the very last point pops too.
    if (Number.isFinite(ms) && tier !== shownTier) paintCrate(tier, 0, total, 'rounds')
    paintCrate(tier, crateFraction(tiers, tier, total), total, null)
    return true
  }

  return {
    set(next) {
      data = next
      tiers = crateTiers(next.difficultyId)
      steps = crateSteps(tiers, next.round, next.kills)
      killXp = crateXp(next.round, next.kills).kills
      shownTier = -1
      const reward = crateReward(next.difficultyId, next.round, next.kills, next.gems)
      crate.classList.toggle('summary-crate--none', !reward)
      none.hidden = !!reward
      // Too short for a crate: gems found still count (straight to the wallet).
      const gemsWon = reward?.gems ?? next.gems
      loot.hidden = !reward && !gemsWon
      coins.box.hidden = !reward
      setText(coins.value, `+${reward?.coins ?? 0}`)
      coins.box.setAttribute('aria-label', t.crateCoins(reward?.coins ?? 0))
      gems.box.hidden = !gemsWon
      setText(gems.value, `+${gemsWon}`)
      gems.box.setAttribute('aria-label', t.crateGems(gemsWon))
      cards.forEach((card, i) => {
        const w = next.weapons[i]
        card.box.hidden = !w
        if (!w) return
        card.icon.src = weaponIconUrl(w.id)
        setText(card.name, strings.weapons[w.id] ?? w.id)
        setText(card.gain, t.xpGain(w.gained))
        card.box.classList.toggle('summary-weapon--idle', w.gained === 0)
      })
    },
    draw(ms) {
      const u = 1 - (1 - Math.min(1, ms / WEAPONS_MS)) ** 3
      cards.forEach((card, i) => {
        const w = data.weapons[i]
        if (!w) return
        const p = levelProgress(w.before + w.gained * u)
        const up = p.level > levelProgress(w.before).level
        card.box.classList.toggle('summary-weapon--up', up)
        setText(card.level, p.maxed ? t.levelMax(p.level) : t.level(p.level, up))
        card.setBar(p.fraction, `${strings.weapons[w.id] ?? w.id}: ${t.level(p.level, false)}`)
      })
      return drawCrate(ms) && ms >= WEAPONS_MS
    },
  }
}
