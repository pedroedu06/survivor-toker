import { createInputState, type InputState } from '../core/input'
import { quantizeInput } from '../core/inputLog'
import { createJoystick } from './joystick'
import { createKeyboard } from './keyboard'

/** Projects a screen point (CSS px) onto the ground plane. Returns false if it misses. */
export type ScreenToGround = (
  clientX: number,
  clientY: number,
  out: { x: number; z: number },
) => boolean

/** What the input needs from the game to aim-lock on a tap (read-only). */
export type AimAssist = {
  /** Writes the nearest live zombie's position into `out`; false if there is none. */
  nearestZombie(out: { x: number; z: number }): boolean
  /** Shots fired so far (a tap burst lasts until at least one shot left). */
  shots(): number
  /** Current shots per second of the equipped weapon. */
  fireRate(): number
  /** The player is aiming a thrown ult now, and how far it goes (m). */
  ultAiming(): boolean
  ultRange(): number
}

/** Where a thrown ult is being aimed, from the player (m). Presentation only. */
export type UltAim = { x: number; z: number }

/** Tap burst: at most this long, at least one shot. */
const BURST_MAX = 0.3
const BURST_LIMIT = 1

/** Mouse clicks on these do not pull the trigger (buttons, panels, menus). */
const UI_TARGET = 'button, input, textarea, select, a, .shop, .dev-panel, .pause, .modal'

export type InputSource = {
  /** Reused every frame; the simulation reads it on each fixed step. */
  readonly state: InputState
  /** Samples devices into `state`. Call once per rendered frame, before stepping. */
  poll(playerX: number, playerZ: number): void
  /** Queues a one-step "skip intermission" command (from the HUD button). */
  requestSkip(): void
  /** Queues a one-step "reload" command (R key / HUD button). */
  requestReload(): void
  /** Queues a one-step "switch auto-fire" command (AUTO button / V key). */
  requestToggleAutoFire(): void
  /** Queues a one-step "switch to this loadout slot" command (weapon bar / Q / wheel). */
  requestSwitchWeapon(slot: number): void
  /** Queues a one-step "open the Mystery Box" command (box button / E). */
  requestOpenBox(): void
  /** Queues a one-step "ult" command (ult button / X). */
  requestUlt(): void
  /** Thrown ult (Bombernite) with the mouse: starts aiming, or puts it away if already aiming. */
  toggleUltAim(): void
  /** Thrown ult by touch: finger down on the ult stick, its drag (-1..1) and how it ended. */
  startUltAim(): void
  moveUltAim(x: number, z: number): void
  /** `tap`: throws at the nearest zombie in range. A finger back at the center cancels. */
  endUltAim(how: 'throw' | 'tap' | 'cancel'): void
  /** Aim shown on the ground while `ultAiming`. */
  readonly ultAim: UltAim
  /** Queues a one-step "buy this shop item" command. */
  requestBuy(id: string): void
  /** Queues a one-step "use this inventory item" command. */
  requestUse(id: string): void
  /** Queues a one-step "buy next weapon upgrade level" command. */
  requestUpgrade(id: string): void
  /** Queues a one-step base command (`upgrade:n`, `repair:s`, `turret:e`...). */
  requestBase(cmd: string): void
  /** Queues dev command(s) (see systems/dev.ts). They go through the sim, so replays match. */
  requestDev(cmd: string): void
  /** Call after each simulation step so one-step commands are not repeated. */
  consumeCommands(): void
  dispose(): void
}

/**
 * Twin-stick input.
 * Move: left joystick (touch) wins while held, otherwise WASD/arrows.
 * Aim: right joystick (touch) wins while held, otherwise the mouse cursor (PC).
 * No aim input => aim (0, 0) and the player keeps its last aim.
 * Trigger (used when auto-fire is off): dragging the right joystick fires (Brawl Stars style),
 * a quick tap on it fires a short burst at the nearest zombie; on PC the left mouse button or
 * space held.
 */
