/**
 * Persistent player meta-progression schema (stored in IndexedDB via `meta/storage.ts`,
 * never localStorage). Separate from in-run `world.coins`.
 */
export const SAVE_VERSION = 1
export const DEFAULT_PLAYER_NAME = 'Jogador'
export const MAX_PLAYER_NAME_LENGTH = 16

export type SaveData = {
  version: number
  playerName: string
  /** Persistent meta wallet currency (distinct from in-run match coins). */
  walletCoins: number
}

export function createDefaultSave(): SaveData {
  return {
    version: SAVE_VERSION,
    playerName: DEFAULT_PLAYER_NAME,
    walletCoins: 0,
  }
}

/**
 * Normalizes a player name: strips control characters/newlines, trims edges, enforces
 * `MAX_PLAYER_NAME_LENGTH`, and falls back to `DEFAULT_PLAYER_NAME` if empty.
 */
export function sanitizePlayerName(raw: unknown): string {
  if (typeof raw !== 'string') return DEFAULT_PLAYER_NAME
  const cleaned = raw.replace(/[\r\n\t]+/g, ' ').trim()
  if (!cleaned) return DEFAULT_PLAYER_NAME
  // Slice by Unicode code points so surrogate pairs are never cut in half.
  return Array.from(cleaned).slice(0, MAX_PLAYER_NAME_LENGTH).join('').trim() || DEFAULT_PLAYER_NAME
}

/** Normalizes walletCoins into a safe non-negative integer. */
export function sanitizeWalletCoins(raw: unknown): number {
  if (typeof raw !== 'number' || !Number.isFinite(raw) || raw < 0) return 0
  return Math.floor(raw)
}

type Migration = (data: Record<string, unknown>) => Record<string, unknown>

/**
 * Step-by-step migrations keyed by target version (`v - 1 -> v`).
 * Add version 2, 3, ... entries here whenever the persistent save schema evolves.
 */
const MIGRATIONS: Record<number, Migration> = {
  1: (data) => ({
    version: 1,
    playerName: sanitizePlayerName(data.playerName),
    walletCoins: sanitizeWalletCoins(data.walletCoins),
  }),
}

/**
 * Migrates any stored payload (including unversioned or partially corrupted records) up to
 * `SAVE_VERSION`, always returning a valid `SaveData`.
 */
export function migrateSave(raw: unknown): SaveData {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return createDefaultSave()
  }
  const source = raw as Record<string, unknown>
  let version =
    typeof source.version === 'number' && Number.isInteger(source.version) && source.version >= 0
      ? source.version
      : 0

  let current: Record<string, unknown> = { ...source }
  while (version < SAVE_VERSION) {
    const next = version + 1
    const migrate = MIGRATIONS[next]
    if (migrate) current = migrate(current)
    version = next
  }

  return {
    version: SAVE_VERSION,
    playerName: sanitizePlayerName(current.playerName),
    walletCoins: sanitizeWalletCoins(current.walletCoins),
  }
}
