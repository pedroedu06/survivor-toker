/** PC keyboard shortcuts (event.code, so they work on any keyboard layout). */
export const HOTKEYS = {
  shop: 'KeyH',
  skip: 'KeyF',
  reload: 'KeyR',
  autoFire: 'KeyV',
  /** Next weapon in the loadout (the mouse wheel also switches). */
  nextWeapon: 'KeyQ',
  /** Open the Mystery Box (intermission, next to it). */
  openBox: 'KeyE',
  /** The weapon's special (pirate's fury). */
  special: 'KeyG',
  /** The character's ult, once charged. */
  ult: 'KeyX',
  /** 1, 2, 3 = the potion quick-use buttons, in HUD order. */
  potions: ['Digit1', 'Digit2', 'Digit3'],
} as const

/** Label shown on buttons (only on devices with a mouse, see CSS). */
export const HOTKEY_LABELS = {
  shop: 'H',
  skip: 'F',
  reload: 'R',
  autoFire: 'V',
  nextWeapon: 'Q',
  openBox: 'E',
  special: 'G',
  ult: 'X',
  potions: ['1', '2', '3'],
} as const

export type HotkeyActions = {
  toggleShop(): void
  skip(): void
  reload(): void
  openBox(): void
  special(): void
  ult(): void
  toggleAutoFire(): void
  /** +1 = next weapon, -1 = previous. */
  cycleWeapon(step: number): void
  usePotion(index: number): void
  /** False while paused / typing in a text box: shortcuts are ignored. */
  enabled(): boolean
}

/** `signal` removes the listeners (the run is disposed when the player changes map). */
export function installHotkeys(
  actions: HotkeyActions,
  signal: AbortSignal = new AbortController().signal,
): void {
  window.addEventListener(
    'keydown',
    (e) => {
      if (e.repeat || !actions.enabled()) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return

      if (e.code === HOTKEYS.shop) actions.toggleShop()
      else if (e.code === HOTKEYS.skip) actions.skip()
      else if (e.code === HOTKEYS.reload) actions.reload()
      else if (e.code === HOTKEYS.autoFire) actions.toggleAutoFire()
      else if (e.code === HOTKEYS.nextWeapon) actions.cycleWeapon(1)
      else if (e.code === HOTKEYS.openBox) actions.openBox()
      else if (e.code === HOTKEYS.special) actions.special()
      else if (e.code === HOTKEYS.ult) actions.ult()
      else {
        const i = (HOTKEYS.potions as readonly string[]).indexOf(e.code)
        if (i < 0) return
        actions.usePotion(i)
      }
      e.preventDefault()
    },
    { signal },
  )
  // Mouse wheel over the game (not over a scrolling panel like the shop) switches weapons.
  let lastWheel = 0
  window.addEventListener(
    'wheel',
    (e) => {
      if (!actions.enabled() || e.deltaY === 0) return
      const target = e.target as HTMLElement | null
      if (target?.closest('.shop, .pause, .dev-panel, .modal')) return
      const now = performance.now()
      if (now - lastWheel < 150) return // one notch = one switch
      lastWheel = now
      actions.cycleWeapon(e.deltaY > 0 ? 1 : -1)
    },
    { passive: true, signal },
  )
}
