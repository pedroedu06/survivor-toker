import coinUrl from './currencyIcons/coin.png'
/** Creates an element with a class and appends it to `parent`. */
export function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.className = className
  parent.appendChild(node)
  return node
}

/** Creates a button that calls `onClick`. */
export function button(
  className: string,
  parent: HTMLElement,
  text: string,
  onClick: () => void,
): HTMLButtonElement {
  const b = el('button', className, parent)
  b.type = 'button'
  b.textContent = text
  b.addEventListener('click', onClick)
  return b
}

/**
 * Calls `fn` the moment the button is pressed (pointerdown). For in-game actions (reload,
 * AUTO, potions, pause): it works with another finger already on the screen (the move stick),
 * where mobile browsers send no `click` for the second finger. Keyboard activation (Enter /
 * Space on a focused button) still works through `click` with `detail === 0`.
 */
export function onPress(b: HTMLButtonElement, fn: () => void): void {
  b.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    if (b.disabled) return
    e.preventDefault()
    fn()
  })
  b.addEventListener('click', (e) => {
    if (e.detail === 0 && !b.disabled) fn()
  })
}

/**
 * Like `onPress`, but fires when the finger is lifted over the button (a tap): for buttons
 * that open or skip something, so a finger sliding over them does not trigger them.
 */
export function onTap(b: HTMLButtonElement, fn: () => void): void {
  let pointer = -1
  b.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    pointer = e.pointerId
    e.preventDefault()
  })
  b.addEventListener('pointerup', (e) => {
    if (e.pointerId !== pointer) return
    pointer = -1
    const r = b.getBoundingClientRect()
    const inside =
      e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom
    if (inside && !b.disabled) fn()
  })
  b.addEventListener('pointercancel', () => {
    pointer = -1
  })
  b.addEventListener('click', (e) => {
    if (e.detail === 0 && !b.disabled) fn()
  })
}

/** Like `button`, but pressed with `onPress` (instant, multi-touch safe). */
export function pressButton(
  className: string,
  parent: HTMLElement,
  text: string,
  fn: () => void,
): HTMLButtonElement {
  const b = el('button', className, parent)
  b.type = 'button'
  b.textContent = text
  onPress(b, fn)
  return b
}

/** Like `button`, but triggered with `onTap` (on release over it, multi-touch safe). */
export function tapButton(
  className: string,
  parent: HTMLElement,
  text: string,
  fn: () => void,
): HTMLButtonElement {
  const b = el('button', className, parent)
  b.type = 'button'
  b.textContent = text
  onTap(b, fn)
  return b
}

/** In-run coin icon: the same `coin.png` art as the lobby wallet (`ui/currency.ts`). */
export function coinIcon(parent: HTMLElement): HTMLElement {
  const icon = el('img', 'coin-icon', parent)
  icon.src = coinUrl
  icon.alt = ''
  icon.draggable = false
  icon.setAttribute('aria-hidden', 'true')
  return icon
}

/** Sets text only when it changed (avoids DOM writes every frame). */
export function setText(node: HTMLElement, text: string): void {
  if (node.textContent !== text) node.textContent = text
}
