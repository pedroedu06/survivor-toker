/** Player profile (lobby). Only the name for now; emblems and other data come later. */
export const DEFAULT_PLAYER_NAME = 'Jogador'
export const PLAYER_NAME_MAX = 16

/** Trims, collapses spaces, cuts to 16 characters; empty -> "Jogador". */
export function sanitizePlayerName(name: string): string {
  const clean = Array.from(name.replace(/\s+/g, ' ').trim())
    .slice(0, PLAYER_NAME_MAX)
    .join('')
    .trim()
  return clean || DEFAULT_PLAYER_NAME
}