export function createInputSource(
  uiRoot: HTMLElement,
  screenToGround: ScreenToGround,
  assist?: AimAssist,
): InputSource {
  const state = createInputState()
  const moveStick = createJoystick(uiRoot, 'left')
  const aimStick = createJoystick(uiRoot, 'right', { fixed: true })
  const keyboard = createKeyboard()
  const dir = { x: 0, z: 0 }
  const ground = { x: 0, z: 0 }

  let skipRequested = false
  let reloadRequested = false
  let toggleAutoRequested = false
  let switchRequested = -1
  let openBoxRequested = false
  let ultRequested = false
  /** Who is aiming the thrown ult. Its aim is an offset from the player, in meters. */
  let ultMode: 'none' | 'touch' | 'mouse' = 'none'
  const ultAim: UltAim = { x: 0, z: 0 }
  let throwRequested = -1
  let cancelRequested = false
  /** Direction of the throw: kept until a step consumes the command. */
  const throwDir = { x: 0, z: 0 }
  let mouseFiring = false
  let spaceFiring = false
  /** Tap burst in progress: seconds left (real time) and the shot count when it started. */
  let burstLeft = 0
  let burstLimit = 0
  let burstShots = 0
  let lastPollMs = performance.now()
  let playerAtX = 0
  let playerAtZ = 0
  const target = { x: 0, z: 0 }
  let buyRequested = ''
  let useRequested = ''
  let upgradeRequested = ''
  let baseRequested = ''
  let devRequested = ''
  let mouseActive = false
  let mouseX = 0
  let mouseY = 0
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') return
    mouseActive = true
    mouseX = e.clientX
    mouseY = e.clientY
  }
  // A touch means we are on a phone (or emulating one): stop following the mouse.
  const onPointerDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse') mouseActive = false
  }
  // PC trigger: left mouse button on the game (not on the UI), or space.
  const onMouseDown = (e: PointerEvent) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return
    const el = e.target as Element | null
    if (el?.closest(UI_TARGET)) return
    // Aiming the ult: this click throws it instead of shooting.
    if (ultMode === 'mouse' && (ultRequested || assist?.ultAiming())) throwUlt()
    else mouseFiring = true
  }
  const onMouseUp = (e: PointerEvent) => {
    if (e.pointerType === 'mouse' && e.button === 0) mouseFiring = false
  }
  const onKey = (e: KeyboardEvent) => {
    if (e.code !== 'Space') return
    const el = e.target as Element | null
    if (el?.closest('input, textarea')) return
    spaceFiring = e.type === 'keydown'
    e.preventDefault()
  }
  const releaseTrigger = () => {
    mouseFiring = false
    spaceFiring = false
  }
  const throwUlt = () => {
    throwRequested = Math.hypot(ultAim.x, ultAim.z)
    throwDir.x = ultAim.x
    throwDir.z = ultAim.z
    ultMode = 'none'
  }
  const cancelUlt = () => {
    if (ultMode === 'none') return
    ultMode = 'none'
    cancelRequested = true
  }
  const onContextMenu = (e: MouseEvent) => {
    if (ultMode !== 'mouse') return
    e.preventDefault()
    cancelUlt()
  }
  const onBlur = () => {
    releaseTrigger()
    cancelUlt()
  }
  window.addEventListener('contextmenu', onContextMenu)
  window.addEventListener('pointermove', onPointerMove)
  window.addEventListener('pointerdown', onPointerDown, true)
  window.addEventListener('pointerdown', onMouseDown)
  window.addEventListener('pointerup', onMouseUp)
  window.addEventListener('keydown', onKey)
  window.addEventListener('keyup', onKey)
  window.addEventListener('blur', onBlur)

  return {
    state,
    poll(playerX, playerZ) {
      playerAtX = playerX
      playerAtZ = playerZ
      if (moveStick.active) moveStick.read(dir)
      else keyboard.read(dir)
      state.moveX = dir.x
      state.moveZ = dir.z

      const nowMs = performance.now()
      const dt = Math.min(0.1, (nowMs - lastPollMs) / 1000)
      lastPollMs = nowMs

      state.aimX = 0
      state.aimZ = 0
      let fire = mouseFiring || spaceFiring
      // Quick tap on the aim stick: burst at the nearest zombie (aim lock).
      if (aimStick.consumeTap() && assist?.nearestZombie(target)) {
        burstLeft = Math.min(BURST_MAX, 0.9 / Math.max(0.1, assist.fireRate()))
        burstLimit = BURST_LIMIT
        burstShots = assist.shots()
      }
      if (aimStick.active) {
        aimStick.read(dir)
        state.aimX = dir.x
        state.aimZ = dir.z
        // Dragged out of the dead zone: aim and fire. A new drag cancels a burst.
        if (dir.x !== 0 || dir.z !== 0) {
          fire = true
          burstLeft = burstLimit = 0
        }
      } else if (burstLimit > 0 && assist?.nearestZombie(target)) {
        state.aimX = target.x - playerX
        state.aimZ = target.z - playerZ
        fire = true
        burstLeft -= dt
        burstLimit -= dt
        // Ends after its time, once at least one shot left (or at the hard limit).
        if ((burstLeft <= 0 && assist.shots() !== burstShots) || burstLimit <= 0) {
          burstLeft = burstLimit = 0
        }
      } else {
        burstLeft = burstLimit = 0
        if (mouseActive && screenToGround(mouseX, mouseY, ground)) {
          state.aimX = ground.x - playerX
          state.aimZ = ground.z - playerZ
        }
      }
      state.fire = fire

      // Thrown ult: its aim wins over the others until the throw reaches a step.
      if (ultMode !== 'none' && !ultRequested && !state.ult && !assist?.ultAiming()) {
        ultMode = 'none' // the sim put it away (round over, hidden...)
      }
      if (ultMode === 'mouse' && mouseActive && screenToGround(mouseX, mouseY, ground)) {
        ultAim.x = ground.x - playerX
        ultAim.z = ground.z - playerZ
        const len = Math.hypot(ultAim.x, ultAim.z)
        const range = assist?.ultRange() ?? 0
        if (len > range) {
          ultAim.x *= range / len
          ultAim.z *= range / len
        }
      }
      if (throwRequested >= 0) state.ultThrow = throwRequested
      throwRequested = -1
      if (cancelRequested) state.ultCancel = true
      cancelRequested = false
      if (state.ultThrow >= 0) {
        state.aimX = throwDir.x
        state.aimZ = throwDir.z
      } else if (ultMode !== 'none') {
        state.aimX = ultAim.x
        state.aimZ = ultAim.z
      }

      // Kept until a step consumes it, even if this frame runs no step.
      if (skipRequested) state.skipIntermission = true
      skipRequested = false
      if (reloadRequested) state.reload = true
      reloadRequested = false
      if (toggleAutoRequested) state.toggleAutoFire = true
      toggleAutoRequested = false
      if (switchRequested >= 0) state.switchWeapon = switchRequested
      switchRequested = -1
      if (openBoxRequested) state.openBox = true
      openBoxRequested = false
      if (ultRequested) state.ult = true
      ultRequested = false
      if (buyRequested) state.buyItem = buyRequested
      if (useRequested) state.useItem = useRequested
      buyRequested = ''
      useRequested = ''
      if (upgradeRequested) state.upgradeWeapon = upgradeRequested
      upgradeRequested = ''
      if (baseRequested) state.base = baseRequested
      baseRequested = ''
      if (devRequested) state.dev = state.dev ? `${state.dev};${devRequested}` : devRequested
      devRequested = ''

      // Round BEFORE the simulation sees it, so the recorded run replays exactly.
      quantizeInput(state)
    },
    requestDev(cmd) {
      devRequested = devRequested ? `${devRequested};${cmd}` : cmd
    },
    requestBuy(id) {
      buyRequested = id
    },
    requestUpgrade(id) {
      upgradeRequested = id
    },
    requestBase(cmd) {
      baseRequested = cmd
    },
    requestUse(id) {
      useRequested = id
    },
    requestSkip() {
      skipRequested = true
    },
    requestReload() {
      reloadRequested = true
    },
    requestToggleAutoFire() {
      toggleAutoRequested = true
    },
    requestSwitchWeapon(slot) {
      switchRequested = slot
    },
    requestOpenBox() {
      openBoxRequested = true
    },
    requestUlt() {
      ultRequested = true
    },
    ultAim,
    toggleUltAim() {
      if (ultMode !== 'none') return cancelUlt()
      ultRequested = true
      ultMode = 'mouse'
      ultAim.x = ultAim.z = 0
    },
    startUltAim() {
      ultRequested = true
      ultMode = 'touch'
      ultAim.x = ultAim.z = 0
    },
    moveUltAim(x, z) {
      if (ultMode !== 'touch') return
      const range = assist?.ultRange() ?? 0
      ultAim.x = x * range
      ultAim.z = z * range
    },
    endUltAim(how) {
      if (ultMode === 'none') return
      if (how === 'tap') {
        const range = assist?.ultRange() ?? 0
        ultAim.x = ultAim.z = 0
        if (assist?.nearestZombie(target)) {
          const dx = target.x - playerAtX
          const dz = target.z - playerAtZ
          if (Math.hypot(dx, dz) <= range) {
            ultAim.x = dx
            ultAim.z = dz
          }
        }
      }
      if (how !== 'cancel' && (ultAim.x !== 0 || ultAim.z !== 0)) throwUlt()
      else cancelUlt()
    },
    consumeCommands() {
      state.skipIntermission = false
      state.reload = false
      state.toggleAutoFire = false
      state.switchWeapon = -1
      state.openBox = false
      state.special = false
      state.ult = false
      state.ultThrow = -1
      state.ultCancel = false
      state.buyItem = ''
      state.useItem = ''
      state.upgradeWeapon = ''
      state.base = ''
      state.dev = ''
    },
    dispose() {
      moveStick.dispose()
      aimStick.dispose()
      keyboard.dispose()
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('pointerdown', onMouseDown)
      window.removeEventListener('pointerup', onMouseUp)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onKey)
      window.removeEventListener('blur', onBlur)
      window.removeEventListener('contextmenu', onContextMenu)
    },
  }
}
