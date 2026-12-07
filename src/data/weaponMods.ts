/**
 * Weapon level track (Arsenal "MODIFICAR" screen): using a weapon earns XP on it, up to level 50.
 * Along those 50 levels sit 10 mod slots, one every `LEVELS_PER_MOD` levels.
 * Only total XP is persisted; the level is always derived from it here, so retuning the curve
 * can never leave a save inconsistent.
 */
export const MAX_WEAPON_LEVEL = 50

/** How many mod slots (rewards) the track has. */
export const MOD_SLOT_COUNT = 10

/** [provisional] A mod slot unlocks every this many levels (5, 10, ..., 50). */
export const LEVELS_PER_MOD = MAX_WEAPON_LEVEL / MOD_SLOT_COUNT

// --- XP curve [decided]: XP to go from level L to L + 1 is 60 + 6 * L^1.5 (rounded). ---
/** Flat part of the per-level cost. */
export const XP_BASE = 60
/** Multiplier of the growing part of the per-level cost. */
export const XP_SCALE = 6
/** Exponent of the growing part: early levels are cheap, later ones get steeper. */
export const XP_EXPONENT = 1.5

/**
 * [decided] XP a weapon earns per kill made while it is held. Flat on purpose (chosen by the user
 * for more grind): an 8-round match (~120 kills) gives ~600 XP, about level 6.
 */
export const XP_PER_KILL = 5

/** XP needed to go from `level` to `level + 1` (1-based): round(60 + 6 * level^1.5). */
export function xpToNextLevel(level: number): number {
  const l = Math.max(1, Math.floor(level))
  return Math.round(XP_BASE + XP_SCALE * l ** XP_EXPONENT)
}

/** Total XP to reach each level; index = level - 1 (level 1 = 0 XP). */
const CUMULATIVE_XP: readonly number[] = (() => {
  const table = [0]
  let total = 0
  for (let l = 1; l < MAX_WEAPON_LEVEL; l++) {
    total += xpToNextLevel(l)
    table.push(total)
  }
  return table
})()

/** Total XP at which `level` is reached (level 1 = 0 XP), clamped to 1..MAX_WEAPON_LEVEL. */
export function xpForLevel(level: number): number {
  const l = Math.min(Math.max(Math.floor(level), 1), MAX_WEAPON_LEVEL)
  return CUMULATIVE_XP[l - 1] ?? 0
}

/** Level (1..MAX_WEAPON_LEVEL) for a total XP. Non-finite or negative XP counts as 0. */
export function weaponLevel(xp: number): number {
  const total = Number.isFinite(xp) && xp > 0 ? xp : 0
  let level = 1
  while (level < MAX_WEAPON_LEVEL && total >= (CUMULATIVE_XP[level] ?? Infinity)) level++
  return level
}

export type LevelProgress = {
  level: number
  /** XP earned inside the current level. */
  xpIntoLevel: number
  /** XP the current level needs to reach the next one (a full bar's worth). */
  xpForNext: number
  /** 0..1 bar fill. Always 1 at max level. */
  fraction: number
  maxed: boolean
}

/** What a progress bar needs. At max level the bar is full (`xpIntoLevel === xpForNext`). */
export function levelProgress(xp: number): LevelProgress {
  const total = Number.isFinite(xp) && xp > 0 ? xp : 0
  const level = weaponLevel(total)
  if (level >= MAX_WEAPON_LEVEL) {
    const span = xpToNextLevel(MAX_WEAPON_LEVEL - 1)
    return { level, xpIntoLevel: span, xpForNext: span, fraction: 1, maxed: true }
  }
  const xpIntoLevel = total - xpForLevel(level)
  const xpForNext = xpToNextLevel(level)
  return { level, xpIntoLevel, xpForNext, fraction: xpIntoLevel / xpForNext, maxed: false }
}

/**
 * [provisional] Wallet coins to buy a mod slot once its level is reached (user request 2026-12-06:
 * level up, then buy the item with coins). Slot n (1..10) costs n x `MOD_PRICE_STEP`: 100..1000.
 */
export const MOD_PRICE_STEP = 100

/** Coin price of the mod slot unlocked at `level` (5, 10, ..., 50). */
export function modPrice(level: number): number {
  return Math.max(1, Math.round(level / LEVELS_PER_MOD)) * MOD_PRICE_STEP
}

/** True when `level` is one of the track's mod-slot levels. */
export function isModLevel(level: number): boolean {
  return (
    Number.isInteger(level) &&
    level >= LEVELS_PER_MOD &&
    level <= MAX_WEAPON_LEVEL &&
    level % LEVELS_PER_MOD === 0
  )
}

/**
 * One reward-track entry. `status` is the extension point: real rewards will add new statuses and
 * fields on `reward` without changing consumers that only read `level` and `status`.
 */
export type WeaponLevelReward = {
  /** Weapon level that unlocks this mod slot. */
  level: number
  /** Wallet coins to buy it once `level` is reached. */
  price: number
  /** 'under_construction' = placeholder; the user is still deciding the rewards. */
  status: 'under_construction'
  /** No reward content yet. */
  reward: null
}

/** One entry per mod slot, at levels 5, 10, ..., 50. All placeholders. */
export const weaponRewardTrack: readonly WeaponLevelReward[] = Array.from(
  { length: MOD_SLOT_COUNT },
  (_, i) => {
    const level = (i + 1) * LEVELS_PER_MOD
    return { level, price: modPrice(level), status: 'under_construction', reward: null }
  },
)
