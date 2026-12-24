import type { FailReason } from '../core/world'
import type { DifficultyId } from '../data/modes'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { createRunRewards, type WeaponXpGain } from './runRewards'
import { strings } from './strings'

export type RunSummaryData = {
  /** They died, the round's time ran out, or they left from the pause menu. */
  end: FailReason
  round: number
  /** Name of the difficulty played ('' = none, in tools). */
  difficulty: string
  difficultyId: DifficultyId | null
  /** Record of that difficulty, this run included. */
  best: number
  newRecord: boolean
  kills: number
  /** Gems dropped by zombies. */
  gems: number
  /** Weapon XP of the run, one per loadout slot. */
  weapons: readonly WeaponXpGain[]
  /** Debug runs and replays do not keep their record. */
  unsaved: boolean
}

export type RunSummary = {
  readonly isOpen: boolean
  show(data: RunSummaryData): void
  hide(): void
}

const COUNT_MS = 700

/**
 * End-of-run screen, over the whole game (which goes on behind it): how it ended, the record of
 * the difficulty, the round reached and the zombies killed, and under them the rewards (weapon XP,
 * crate).
 */
export function createRunSummary(
  parent: HTMLElement,
  callbacks: { onPlayAgain(): void; onBackToLobby(): void },
): RunSummary {
  const t = strings.summary
  const root = el('div', 'summary', parent)
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-label', t.title)
  root.hidden = true
  const head = el('div', 'summary-head', root)
  el('h1', 'summary-title', head).textContent = t.title
  const reason = el('p', 'summary-reason', head)

  const stats = el('div', 'summary-stats', root)
  const tile = (className: string, label: string) => {
    const box = el('div', `summary-tile ${className}`, stats)
    el('span', 'summary-label', box).textContent = label
    return el('span', 'summary-value', box)
  }
  const best = tile('summary-tile--best', t.best)
  const round = tile('summary-tile--round', t.round)
  const kills = tile('summary-tile--kills', t.kills)
  const badge = el('div', 'summary-record', round.parentElement as HTMLElement)
  badge.textContent = t.newRecord
  const rewards = createRunRewards(root)

  const foot = el('div', 'summary-foot', root)
  const note = el('p', 'summary-note', foot)
  note.textContent = t.unsaved
  const buttons = el('div', 'summary-buttons', foot)
  button('hud-button hud-button--ghost', buttons, strings.backToLobby, callbacks.onBackToLobby)
  button('hud-button hud-button--primary', buttons, strings.playAgain, callbacks.onPlayAgain)

  let raf = 0
  const countUp = (total: number) => {
    cancelAnimationFrame(raf)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setText(kills, String(total))
      rewards.draw(Number.POSITIVE_INFINITY)
      return
    }
    const start = performance.now()
    const step = (now: number) => {
      const ms = Math.max(0, now - start)
      const eased = 1 - (1 - Math.min(1, ms / COUNT_MS)) ** 3
      setText(kills, String(Math.round(total * eased)))
      if (!rewards.draw(ms)) raf = requestAnimationFrame(step)
    }
    setText(kills, '0')
    rewards.draw(0)
    raf = requestAnimationFrame(step)
  }

  return {
    get isOpen() {
      return !root.hidden
    },
    show(data) {
      setText(
        reason,
        data.difficulty ? `${t.ends[data.end]} · ${data.difficulty}` : t.ends[data.end],
      )
      setText(round, String(data.round))
      setText(best, String(data.best))
      badge.hidden = !data.newRecord
      note.hidden = !data.unsaved
      root.hidden = false
      parent.classList.add('run-ended')
      rewards.set(data)
      countUp(data.kills)
      if (data.newRecord) haptics.success()
    },
    hide() {
      cancelAnimationFrame(raf)
      root.hidden = true
      parent.classList.remove('run-ended')
    },
  }
}
