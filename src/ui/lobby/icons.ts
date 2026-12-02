/**
 * Original flat inline SVG icons for Lobby 1.0, centralized in a single file so any icon
 * can be swapped easily later. All icons use a 24x24 viewBox and inherit `currentColor`
 * (except the flat coin accent).
 */
export const lobbyIcons = {
  /** Storefront awning + bag silhouette. */
  shop: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M4 4h16l1.5 5H2.5L4 4zm0 7h16v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-9zm5 2v6h6v-6H9z"/>
  </svg>`,

  /** Stylized trooper helmet + shoulders silhouette. */
  characters: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M12 3a5.5 5.5 0 0 0-5.5 5.5V10h11V8.5A5.5 5.5 0 0 0 12 3zM7.5 11.5a4.5 4.5 0 0 0 9 0h-9zM4.5 20.5C4.5 17.5 7.8 16 12 16s7.5 1.5 7.5 4.5V21h-15v-.5z"/>
  </svg>`,

  /** Crosshair / tactical sight silhouette for Arsenal. */
  arsenal: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M11 2h2v3.1A7 7 0 0 1 18.9 11H22v2h-3.1A7 7 0 0 1 13 18.9V22h-2v-3.1A7 7 0 0 1 5.1 13H2v-2h3.1A7 7 0 0 1 11 5.1V2zm1 5a5 5 0 1 0 0 10 5 5 0 0 0 0-10zm0 3a2 2 0 1 1 0 4 2 2 0 0 1 0-4z"/>
  </svg>`,

  /** Two person silhouettes for Friends / Online count. */
  friends: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <circle cx="9" cy="8" r="3.5"/>
    <path d="M2.5 19.5c0-3 2.9-5 6.5-5s6.5 2 6.5 5V21h-13v-1.5z"/>
    <circle cx="16.8" cy="9.2" r="2.6"/>
    <path d="M16.5 14.5c2.6.2 5 1.6 5 4.3V21h-4.5v-1.5c0-1.9-.9-3.6-2.4-4.7.6-.2 1.2-.3 1.9-.3z"/>
  </svg>`,

  /** Flat trophy silhouette for Ranking. */
  ranking: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M6 3h12v2h3v3.5A4.5 4.5 0 0 1 16.5 13h-.6A5.5 5.5 0 0 1 13 15.8V18h3v3H8v-3h3v-2.2A5.5 5.5 0 0 1 8.1 13h-.6A4.5 4.5 0 0 1 3 8.5V5h3V3zm-1 4v1.5A2.5 2.5 0 0 0 7.2 11L6 7H5zm14 0h-1l-1.2 4A2.5 2.5 0 0 0 19 8.5V7z"/>
  </svg>`,

  /** Speech bubble for Chat. */
  chat: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M4 4h16a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H9.5L5 21.5V18H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm3 5v2h10V9H7zm0 4v2h7v-2H7z"/>
  </svg>`,

  /** Gear icon for Settings. */
  settings: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M10.2 2h3.6l.6 2.5c.6.2 1.2.4 1.7.8l2.2-1.3 2.5 2.5-1.3 2.2c.3.5.6 1.1.8 1.7L22.8 11v3.6l-2.5.6c-.2.6-.4 1.2-.8 1.7l1.3 2.2-2.5 2.5-2.2-1.3c-.5.3-1.1.6-1.7.8l-.6 2.5h-3.6l-.6-2.5c-.6-.2-1.2-.4-1.7-.8l-2.2 1.3-2.5-2.5 1.3-2.2c-.3-.5-.6-1.1-.8-1.7L1.2 14.6V11l2.5-.6c.2-.6.4-1.2.8-1.7L3.2 6.5 5.7 4l2.2 1.3c.5-.3 1.1-.6 1.7-.8L10.2 2zM12 8.8a3.2 3.2 0 1 0 0 6.4 3.2 3.2 0 0 0 0-6.4z"/>
  </svg>`,

  /** Flat saturated coin icon for walletCoins. */
  coin: `<svg viewBox="0 0 24 24" aria-hidden="true">
    <circle cx="12" cy="12" r="10" fill="#e0a200"/>
    <circle cx="12" cy="12" r="8" fill="#ffd23f"/>
    <circle cx="12" cy="12" r="5" fill="none" stroke="#e0a200" stroke-width="1.8"/>
  </svg>`,

  /** Plus sign for party invite placeholders. */
  plus: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M10.5 4h3v6.5H20v3h-6.5V20h-3v-6.5H4v-3h6.5V4z"/>
  </svg>`,

  /** Padlock for locked game modes. */
  lock: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7 10V7.5a5 5 0 0 1 10 0V10h1a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h1zm2.5 0h5V7.5a2.5 2.5 0 0 0-5 0V10z"/>
  </svg>`,

  /** Pencil icon indicating editable player name. */
  edit: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M3 17.25V21h3.75L17.8 9.95l-3.75-3.75L3 17.25zm17.7-10.2a1 1 0 0 0 0-1.41l-2.34-2.34a1 1 0 0 0-1.41 0l-1.83 1.83 3.75 3.75 1.83-1.83z"/>
  </svg>`,

  /** Small chevron for mode selector button. */
  chevron: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M7.4 9.4 12 14l4.6-4.6L18 10.8l-6 6-6-6 1.4-1.4z"/>
  </svg>`,

  /** Story mode icon: campaign flag. */
  modeStory: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M5 3h2v18H5V3zm3 1h11l-2.5 4.5L19 13H8V4z"/>
  </svg>`,

  /** Rush mode icon: lightning bolt. */
  modeRush: `<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
    <path d="M13 2 4.5 13.5H11L10 22l9.5-11.5H13V2z"/>
  </svg>`,

  /** Infinity mode icon: endless loop. */
  modeInfinity: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M6.5 8.5C4.2 8.5 2.5 10.1 2.5 12s1.7 3.5 4 3.5c2.6 0 4.2-2.2 5.5-3.5 1.3-1.3 2.9-3.5 5.5-3.5 2.3 0 4 1.6 4 3.5s-1.7 3.5-4 3.5c-2.6 0-4.2-2.2-5.5-3.5-1.3-1.3-2.9-3.5-5.5-3.5Z"/>
  </svg>`,
} as const

export type LobbyIconName = keyof typeof lobbyIcons

/** Creates a span containing the requested inline SVG icon. */
export function createLobbyIcon(name: LobbyIconName, className = 'lobby-icon'): HTMLSpanElement {
  const span = document.createElement('span')
  span.className = className
  span.innerHTML = lobbyIcons[name]
  return span
}
