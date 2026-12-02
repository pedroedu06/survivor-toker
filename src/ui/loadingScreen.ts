import { el } from './dom'
import { strings } from './strings'

export type LoadingScreen = {
  show(): void
  hide(): void
  /** Sets real loading progress in [0, 1]. */
  setProgress(fraction: number): void
}

/**
 * Placeholder loading screen shown between pressing JOGAR in the lobby and entering the match:
 * uses `--lobby-bg`, "Carregando…" text, and a real progress bar (final design is [open]).
 */
export function createLoadingScreen(parent: HTMLElement): LoadingScreen {
  const root = el('div', 'lobby-loading', parent)
  root.hidden = true

  const box = el('div', 'lobby-loading-box', root)
  const label = el('div', 'lobby-loading-text', box)
  label.textContent = strings.loading

  const track = el('div', 'lobby-loading-track', box)
  track.setAttribute('role', 'progressbar')
  track.setAttribute('aria-valuemin', '0')
  track.setAttribute('aria-valuemax', '100')
  track.setAttribute('aria-valuenow', '0')

  const fill = el('div', 'lobby-loading-fill', track)
  const percent = el('div', 'lobby-loading-percent', box)
  percent.textContent = '0%'

  const setProgress = (fraction: number) => {
    const clamped = Math.max(0, Math.min(1, Number.isFinite(fraction) ? fraction : 0))
    const pct = Math.round(clamped * 100)
    fill.style.width = `${pct}%`
    track.setAttribute('aria-valuenow', String(pct))
    percent.textContent = `${pct}%`
  }

  return {
    show() {
      setProgress(0)
      root.hidden = false
    },
    hide() {
      root.hidden = true
    },
    setProgress,
  }
}
