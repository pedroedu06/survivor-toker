/**
 * Virtual joysticks (touch/pen only, Pointer Events).
 * - Floating (move, left half): appears where the finger touches.
 * - Fixed (aim, bottom right): always visible at its spot, like the attack stick of Brawl
 *   Stars. Its touch area is only the stick itself, so the buttons around it stay free.
 */
export type Joystick = {
  /** True while a finger is holding the stick. */
  readonly active: boolean
  /** Writes the analog direction into `out` (length 0..1, dead zone applied). */
  read(out: { x: number; z: number }): void
  /** True once after a quick tap (short touch that barely moved). */
  consumeTap(): boolean
  dispose(): void
}

/** Fraction of the radius ignored near the center. */
const DEAD_ZONE = 0.15
/** A touch shorter than this (ms) that moved less than TAP_SLOP (px) is a tap. */
export const TAP_MS = 250
export const TAP_SLOP = 12

/**
 * Stick output for a drag of `x`, `y` radii: 0 inside the dead zone, then smoothly up to 1 at the
 * rim (`z` = down on the screen).
 */
export function stickAxis(x: number, y: number, out: { x: number; z: number }): void {
  const len = Math.hypot(x, y)
  const scale = len <= DEAD_ZONE ? 0 : (len - DEAD_ZONE) / (1 - DEAD_ZONE) / len
  out.x = x * scale
  out.z = y * scale
}

export type JoystickSide = 'left' | 'right'

export type JoystickOptions = {
  /** Fixed at its CSS position (bottom right) instead of floating where the finger lands. */
  fixed?: boolean
}

export function createJoystick(
  parent: HTMLElement,
  side: JoystickSide,
  options: JoystickOptions = {},
): Joystick {
  const fixed = options.fixed ?? false
  const zone = document.createElement('div')
  zone.className = `joystick-zone joystick-zone--${side}${fixed ? ' joystick-zone--fixed' : ''}`
  const base = document.createElement('div')
  base.className = 'joystick-base'
  const knob = document.createElement('div')
  knob.className = 'joystick-knob'
  base.appendChild(knob)
  zone.appendChild(base)
  parent.appendChild(zone)
  if (fixed) base.classList.add('visible')

  let pointerId = -1
  let originX = 0
  let originY = 0
  let dx = 0
  let dy = 0
  let downX = 0
  let downY = 0
  let downAt = 0
  let travel = 0
  let tapped = false

  /** Knob travel in CSS px: the base's radius (it scales with the UI). */
  const radius = () => Math.max(30, base.offsetWidth / 2)

  const show = (x: number, y: number) => {
    const r = radius()
    base.style.transform = `translate(${x - r}px, ${y - r}px)`
    base.classList.add('visible')
  }

  const moveKnob = () => {
    knob.style.transform = `translate(${dx}px, ${dy}px)`
  }

  const follow = (clientX: number, clientY: number) => {
    dx = clientX - originX
    dy = clientY - originY
    const len = Math.hypot(dx, dy)
    const r = radius()
    if (len > r) {
      dx = (dx / len) * r
      dy = (dy / len) * r
    }
    moveKnob()
  }

  const onDown = (e: PointerEvent) => {
    // Touch/pen only: on PC the mouse aims, and WASD moves.
    if (pointerId !== -1 || e.pointerType === 'mouse') return
    pointerId = e.pointerId
    downX = e.clientX
    downY = e.clientY
    downAt = performance.now()
    travel = 0
    if (fixed) {
      // The stick stays put: direction is measured from its center.
      const rect = base.getBoundingClientRect()
      originX = rect.left + rect.width / 2
      originY = rect.top + rect.height / 2
      base.classList.add('held')
      follow(e.clientX, e.clientY)
    } else {
      originX = e.clientX
      originY = e.clientY
      dx = 0
      dy = 0
      show(originX, originY)
      moveKnob()
    }
    e.preventDefault()
    try {
      // Keeps receiving moves even if the finger leaves the zone.
      zone.setPointerCapture(e.pointerId)
    } catch {
      // Capture can fail for already-released pointers; the stick still works without it.
    }
  }

  const onMove = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    travel = Math.max(travel, Math.hypot(e.clientX - downX, e.clientY - downY))
    follow(e.clientX, e.clientY)
  }

  const onUp = (e: PointerEvent) => {
    if (e.pointerId !== pointerId) return
    pointerId = -1
    if (e.type === 'pointerup' && travel < TAP_SLOP && performance.now() - downAt < TAP_MS) {
      tapped = true
    }
    dx = 0
    dy = 0
    if (fixed) {
      base.classList.remove('held')
      moveKnob()
    } else {
      base.classList.remove('visible')
    }
  }

  zone.addEventListener('pointerdown', onDown)
  zone.addEventListener('pointermove', onMove)
  zone.addEventListener('pointerup', onUp)
  zone.addEventListener('pointercancel', onUp)

  return {
    get active() {
      return pointerId !== -1
    },
    read(out) {
      const r = radius()
      stickAxis(dx / r, dy / r, out)
    },
    consumeTap() {
      const t = tapped
      tapped = false
      return t
    },
    dispose() {
      zone.remove()
    },
  }
}
