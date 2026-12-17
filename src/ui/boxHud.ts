import type { World } from '../core/world'
import { BOX_ROLL_TIME, type BoxEntry, RARITIES, RARITY_ORDER } from '../data/box'
import { boxBuildFor } from '../data/boxBuilds'
import { MAX_EQUIPPED_MODS } from '../data/weaponMods'
import { getWeapon } from '../data/weapons'
import { boxBlock } from '../systems/box'
import { el, pressButton, setText } from './dom'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { modIconUrl } from './modIcon'
import { strings } from './strings'
import { weaponIconUrl } from './weaponBar'

export type BoxHud = { update(world: World, now: number): void }

/** Cards on the roulette strip and where the prize sits (enough cards before it to spin). */
const CARDS = 34
const PRIZE_CARD = 28
/**
 * The strip stops when the 3D crate shows the prize (`roulette_prize_frame` 93 of 110 frames),
 * so both land together; the rest of the roll holds on the prize.
 */
const STOP_AT = 93 / 110
/** How long the "you got" label stays after the roll (ms). */
const RESULT_MS = 1800

/**
 * Mystery Box HUD (see agents/DESIGN.md "Mystery Box"):
 * - "Open box" button while the player stands next to the box in the intermission (E on PC);
 * - the roulette: a strip of weapon cards in their rarity color sliding under a fixed center
 *   line, fast then slow, stopping on the prize. It follows the simulated roll timer, so it
 *   pauses with the game and lands when the weapon goes to its slot.
 */
