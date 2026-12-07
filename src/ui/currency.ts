import coinUrl from './currencyIcons/coin.png'
import gemUrl from './currencyIcons/gem.png'
import { el } from './dom'

export type LobbyCurrency = 'coin' | 'gem'

export const CURRENCY_ICON_URL: Record<LobbyCurrency, string> = {
  coin: coinUrl,
  gem: gemUrl,
}

/**
 * Lobby currency icon (`<img>`, cropped game art). Used across the lobby, Arsenal, Store,
 * Personagens and weapon mods; in-run coins (HUD, in-run shop, turret placement) use `coinIcon`
 * from `ui/dom.ts`, which shows the same `coin.png`.
 */
export function currencyIcon(
  parent: HTMLElement,
  kind: LobbyCurrency,
  className = 'currency-icon',
): HTMLImageElement {
  const img = el('img', className, parent)
  img.src = CURRENCY_ICON_URL[kind]
  img.alt = ''
  img.draggable = false
  img.setAttribute('aria-hidden', 'true')
  return img
}
