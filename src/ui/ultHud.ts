import type { World } from '../core/world'
import type { UltDef } from '../data/ults'
import { activeRage, canUlt, ultReady } from '../systems/ult'
import { el, onPress, setText } from './dom'
import { haptics } from './haptics'
import { HOTKEY_LABELS } from './hotkeys'
import { stickAxis, TAP_MS, TAP_SLOP } from './joystick'
import { strings } from './strings'

export type UltHud = { update(world: World): void }

/** A thrown ult by touch: hold the button, drag to aim, let go to throw. */
export type UltStick = {
  start(): void
  /** Drag from the center, -1..1 on each axis (0, 0 = center: letting go cancels). */
  move(x: number, z: number): void
  end(how: 'throw' | 'tap' | 'cancel'): void
}

const ICONS: Record<UltDef['kind'], string> = {
  dash: '⚔️',
  bullets: '🎯',
  cards: '🃏',
  spin: '🏴‍☠️',
  bomb: '🧨',
  burst: '🔥',
  rage: '💢',
}

/** Ult button: shows up in the action arc once enough zombies were killed. */
export function createUltHud(arc: HTMLElement, press: () => void, stick: UltStick): UltHud {
  const button = el('button', 'ult-button', arc)
  button.type = 'button'
  button.dataset.key = HOTKEY_LABELS.ult
  button.setAttribute('aria-label', strings.ult)
  button.hidden = true
  const icon = el('span', 'ult-icon', button)
  el('span', 'ult-label', button).textContent = strings.ultShort
  const base = el('div', 'ult-stick', button)
  const knob = el('div', 'ult-stick-knob', base)

  // The gunner's boost: the seconds left take the button's place.
  const timer = el('div', 'ult-timer', arc)
  timer.setAttribute('role', 'timer')
  timer.hidden = true
  el('span', 'ult-timer-icon', timer).textContent = ICONS.rage
  const seconds = el('span', 'ult-timer-seconds', timer)
  let shownSeconds = -1

  let shown = false
  /** The ult now is aimed before it is used (Bombernite). */
  let thrown = false
  let pointer = -1
  let centerX = 0
  let centerY = 0
  let downAt = 0
  let travel = 0
  let downX = 0
  let downY = 0
  const drag = { x: 0, z: 0 }

  const follow = (x: number, y: number) => {
    const r = Math.max(30, base.offsetWidth / 2)
    let dx = x - centerX
    let dy = y - centerY
    const len = Math.hypot(dx, dy)
    if (len > r) {
      dx *= r / len
      dy *= r / len
    }
    knob.style.transform = `translate(${dx}px, ${dy}px)`
    stickAxis(dx / r, dy / r, drag)
    stick.move(drag.x, drag.z)
  }
  const release = (how: 'throw' | 'tap' | 'cancel') => {
    pointer = -1
    button.classList.remove('held')
    knob.style.transform = ''
    stick.end(how)
  }

  // Touch on a thrown ult: the button turns into a stick. Everything else is a plain press.
  button.addEventListener('pointerdown', (e) => {
    if (!thrown || e.pointerType === 'mouse') return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (pointer !== -1) return
    pointer = e.pointerId
    haptics.tick()
    const rect = button.getBoundingClientRect()
    centerX = rect.left + rect.width / 2
    centerY = rect.top + rect.height / 2
    downX = e.clientX
    downY = e.clientY
    downAt = performance.now()
    travel = 0
    button.classList.add('held')
    stick.start()
    try {
      button.setPointerCapture(e.pointerId)
    } catch {
      // Already released: the stick still works without the capture.
    }
  })
  button.addEventListener('pointermove', (e) => {
    if (e.pointerId !== pointer) return
    travel = Math.max(travel, Math.hypot(e.clientX - downX, e.clientY - downY))
    // A finger that has not moved yet is not aiming, even off the button's center.
    if (travel >= TAP_SLOP) follow(e.clientX, e.clientY)
  })
  button.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return
    const tap = travel < TAP_SLOP && performance.now() - downAt < TAP_MS
    release(tap ? 'tap' : 'throw')
  })
  for (const type of ['pointercancel', 'lostpointercapture'] as const) {
    button.addEventListener(type, (e) => {
      if (e.pointerId === pointer) release('cancel')
    })
  }
  onPress(button, () => {
    haptics.tick()
    press()
  })

  return {
    update(world) {
      const def = world.character?.ult
      const rage = activeRage(world)
      const left = rage && world.round.phase !== 'failed' ? Math.ceil(world.player.rageTimer) : 0
      if (left !== shownSeconds) {
        shownSeconds = left
        timer.hidden = left === 0
        setText(seconds, String(left))
        timer.classList.toggle('ending', left <= 5)
      }
      if (rage)
        timer.style.setProperty('--left', (world.player.rageTimer / rage.duration).toFixed(3))
      const bomb = def?.kind === 'bomb'
      // It stays up while a thrown ult is being aimed.
      const ready = bomb ? ultReady(world) : canUlt(world)
      if (ready === shown) return
      shown = ready
      button.hidden = !ready
      if (!ready && pointer !== -1) release('cancel')
      if (ready && def) {
        thrown = bomb
        icon.textContent = knob.textContent = ICONS[def.kind]
      }
    },
  }
}
