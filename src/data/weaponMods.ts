/**
 * Weapon level track (Arsenal "MODIFICAR" screen): using a weapon earns XP on it, up to level 10.
 * Only total XP is persisted; the level is always derived from it here, so retuning the curve
 * can never leave a save inconsistent.
 */
export const MAX_WEAPON_LEVEL = 10

// --- XP curve [provisional]: the user has not decided these numbers. ---
/** [provisional] XP to go from level 1 to level 2. */
export const XP_FIRST_LEVEL = 100
/** [provisional] Each following level costs this much more than the previous one. */
export const XP_STEP_GROWTH = 20
/**
 * [provisional] XP a weapon earns per kill made while it is held. Tuned so progress is visible
 * while testing: level 2 lands at 4 kills and level 10 (max) at about 65.
 * The real rule waits on the mods the user is still deciding.
 */
export const XP_PER_KILL = 25

/** XP needed to go from `level` to `level + 1` (1-based; level 1 -> 2 costs `XP_FIRST_LEVEL`). */
export function xpToNextLevel(level: number): number {
  return XP_FIRST_LEVEL + XP_STEP_GROWTH * (level - 1)
}

/**
 * Total XP at which `level` is reached (level 1 = 0 XP). Closed form of the sum of
 * `xpToNextLevel`: with the provisional numbers, level 10 needs 1620 XP in total.
 */
export function xpForLevel(level: number): number {
  const n = Math.min(Math.max(Math.floor(level), 1), MAX_WEAPON_LEVEL) - 1
  return XP_FIRST_LEVEL * n + (XP_STEP_GROWTH * n * (n - 1)) / 2
}

/** Level (1..MAX_WEAPON_LEVEL) for a total XP. Non-finite or negative XP counts as 0. */
export function weaponLevel(xp: number): number {
  const total = Number.isFinite(xp) && xp > 0 ? xp : 0
  let level = 1
  while (level < MAX_WEAPON_LEVEL && total >= xpForLevel(level + 1)) level++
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
 * One reward-track entry. `status` is the extension point: real rewards will add new statuses and
 * fields on `reward` without changing consumers that only read `level` and `status`.
 */
export type WeaponLevelReward = {
  level: number
  /** 'under_construction' = placeholder; the user is still deciding the rewards. */
  status: 'under_construction'
  /** No reward content yet. */
  reward: null
}

/** One entry per level 1..MAX_WEAPON_LEVEL, index = level - 1. All placeholders. */
export const weaponRewardTrack: readonly WeaponLevelReward[] = Array.from(
  { length: MAX_WEAPON_LEVEL },
  (_, i) => ({ level: i + 1, status: 'under_construction', reward: null }),
)
