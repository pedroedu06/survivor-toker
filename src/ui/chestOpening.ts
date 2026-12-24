import { cardById } from '../data/cards'
import { type ChestReward, rewardColor, rewardRank } from '../meta/chestRoll'
import { type ChestModel, type ChestShowcase, createChestShowcase } from '../render/chestShowcase'
import { renderCardFace } from './cardsPanel'
import { CURRENCY_ICON_URL, currencyIcon } from './currency'
import { button, el, setText } from './dom'
import { haptics } from './haptics'
import { CHEST_FALLBACK, SKIN_FALLBACK } from './storePanel'
import { strings } from './strings'
import { weaponIconUrl } from './weaponBar'

/** What is opened: a store chest or the run's crate. */
export type OpeningBox = {
  model: ChestModel
  title: string
  /** Hint of the last screen (default: tap to go back). */
  lastHint?: string
}

/**
 * One revealed card: a rolled item (`duplicateCoins` > 0 = already owned, turned into coins and,
 * when mythic, some gems) or an
 * amount of wallet currency.
 */
export type OpeningReward =
  | (ChestReward & { duplicateCoins?: number; duplicateGems?: number })
  | { kind: 'coins' | 'gems'; amount: number }

const CURRENCY_COLORS = { coins: '#ffc93c', gems: '#3ecf6e' } as const

const isCurrency = (r: OpeningReward): r is Extract<OpeningReward, { amount: number }> =>
  r.kind === 'coins' || r.kind === 'gems'
const colorOf = (r: OpeningReward) => (isCurrency(r) ? CURRENCY_COLORS[r.kind] : rewardColor(r))
const rankOf = (r: OpeningReward) => (isCurrency(r) ? 0 : rewardRank(r))

export type ChestOpening = {
  readonly isOpen: boolean
  open(box: OpeningBox, rewards: readonly OpeningReward[], onDone: () => void): void
  close(): void
  handleKey(e: KeyboardEvent): void
}

type Phase = 'closed' | 'drop' | 'shake' | 'open' | 'reveal' | 'summary'

const OPENING_YAW = -0.2
const DROP_IGNORE_MS = 400
const DROP_TO_SHAKE_AFTER_IMPACT_MS = 680
const DROP_FALLBACK_MS = 1200
const OPEN_FALLBACK_MS = 900
const CARD_LEAVE_MS = 200
const SPARKLE_COUNT = 8

const t = () => strings.store.opening

/**
 * Full-screen Clash Royale / Brawl Stars style chest opening layer (store chests and the run's crate):
 * drop -> shake -> tap -> open + glow burst + light rays -> items revealed ascending one by one
 * -> summary grid -> tap to leave.
 */