export function createBoxHud(parent: HTMLElement, arc: HTMLElement, onOpen: () => void): BoxHud {
  // Round button in the action arc, on the potions' spot (potions only show during a round).
  const prompt = pressButton('box-prompt', arc, '', () => {
    haptics.tick()
    onOpen()
  })
  prompt.dataset.key = HOTKEY_LABELS.openBox
  prompt.setAttribute('aria-label', strings.openBox)
  prompt.textContent = strings.open
  prompt.hidden = true

  const roulette = el('div', 'box-roulette', parent)
  const windowEl = el('div', 'box-window', roulette)
  const track = el('div', 'box-track', windowEl)
  el('div', 'box-line', windowEl)
  const result = el('div', 'box-result', roulette)
  // The prize's rarity build, as mod icons under the result (none for melee).
  const modsRow = el('div', 'box-mods', roulette)
  const modImgs = Array.from({ length: MAX_EQUIPPED_MODS }, () => {
    const img = el('img', 'box-mod', modsRow)
    img.alt = ''
    img.draggable = false
    img.hidden = true
    return img
  })
  const cards = Array.from({ length: CARDS }, () => {
    const card = el('div', 'box-card', track)
    const icon = el('img', 'box-card-icon', card)
    icon.alt = ''
    icon.draggable = false
    const name = el('span', 'box-card-name', card)
    return { card, icon, name }
  })

  let shownOpened = -1
  let shownPrompt = ''
  let rolling = false
  let prize: BoxEntry | null = null
  let lastCard = -1
  let lastTick = 0
  let jitter = 0
  let resultUntil = 0
  let pitch = 0

  const fill = (pool: readonly BoxEntry[], win: BoxEntry) => {
    for (let i = 0; i < CARDS; i++) {
      const c = cards[i]
      if (!c) continue
      const entry = i === PRIZE_CARD ? win : pickVisual(pool)
      c.card.style.setProperty('--rarity', RARITIES[entry.rarity].color)
      c.card.dataset.rarity = entry.rarity
      c.icon.src = weaponIconUrl(entry.weapon)
      setText(c.name, strings.weapons[entry.weapon] ?? entry.weapon)
    }
  }

  const showBuild = (entry: BoxEntry) => {
    const def = getWeapon(entry.weapon)
    const ids = def ? boxBuildFor(def, entry.rarity, entry.build) : []
    modImgs.forEach((img, i) => {
      const id = ids[i]
      const url = id ? modIconUrl(id) : ''
      if (url) img.src = url
      img.hidden = !url
      img.title = id ? (strings.arsenal.modDefs[id]?.name ?? id) : ''
    })
    modsRow.hidden = ids.length === 0
    modsRow.style.setProperty('--rarity', RARITIES[entry.rarity].color)
  }

  return {
    update(world, now) {
      const box = world.box
      // New run: forget the last roll.
      if (box.opened < shownOpened) shownOpened = -1
      if (shownOpened < 0) shownOpened = box.opened

      // ---- Prompt ----
      const block = boxBlock(world)
      // Near the box in the intermission: open, or a greyed button (no key / already opened).
      const showPrompt = block === null || block === 'noKey' || block === 'usedThisBreak'
      const promptKey = showPrompt ? `${block}|${world.keys}` : ''
      if (promptKey !== shownPrompt) {
        shownPrompt = promptKey
        prompt.hidden = !showPrompt
        prompt.disabled = block !== null
        const label =
          block === 'usedThisBreak'
            ? strings.boxUsedThisBreak
            : block === 'noKey'
              ? strings.boxNoKey
              : strings.openBox
        prompt.setAttribute('aria-label', label)
        prompt.title = label
        prompt.textContent = block === 'usedThisBreak' ? strings.boxUsed : strings.open
      }

      // ---- Roulette ----
      if (box.opened !== shownOpened && box.timer > 0 && box.prize) {
        shownOpened = box.opened
        prize = box.prize
        fill(world.boxPool, prize)
        rolling = true
        lastCard = -1
        // A new roll right after the last one: its result timer must not close this roulette.
        resultUntil = 0
        // Land somewhere inside the prize card, not always dead center (UI only).
        jitter = (Math.random() - 0.5) * 0.7
        roulette.classList.add('show')
        roulette.classList.remove('done')
        result.textContent = ''
        const first = cards[0]?.card
        pitch = first ? first.offsetWidth + cardGap(track) : 0
      }
      if (rolling) {
        const t = Math.min(1, (1 - box.timer / BOX_ROLL_TIME) / STOP_AT)
        const eased = 1 - (1 - t) ** 4
        const pos = eased * (PRIZE_CARD + jitter) + 0.5 * (1 - eased)
        track.style.transform = `translateX(${(windowEl.clientWidth / 2 - (pos + 0.5) * pitch).toFixed(1)}px)`
        const under = Math.floor(pos + 0.5)
        if (under !== lastCard) {
          if (lastCard >= 0 && now - lastTick > 45) {
            haptics.tick()
            lastTick = now
          }
          lastCard = under
        }
        if (box.timer <= 0) {
          rolling = false
          if (prize) {
            roulette.classList.add('done')
            result.style.setProperty('--rarity', RARITIES[prize.rarity].color)
            result.textContent = `${strings.rarity[prize.rarity]} · ${strings.weapons[prize.weapon] ?? prize.weapon}`
            showBuild(prize)
            haptics.success()
          }
          resultUntil = now + RESULT_MS
        }
      }
      if (resultUntil && now > resultUntil) {
        resultUntil = 0
        roulette.classList.remove('show', 'done')
      }
    },
  }
}

/** Gap between cards in px (CSS `gap` of the track). */
function cardGap(track: HTMLElement): number {
  return Number.parseFloat(getComputedStyle(track).columnGap) || 0
}

/** Filler card for the strip: a pool entry, rarer ones less often (looks like the real odds). */
function pickVisual(pool: readonly BoxEntry[]): BoxEntry {
  let total = 0
  for (const e of pool) total += RARITIES[e.rarity].weight / countOf(pool, e)
  let r = Math.random() * total
  for (const e of pool) {
    r -= RARITIES[e.rarity].weight / countOf(pool, e)
    if (r < 0) return e
  }
  return pool[0] ?? { weapon: 'pistol', rarity: RARITY_ORDER[0] ?? 'common', build: 0 }
}

function countOf(pool: readonly BoxEntry[], e: BoxEntry): number {
  let n = 0
  for (const x of pool) if (x.rarity === e.rarity) n++
  return n
}
