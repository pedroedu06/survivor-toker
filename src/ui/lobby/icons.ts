/**
 * Lobby icons: our own simple flat inline SVGs (24×24, `currentColor`), all here so they are
 * easy to swap. Never copy icons from other games.
 */
const svg = (body: string) =>
  `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">${body}</svg>`

export const lobbyIcons = {
  /** Profile (name field). */
  profile: svg(
    '<circle cx="12" cy="8.2" r="4.2" fill="currentColor"/><path d="M3.8 21c.6-4.6 3.9-7.2 8.2-7.2s7.6 2.6 8.2 7.2z" fill="currentColor"/>',
  ),
  /** Shop: a crate with a strap. */
  shop: svg(
    '<path d="M3 8.5 12 4l9 4.5v9L12 22l-9-4.5z" fill="currentColor" opacity=".55"/><path d="M3 8.5 12 13l9-4.5M12 13v9" stroke="currentColor" stroke-width="2" fill="none" stroke-linejoin="round"/><path d="m7.5 6.2 9 4.5v3" stroke="currentColor" stroke-width="2" fill="none" stroke-linecap="round"/>',
  ),
  /** Characters: a round helmet. */
  characters: svg(
    '<path d="M4 15a8 8 0 0 1 16 0v1.5H4z" fill="currentColor"/><rect x="2.5" y="16" width="19" height="3" rx="1.5" fill="currentColor"/><path d="M9 8.5a6 6 0 0 1 6-1.6" stroke="#fff" stroke-width="1.6" fill="none" stroke-linecap="round" opacity=".7"/>',
  ),
  /** Arsenal: a crosshair over a bullet. */
  arsenal: svg(
    '<circle cx="12" cy="12" r="7.5" stroke="currentColor" stroke-width="2.2" fill="none"/><path d="M12 2v4.5M12 17.5V22M2 12h4.5M17.5 12H22" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M10.4 15.5v-4.6a1.6 1.6 0 0 1 3.2 0v4.6z" fill="currentColor"/>',
  ),
  /** Friends: two heads. */
  friends: svg(
    '<circle cx="8.5" cy="8.5" r="3.4" fill="currentColor"/><path d="M2 19.5c.4-3.6 3-5.6 6.5-5.6s6.1 2 6.5 5.6z" fill="currentColor"/><circle cx="16.5" cy="7.5" r="2.9" fill="currentColor" opacity=".7"/><path d="M15.8 12.6c3.4-.3 5.8 1.6 6.2 5.2h-5.1c-.2-2-.6-3.6-1.1-5.2z" fill="currentColor" opacity=".7"/>',
  ),
  /** Ranking: a podium. */
  ranking: svg(
    '<rect x="9" y="7" width="6" height="14" rx="1" fill="currentColor"/><rect x="2.5" y="11.5" width="6" height="9.5" rx="1" fill="currentColor" opacity=".75"/><rect x="15.5" y="14" width="6" height="7" rx="1" fill="currentColor" opacity=".6"/><path d="m12 2 1 2 2.1.3-1.5 1.5.4 2.1L12 7l-1.9.9.3-2.1-1.5-1.5L11 4z" fill="currentColor"/>',
  ),
  /** Chat: a speech bubble. */
  chat: svg(
    '<path d="M4 4.5h16a1.5 1.5 0 0 1 1.5 1.5v9.5A1.5 1.5 0 0 1 20 17H10l-4.8 3.8V17H4a1.5 1.5 0 0 1-1.5-1.5V6A1.5 1.5 0 0 1 4 4.5z" fill="currentColor"/><circle cx="8" cy="10.8" r="1.3" fill="#fff"/><circle cx="12" cy="10.8" r="1.3" fill="#fff"/><circle cx="16" cy="10.8" r="1.3" fill="#fff"/>',
  ),
  /** Settings: a gear. */
  settings: svg(
    '<path d="M10.3 2.5h3.4l.5 2.6 1.9.8 2.2-1.5 2.4 2.4-1.5 2.2.8 1.9 2.6.5v3.4l-2.6.5-.8 1.9 1.5 2.2-2.4 2.4-2.2-1.5-1.9.8-.5 2.6h-3.4l-.5-2.6-1.9-.8-2.2 1.5-2.4-2.4 1.5-2.2-.8-1.9-2.6-.5v-3.4l2.6-.5.8-1.9-1.5-2.2 2.4-2.4 2.2 1.5 1.9-.8z" fill="currentColor"/><circle cx="12" cy="12" r="3.3" fill="#fff" opacity=".9"/>',
  ),
  /** Wallet coin. */
  coin: svg(
    '<circle cx="12" cy="12" r="9.5" fill="#ffc83d"/><circle cx="12" cy="12" r="6.6" fill="#ffdd6e"/><path d="M12 7.6v8.8M9.6 9.6h3.6a1.6 1.6 0 0 1 0 3.2h-2.4a1.6 1.6 0 0 0 0 3.2h3.6" stroke="#c98a12" stroke-width="1.7" fill="none" stroke-linecap="round"/>',
  ),
  /** Modes. */
  story: svg(
    '<path d="M3 5.5c3-1.2 6-1.2 9 .8v14c-3-2-6-2-9-.8z" fill="currentColor"/><path d="M21 5.5c-3-1.2-6-1.2-9 .8v14c3-2 6-2 9-.8z" fill="currentColor" opacity=".7"/>',
  ),
  rush: svg('<path d="M13.5 2 5 13.5h6L9.5 22 19 9.8h-6.2z" fill="currentColor"/>'),
  infinity: svg(
    '<path d="M6.8 8.2c-2.3 0-4.1 1.7-4.1 3.8s1.8 3.8 4.1 3.8c3.6 0 6.8-7.6 10.4-7.6 2.3 0 4.1 1.7 4.1 3.8s-1.8 3.8-4.1 3.8c-3.6 0-6.8-7.6-10.4-7.6z" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linejoin="round"/>',
  ),
  lock: svg(
    '<rect x="5" y="10.5" width="14" height="10.5" rx="2" fill="currentColor"/><path d="M8.2 10.5V8a3.8 3.8 0 0 1 7.6 0v2.5" stroke="currentColor" stroke-width="2.2" fill="none"/>',
  ),
  plus: svg(
    '<path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="3" stroke-linecap="round"/>',
  ),
  check: svg(
    '<path d="m5 12.5 4.5 4.5L19 7.5" stroke="currentColor" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
  play: svg('<path d="M7 4.5v15l12.5-7.5z" fill="currentColor"/>'),
  chevron: svg(
    '<path d="m8 10 4 4 4-4" stroke="currentColor" stroke-width="2.6" fill="none" stroke-linecap="round" stroke-linejoin="round"/>',
  ),
} as const

export type LobbyIcon = keyof typeof lobbyIcons