export function createChestOpening(
  parent: HTMLElement,
  getSkinUrl: () => string | null,
): ChestOpening {
  const root = el('div', 'chest-open', parent)
  root.setAttribute('role', 'dialog')
  root.setAttribute('aria-modal', 'true')
  root.tabIndex = -1
  root.hidden = true

  // Background atmosphere: rotating rays, radial open burst, and rarity flash.
  const rays = el('div', 'chest-open-rays', root)
  rays.setAttribute('aria-hidden', 'true')
  const burst = el('div', 'chest-open-burst', root)
  burst.setAttribute('aria-hidden', 'true')
  const flash = el('div', 'chest-open-flash', root)
  flash.setAttribute('aria-hidden', 'true')

  // Top-right skip button (jumps straight to summary).
  const skipBtn = button('chest-open-skip', root, t().skip, () => {
    if (phase === 'closed' || phase === 'summary') return
    haptics.tick()
    showSummary()
  })
  skipBtn.addEventListener('pointerdown', (e) => e.stopPropagation())

  // Center area: 3D chest stage + counter badge + revealed card slot.
  const center = el('div', 'chest-open-center', root)
  const stageWrap = el('div', 'chest-open-stage-wrap', center)
  const stage = el('div', 'chest-open-stage', stageWrap)
  const badge = el('div', 'chest-open-badge', stageWrap)
  badge.setAttribute('role', 'status')
  const revealSlot = el('div', 'chest-open-reveal', center)

  // Summary view (shown after all items or Skip).
  const summary = el('div', 'chest-open-summary', root)
  summary.hidden = true
  const summaryTitle = el('h2', 'chest-open-summary-title', summary)
  const summarySub = el('p', 'chest-open-summary-sub', summary)
  const summaryGrid = el('div', 'chest-open-grid', summary)

  // Bottom pulsing hint.
  const hint = el('div', 'chest-open-hint', root)
  hint.setAttribute('aria-live', 'polite')

  let phase: Phase = 'closed'
  let currentBox: OpeningBox | null = null
  let currentRewards: readonly OpeningReward[] = []
  let doneCb: (() => void) | null = null
  let showcase: ChestShowcase | null = null
  let reducedMotion = false
  let openedAt = 0
  let revealIndex = 0
  let advancing = false
  let shakeTimer = 0
  let openTimer = 0
  let leaveTimer = 0
  let impactShakeTimer = 0

  function clearTimers() {
    window.clearTimeout(shakeTimer)
    window.clearTimeout(openTimer)
    window.clearTimeout(leaveTimer)
    window.clearTimeout(impactShakeTimer)
    shakeTimer = 0
    openTimer = 0
    leaveTimer = 0
    impactShakeTimer = 0
  }

  function disposeShowcase() {
    showcase?.dispose()
    showcase = null
  }

  function setPhaseClass(next: Phase) {
    phase = next
    root.dataset.phase = next
  }

  function updateBadge(count: number) {
    setText(badge, String(count))
    badge.setAttribute('aria-label', t().remaining(count))
    badge.classList.toggle('is-zero', count <= 0)
  }

  function paintStageFallback() {
    stage.innerHTML = CHEST_FALLBACK
  }

  function triggerShakeCss() {
    if (reducedMotion) return
    root.classList.remove('impact')
    void root.offsetWidth
    root.classList.add('impact')
    window.clearTimeout(impactShakeTimer)
    impactShakeTimer = window.setTimeout(() => root.classList.remove('impact'), 140)
  }

  function triggerBurst() {
    if (reducedMotion) return
    burst.classList.remove('active')
    void burst.offsetWidth
    burst.classList.add('active')
  }

  function triggerFlash(light = false) {
    if (reducedMotion) return
    flash.classList.remove('active', 'light')
    void flash.offsetWidth
    flash.classList.add('active')
    if (light) flash.classList.add('light')
  }

  function enterShake() {
    if (phase !== 'drop') return
    window.clearTimeout(shakeTimer)
    shakeTimer = 0
    setPhaseClass('shake')
    setText(hint, t().tapToOpen)
  }

  function buildRewardCard(reward: OpeningReward, mini: boolean): HTMLElement {
    const color = colorOf(reward)
    const rank = rankOf(reward)
    const card = document.createElement('div')
    card.className = mini ? 'chest-open-mini' : 'chest-open-card'
    card.style.setProperty('--rc', color)
    card.dataset.kind = reward.kind
    card.dataset.rank = String(rank)

    const kindLabel = el('span', 'chest-open-kind', card)
    const isSkin = reward.kind === 'weaponSkin' || reward.kind === 'characterSkin'
    kindLabel.textContent = mini && isSkin ? t().skin : (t().kinds[reward.kind] ?? reward.kind)

    if (reward.kind === 'card') {
      const def = cardById(reward.card)
      const face = el('div', 'chest-open-card-face cards-card', card)
      renderCardFace(def, face, mini)
    } else if (isCurrency(reward)) {
      const body = el('div', 'chest-open-item-body', card)
      const art = el('div', 'chest-open-item-art', body)
      const img = el('img', 'chest-open-currency-img', art)
      img.src = CURRENCY_ICON_URL[reward.kind === 'coins' ? 'coin' : 'gem']
      img.alt = ''
      img.draggable = false
      el('span', 'chest-open-amount', body).textContent = `+${reward.amount}`
    } else {
      const body = el('div', 'chest-open-item-body', card)
      // Diagonal shine only for legendary/mythic (rank >= 4).
      if (rank >= 4) body.classList.add('chest-open-item-body--shine')

      const rarityLabel = strings.store.itemRarities[reward.rarity] ?? reward.rarity
      el('span', 'chest-open-item-rarity', body).textContent = rarityLabel

      const art = el('div', 'chest-open-item-art', body)
      if (reward.kind === 'characterSkin') {
        const url = getSkinUrl()
        if (url) {
          const img = el('img', 'chest-open-skin-img', art)
          img.src = url
          img.alt = ''
          img.draggable = false
        } else {
          art.innerHTML = SKIN_FALLBACK
        }
      } else if (reward.kind === 'weaponSkin') {
        // The weapon's own picture painted in the rarity color, with SKIN over it.
        const paint = el('span', 'chest-open-weapon-skin', art)
        paint.style.setProperty('--icon', `url("${weaponIconUrl(reward.weapon)}")`)
        el('span', 'chest-open-skin-tag', art).textContent = t().skin
      } else {
        const img = el('img', 'chest-open-weapon-img', art)
        img.src = weaponIconUrl(reward.weapon)
        img.alt = ''
        img.draggable = false
      }

      const name =
        reward.kind === 'characterSkin'
          ? strings.store.mysterySkin
          : (strings.weapons[reward.weapon] ?? reward.weapon)
      el('span', 'chest-open-item-name', body).textContent = name
    }

    if (!isCurrency(reward) && reward.duplicateCoins) {
      card.classList.add('chest-open-duplicate')
      const note = el('span', 'chest-open-refund', card)
      const gems = reward.duplicateGems ?? 0
      note.setAttribute('aria-label', t().duplicateLabel(reward.duplicateCoins, gems))
      if (!mini) el('span', '', note).textContent = t().duplicate
      el('span', '', note).textContent = `+${reward.duplicateCoins}`
      currencyIcon(note, 'coin')
      if (gems > 0) {
        note.classList.add('chest-open-refund--gems')
        el('span', 'chest-open-refund-gems', note).textContent = `+${gems}`
        currencyIcon(note, 'gem')
      }
    }

    if (!mini && rank >= 4 && !reducedMotion) {
      const sparkles = el('div', 'chest-open-sparkles', card)
      sparkles.setAttribute('aria-hidden', 'true')
      for (let i = 0; i < SPARKLE_COUNT; i++) {
        const s = el('span', 'chest-open-sparkle', sparkles)
        // Evenly around an ellipse just outside the card (the layer is the card box).
        const a = (i / SPARKLE_COUNT) * Math.PI * 2 - Math.PI / 2
        s.style.setProperty('--x', `${(50 + 62 * Math.cos(a)).toFixed(1)}%`)
        s.style.setProperty('--y', `${(50 + 56 * Math.sin(a)).toFixed(1)}%`)
        s.style.setProperty('--i', String(i))
      }
    }

    return card
  }

  function showReveal(index: number) {
    clearTimers()
    advancing = false
    if (index >= currentRewards.length) {
      showSummary()
      return
    }
    revealIndex = index
    const reward = currentRewards[index]
    if (!reward) {
      showSummary()
      return
    }
    const rank = rankOf(reward)
    const color = colorOf(reward)

    setPhaseClass('reveal')
    root.style.setProperty('--rc', color)
    updateBadge(Math.max(0, currentRewards.length - 1 - index))
    setText(hint, t().tapToContinue)

    const card = buildRewardCard(reward, false)
    revealSlot.replaceChildren(card)

    if (rank >= 4) {
      triggerFlash()
      haptics.success()
    } else if (rank === 3) {
      triggerFlash()
      haptics.hit()
    } else if (rank === 2) {
      triggerFlash(true)
      haptics.tick()
    } else {
      haptics.tick()
    }
  }

  function showSummary() {
    clearTimers()
    advancing = false
    if (!currentBox) return
    setPhaseClass('summary')
    root.style.setProperty('--rc', currentBox.model.color)
    skipBtn.hidden = true
    badge.hidden = true
    revealSlot.replaceChildren()
    stageWrap.hidden = true
    summary.hidden = false
    setText(summaryTitle, t().summaryTitle)
    setText(summarySub, currentBox.title)
    setText(hint, currentBox.lastHint ?? t().tapToBack)

    summaryGrid.replaceChildren()
    summaryGrid.classList.toggle(
      'chest-open-grid--refunds',
      currentRewards.some((r) => !isCurrency(r) && !!r.duplicateCoins),
    )
    currentRewards.forEach((reward, i) => {
      const mini = buildRewardCard(reward, true)
      mini.style.setProperty('--stagger', `${i * 60}ms`)
      summaryGrid.appendChild(mini)
    })
    equalizeMinis()
    // Icons that load later make their card taller: measure again then.
    for (const img of summaryGrid.querySelectorAll('img')) {
      if (!img.complete) img.addEventListener('load', equalizeMinis, { once: true })
    }
    haptics.success()
  }

  /**
   * Flex-wrap stretches each row to its own tallest card, so two rows could differ: give every
   * mini the height of the tallest one (measured with no fixed height first).
   */
  function equalizeMinis() {
    const minis = [...summaryGrid.children] as HTMLElement[]
    for (const m of minis) m.style.height = ''
    let tallest = 0
    for (const m of minis) tallest = Math.max(tallest, m.offsetHeight)
    if (tallest > 0) for (const m of minis) m.style.height = `${tallest}px`
  }
  // The minis are sized in --u (viewport): measure again when the screen changes.
  window.addEventListener('resize', () => {
    if (!summary.hidden) equalizeMinis()
  })

  function beginOpen() {
    if (phase !== 'drop' && phase !== 'shake') return
    clearTimers()
    setPhaseClass('open')
    setText(hint, '')
    haptics.tick()
    triggerBurst()
    if (showcase) {
      showcase.open()
      openTimer = window.setTimeout(() => {
        if (phase === 'open') showReveal(0)
      }, OPEN_FALLBACK_MS)
    } else {
      showReveal(0)
    }
  }

  function finish() {
    const cb = doneCb
    close()
    cb?.()
  }

  function advance() {
    if (phase === 'closed') return
    if (phase === 'drop') {
      if (performance.now() - openedAt < DROP_IGNORE_MS) return
      beginOpen()
      return
    }
    if (phase === 'shake') {
      beginOpen()
      return
    }
    if (phase === 'open') {
      return
    }
    if (phase === 'reveal') {
      if (advancing) return
      if (reducedMotion) {
        showReveal(revealIndex + 1)
        return
      }
      advancing = true
      const currentCard = revealSlot.firstElementChild
      currentCard?.classList.add('leaving')
      leaveTimer = window.setTimeout(() => {
        if (phase === 'reveal') showReveal(revealIndex + 1)
      }, CARD_LEAVE_MS)
      return
    }
    if (phase === 'summary') {
      haptics.tick()
      finish()
    }
  }

  root.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (skipBtn.contains(e.target as Node)) return
    e.preventDefault()
    advance()
  })

  function open(box: OpeningBox, rewards: readonly OpeningReward[], onDone: () => void) {
    clearTimers()
    disposeShowcase()
    currentBox = box
    currentRewards = rewards
    doneCb = onDone
    revealIndex = 0
    advancing = false
    reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false
    openedAt = performance.now()

    const chestColor = box.model.color
    root.style.setProperty('--chest-rc', chestColor)
    root.style.setProperty('--rc', chestColor)
    root.setAttribute('aria-label', box.title)
    root.classList.remove('impact')
    burst.classList.remove('active')
    flash.classList.remove('active', 'light')

    stage.replaceChildren()
    revealSlot.replaceChildren()
    summaryGrid.replaceChildren()
    stageWrap.hidden = false
    summary.hidden = true
    skipBtn.hidden = false
    badge.hidden = false
    updateBadge(rewards.length)

    root.hidden = false
    root.classList.add('open')

    if (reducedMotion) {
      setPhaseClass('shake')
      setText(hint, t().tapToOpen)
    } else {
      setPhaseClass('drop')
      setText(hint, '')
      shakeTimer = window.setTimeout(() => enterShake(), DROP_FALLBACK_MS)
    }

    try {
      showcase = createChestShowcase(stage, box.model, {
        mode: 'opening',
        yaw: OPENING_YAW,
        still: reducedMotion,
        onImpact: () => {
          haptics.tick()
          triggerShakeCss()
          if (phase === 'drop') {
            window.clearTimeout(shakeTimer)
            shakeTimer = window.setTimeout(() => enterShake(), DROP_TO_SHAKE_AFTER_IMPACT_MS)
          }
        },
        onOpened: () => {
          if (phase === 'open') showReveal(0)
        },
        onFail: () => {
          disposeShowcase()
          paintStageFallback()
          if (phase === 'drop') enterShake()
          else if (phase === 'open') showReveal(0)
        },
      })
    } catch (e) {
      console.warn('Chest opening showcase could not be created', e)
      showcase = null
      paintStageFallback()
      if (phase === 'drop') enterShake()
    }

    root.focus({ preventScroll: true })
  }

  function close() {
    if (phase === 'closed') return
    clearTimers()
    disposeShowcase()
    setPhaseClass('closed')
    currentBox = null
    currentRewards = []
    doneCb = null
    advancing = false
    stage.replaceChildren()
    revealSlot.replaceChildren()
    summaryGrid.replaceChildren()
    summary.hidden = true
    root.classList.remove('open', 'impact')
    burst.classList.remove('active')
    flash.classList.remove('active', 'light')
    root.hidden = true
  }

  function handleKey(e: KeyboardEvent) {
    if (phase === 'closed') return
    if (e.isComposing || e.altKey || e.ctrlKey || e.metaKey) return
    const key = e.key
    if (key === 'Escape') {
      e.preventDefault()
      if (e.repeat) return
      if (phase === 'summary') {
        haptics.tick()
        finish()
      } else {
        haptics.tick()
        showSummary()
      }
      return
    }
    if (key === 'Enter' || key === ' ') {
      if (document.activeElement === skipBtn && !skipBtn.hidden) {
        e.preventDefault()
        if (!e.repeat) {
          haptics.tick()
          showSummary()
        }
        return
      }
      e.preventDefault()
      if (!e.repeat) advance()
      return
    }
    if (key === 'Tab') {
      e.preventDefault()
      if (!skipBtn.hidden && document.activeElement !== skipBtn) {
        skipBtn.focus({ preventScroll: true })
      } else {
        root.focus({ preventScroll: true })
      }
    }
  }

  return {
    get isOpen() {
      return phase !== 'closed'
    },
    open,
    close,
    handleKey,
  }
}
