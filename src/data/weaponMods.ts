import type { WeaponClass, WeaponDef, WeaponId, WeaponSpecial } from './weapons'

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
/**
 * [decided] Melee weapons have a shorter track (user 2026-12-17): 5 items, one every 10 levels
 * (10, 20, ..., 50). Prices still follow the level (`modPrice`): 200..1000.
 */
export const MELEE_LEVELS_PER_MOD = 10

/** Levels between two mod slots of a weapon (5 for guns, 10 for melee). */
export function levelsPerMod(def?: Pick<WeaponDef, 'weaponClass'>): number {
  return def?.weaponClass === 'melee' ? MELEE_LEVELS_PER_MOD : LEVELS_PER_MOD
}

/** True when `level` is one of the track's mod-slot levels (of `def`'s track; guns by default). */
export function isModLevel(level: number, def?: Pick<WeaponDef, 'weaponClass'>): boolean {
  const step = levelsPerMod(def)
  return Number.isInteger(level) && level >= step && level <= MAX_WEAPON_LEVEL && level % step === 0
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
export const weaponRewardTrack: readonly WeaponLevelReward[] = buildTrack(LEVELS_PER_MOD)

/** Melee track: 5 entries at levels 10, 20, ..., 50. */
const meleeRewardTrack: readonly WeaponLevelReward[] = buildTrack(MELEE_LEVELS_PER_MOD)

function buildTrack(step: number): WeaponLevelReward[] {
  return Array.from({ length: MAX_WEAPON_LEVEL / step }, (_, i) => {
    const level = (i + 1) * step
    return { level, price: modPrice(level), status: 'under_construction', reward: null }
  })
}

/** The reward track of a weapon: 10 slots for guns, 5 for melee weapons. */
export function rewardTrackFor(def: Pick<WeaponDef, 'weaponClass'>): readonly WeaponLevelReward[] {
  return def.weaponClass === 'melee' ? meleeRewardTrack : weaponRewardTrack
}

// ---------------------------------------------------------------------------------------------
// Mods (agents/UPGRADES.md). [provisional] values, tune by playing.
// ---------------------------------------------------------------------------------------------

/** A weapon can have at most this many mods equipped at once (user 2026-12-17). */
export const MAX_EQUIPPED_MODS = 5
/** Melee weapons have fewer: at most 3 mods equipped (user 2026-12-17). */
export const MAX_EQUIPPED_MELEE_MODS = 3

/** How many mods this weapon can have equipped at once. */
export function maxEquippedFor(def: Pick<WeaponDef, 'weaponClass'>): number {
  return def.weaponClass === 'melee' ? MAX_EQUIPPED_MELEE_MODS : MAX_EQUIPPED_MODS
}

export type ModId =
  | 'rifle_ext_mag'
  | 'rifle_laser'
  | 'rifle_heavy_ammo'
  | 'rifle_fast_reload'
  | 'rifle_piercing'
  | 'rifle_light_trigger'
  | 'rifle_drum'
  | 'rifle_marked'
  | 'rifle_crit'
  | 'rifle_overload'
  | 'shotgun_ext_tube'
  | 'shotgun_choke'
  | 'shotgun_buckshot'
  | 'shotgun_double_load'
  | 'shotgun_flaming'
  | 'shotgun_kick'
  | 'shotgun_extra_charge'
  | 'shotgun_wildfire'
  | 'shotgun_explosive'
  | 'shotgun_dragon'
  | 'smg_ext_mag'
  | 'smg_grip'
  | 'smg_hollow_points'
  | 'smg_quick_hands'
  | 'smg_ricochet'
  | 'smg_turbo'
  | 'smg_drum'
  | 'smg_frenzy'
  | 'smg_shock'
  | 'smg_storm'
  | 'sniper_ext_mag'
  | 'sniper_scope'
  | 'sniper_heavy_caliber'
  | 'sniper_smooth_bolt'
  | 'sniper_full_pen'
  | 'sniper_fast_reload'
  | 'sniper_giant_slayer'
  | 'sniper_head_burst'
  | 'sniper_crit'
  | 'sniper_railgun'
  | 'pistol_ext_mag'
  | 'pistol_red_dot'
  | 'pistol_magnum'
  | 'pistol_speed_loader'
  | 'pistol_headhunter'
  | 'pistol_hair_trigger'
  | 'pistol_long_barrel'
  | 'pistol_execution'
  | 'pistol_chain_shot'
  | 'pistol_akimbo'
  | 'knife_pierce'
  | 'knife_quick'
  | 'knife_bleed'
  | 'knife_crit'
  | 'knife_thousand'
  | 'katana_flame'
  | 'katana_long'
  | 'katana_wildfire'
  | 'katana_wave'
  | 'katana_inferno'
  | 'axe_heavy'
  | 'axe_breaker'
  | 'axe_slam'
  | 'axe_execution'
  | 'axe_quake'
  | 'cutlass_steal'
  | 'cutlass_edge'
  | 'cutlass_shock'
  | 'cutlass_momentum'
  | 'cutlass_crew'
  | 'lmg_belt'
  | 'lmg_bipod'
  | 'lmg_heavy_ammo'
  | 'lmg_double_belt'
  | 'lmg_suppress'
  | 'lmg_reload'
  | 'lmg_tracer'
  | 'lmg_spin'
  | 'lmg_endless'
  | 'lmg_barrel'
  | 'pickaxe_tip'
  | 'pickaxe_ore'
  | 'pickaxe_piercer'
  | 'pickaxe_cavein'
  | 'pickaxe_vein'

/** What a mod does. Multipliers multiply (two x1.25 = x1.5625); missing = no change. */
export type ModEffect = {
  magMul?: number
  /** Extra rounds in the magazine (after `magMul`). */
  magAdd?: number
  /** Projectile speed multiplier. */
  speedMul?: number
  /** Melee: arc width multiplier, arc set to at least this many degrees, extra reach (m). */
  arcMul?: number
  arcSet?: number
  rangeAdd?: number
  /** Knockback multiplier (melee push). */
  knockbackMul?: number
  /** Magazine of at least this many rounds (applied after the other magazine mods). */
  magSet?: number
  /** Extra projectiles per shot (shotgun pellets). */
  pelletsAdd?: number
  /** Pellet fan width multiplier (< 1 = tighter). */
  fanMul?: number
  /** Projectile lifetime multiplier (range). */
  lifetimeMul?: number
  /** Extra push (m/s) on zombies a shot hits and does not kill (half on armor). */
  knockbackAdd?: number
  blastRadiusMul?: number
  blastDamageMul?: number
  reloadMul?: number
  spreadMul?: number
  damageMul?: number
  fireRateMul?: number
  pierceAdd?: number
  pierceArmor?: boolean
  special?: Partial<WeaponSpecial>
}

export type ModDef = {
  id: ModId
  /** Track level that unlocks it (5, 10, ..., 50). */
  level: number
  /** Mods of the same group are exclusive: equipping one takes the other off. */
  group?: 'mag'
  effect: ModEffect
}

/** Rifles (M16, AK-47, SCAR): steady damage that pierces the horde. */
const rifleMods: readonly ModDef[] = [
  { id: 'rifle_ext_mag', level: 5, group: 'mag', effect: { magMul: 1.3 } },
  { id: 'rifle_laser', level: 10, effect: { spreadMul: 0.6, special: { laser: true } } },
  { id: 'rifle_heavy_ammo', level: 15, effect: { damageMul: 2 } },
  { id: 'rifle_fast_reload', level: 20, effect: { reloadMul: 0.65 } },
  { id: 'rifle_piercing', level: 25, effect: { pierceAdd: 2, pierceArmor: true } },
  { id: 'rifle_light_trigger', level: 30, effect: { fireRateMul: 1.25 } },
  { id: 'rifle_drum', level: 35, group: 'mag', effect: { magMul: 2 } },
  { id: 'rifle_marked', level: 40, effect: { special: { markPerHit: 0.1, markMax: 1 } } },
  { id: 'rifle_crit', level: 45, effect: { special: { critChance: 0.15, critMul: 3 } } },
  {
    id: 'rifle_overload',
    level: 50,
    effect: {
      damageMul: 4,
      special: { explosiveEvery: 10, explosiveRadius: 1.5, explosiveDamageMul: 1 },
    },
  },
]

/** Shotguns (870, tactical, sawed-off): fire first, then spreading fire, then explosions. */
const shotgunMods: readonly ModDef[] = [
  { id: 'shotgun_ext_tube', level: 5, effect: { magAdd: 3 } },
  { id: 'shotgun_choke', level: 10, effect: { fanMul: 0.55, lifetimeMul: 1.4 } },
  { id: 'shotgun_buckshot', level: 15, effect: { damageMul: 2.5 } },
  { id: 'shotgun_double_load', level: 20, effect: { reloadMul: 0.5 } },
  { id: 'shotgun_flaming', level: 25, effect: { special: { burnTime: 3, burnShare: 0.04 } } },
  { id: 'shotgun_kick', level: 30, effect: { knockbackAdd: 10 } },
  { id: 'shotgun_extra_charge', level: 35, effect: { pelletsAdd: 4 } },
  {
    id: 'shotgun_wildfire',
    level: 40,
    effect: { special: { burnTime: 3, burnShare: 0.04, burnSpread: true } },
  },
  { id: 'shotgun_explosive', level: 45, effect: { blastRadiusMul: 1.5, blastDamageMul: 5 } },
  {
    id: 'shotgun_dragon',
    level: 50,
    effect: { damageMul: 2.7, special: { burnTime: 3, burnShare: 0.04, burnBlastMul: 2 } },
  },
]

/** SMGs (SMG, Uzi): a storm of bullets that bounce and chain. */
const smgMods: readonly ModDef[] = [
  { id: 'smg_ext_mag', level: 5, group: 'mag', effect: { magAdd: 10 } },
  { id: 'smg_grip', level: 10, effect: { spreadMul: 0.7 } },
  { id: 'smg_hollow_points', level: 15, effect: { damageMul: 3.5 } },
  { id: 'smg_quick_hands', level: 20, effect: { reloadMul: 0.6 } },
  { id: 'smg_ricochet', level: 25, effect: { special: { ricochet: 1 } } },
  { id: 'smg_turbo', level: 30, effect: { fireRateMul: 1.3 } },
  { id: 'smg_drum', level: 35, group: 'mag', effect: { magSet: 60 } },
  {
    id: 'smg_frenzy',
    level: 40,
    effect: { special: { frenzyPerKill: 0.05, frenzyMax: 0.5 } },
  },
  { id: 'smg_shock', level: 45, effect: { special: { shockChance: 0.1 } } },
  {
    id: 'smg_storm',
    level: 50,
    effect: { damageMul: 4, magSet: 80, special: { ricochet: 3, stormEvery: 100 } },
  },
]

/** Zombies a "whole line" shot goes through (effectively all of them). */
export const FULL_PIERCE = 99
/** Giant slayer: bosses lose at most this share of max HP per hit. */
export const BOSS_HP_SHARE = 0.01
/** Head burst: radius (m) of the explosion of a zombie a sniper shot kills. */
export const HEAD_BURST_RADIUS = 1.5
/** Railgun: burning trail length cap (m), seconds it lasts, half width (m), fire it sets. */
export const RAIL_TRAIL_MAX = 30
export const RAIL_TRAIL_TIME = 3
export const RAIL_TRAIL_HALF_WIDTH = 0.6
export const RAIL_BURN_TIME = 3
export const RAIL_BURN_SHARE = 0.04
/** Steps between two trail checks (zombies walking into the fire). */
export const RAIL_TRAIL_STEPS = 10

/** Snipers (sniper, Springfield): one shot that clears a whole line. */
const sniperMods: readonly ModDef[] = [
  { id: 'sniper_ext_mag', level: 5, effect: { magAdd: 3 } },
  { id: 'sniper_scope', level: 10, effect: { lifetimeMul: 1.3 } },
  { id: 'sniper_heavy_caliber', level: 15, effect: { damageMul: 2 } },
  { id: 'sniper_smooth_bolt', level: 20, effect: { fireRateMul: 1.25 } },
  { id: 'sniper_full_pen', level: 25, effect: { pierceAdd: FULL_PIERCE, pierceArmor: true } },
  { id: 'sniper_fast_reload', level: 30, effect: { reloadMul: 0.65 } },
  { id: 'sniper_giant_slayer', level: 35, effect: { special: { hpShare: 0.05 } } },
  { id: 'sniper_head_burst', level: 40, effect: { special: { killBlastMul: 0.5 } } },
  { id: 'sniper_crit', level: 45, effect: { special: { critChance: 0.3, critMul: 3 } } },
  {
    id: 'sniper_railgun',
    level: 50,
    effect: {
      damageMul: 2.5,
      pierceAdd: FULL_PIERCE,
      pierceArmor: true,
      speedMul: 2,
      special: { railTrail: true },
    },
  },
]

/** Pistols (pistol, M1911, revolver): precise shots with critical hits, a strong secondary. */
const pistolMods: readonly ModDef[] = [
  { id: 'pistol_ext_mag', level: 5, effect: { magMul: 1.5 } },
  { id: 'pistol_red_dot', level: 10, effect: { spreadMul: 0.6 } },
  { id: 'pistol_magnum', level: 15, effect: { damageMul: 3 } },
  { id: 'pistol_speed_loader', level: 20, effect: { reloadMul: 0.5 } },
  { id: 'pistol_headhunter', level: 25, effect: { special: { critChance: 0.25, critMul: 3 } } },
  { id: 'pistol_hair_trigger', level: 30, effect: { fireRateMul: 1.3 } },
  { id: 'pistol_long_barrel', level: 35, effect: { pierceAdd: 1, lifetimeMul: 1.3 } },
  { id: 'pistol_execution', level: 40, effect: { special: { executeBelow: 0.15 } } },
  { id: 'pistol_chain_shot', level: 45, effect: { special: { critChain: 3 } } },
  {
    id: 'pistol_akimbo',
    level: 50,
    effect: { damageMul: 2.8, magMul: 2, pelletsAdd: 1, special: { akimbo: true } },
  },
]

/** Suppressing fire: seconds a hit slows a zombie (bosses: half the slow). */
export const SLOW_TIME = 1.5
/** Tracer rounds: zombies a tracer goes through, and the fire it sets. */
export const TRACER_PIERCE = 2
export const TRACER_BURN_TIME = 3
export const TRACER_BURN_SHARE = 0.04
/** Spin-up: seconds of fire to reach the full bonus, and without a shot to lose it. */
export const SPIN_TIME = 2.5
export const SPIN_GRACE = 0.3
/**
 * Burning barrel: length (m) and seconds of the line of fire, seconds between two new lines. While
 * the player holds the same line (moved less than `BARREL_SAME_POS` m, turned less than about 6
 * degrees) it is only kept alight.
 */
export const BARREL_FIRE_REACH = 14
export const BARREL_FIRE_TIME = 2
export const BARREL_FIRE_EVERY = 0.2
/** How bright its fire is drawn (1 = railgun): several lines overlap when sweeping. */
export const BARREL_FIRE_GLOW = 0.3
export const BARREL_SAME_POS = 0.5
export const BARREL_SAME_DOT = 0.995

/** Light machine guns (M60): a huge magazine and a fire rate that climbs (list: UPGRADES.md). */
const lmgMods: readonly ModDef[] = [
  { id: 'lmg_belt', level: 5, effect: { magMul: 1.5 } },
  { id: 'lmg_bipod', level: 10, effect: { special: { stillSpreadCut: 0.5 } } },
  { id: 'lmg_heavy_ammo', level: 15, effect: { damageMul: 1.25 } },
  { id: 'lmg_double_belt', level: 20, effect: { magMul: 1.5 } },
  { id: 'lmg_suppress', level: 25, effect: { special: { slowShare: 0.3 } } },
  { id: 'lmg_reload', level: 30, effect: { reloadMul: 0.65 } },
  { id: 'lmg_tracer', level: 35, effect: { special: { tracerEvery: 5 } } },
  { id: 'lmg_spin', level: 40, effect: { special: { spinMax: 0.6 } } },
  { id: 'lmg_endless', level: 45, effect: { special: { stormEvery: 150 } } },
  { id: 'lmg_barrel', level: 50, effect: { special: { barrelFire: true } } },
]

/** Knife: piercing and speed. */
const knifeMods: readonly ModDef[] = [
  { id: 'knife_pierce', level: 10, effect: { special: { stabChance: 0.3 } } },
  { id: 'knife_quick', level: 20, effect: { fireRateMul: 1.35 } },
  { id: 'knife_bleed', level: 30, effect: { special: { bleedShare: 0.03 } } },
  { id: 'knife_crit', level: 40, effect: { special: { critChance: 0.25, critMul: 3 } } },
  {
    id: 'knife_thousand',
    level: 50,
    effect: { damageMul: 5, special: { lineStrike: true, healOnKill: 1 } },
  },
]

/** Katana: fire. */
const katanaMods: readonly ModDef[] = [
  { id: 'katana_flame', level: 10, effect: { special: { burnTime: 3, burnShare: 0.04 } } },
  { id: 'katana_long', level: 20, effect: { arcMul: 1.35, rangeAdd: 0.5 } },
  {
    id: 'katana_wildfire',
    level: 30,
    effect: { special: { burnTime: 3, burnShare: 0.04, burnSpread: true } },
  },
  { id: 'katana_wave', level: 40, effect: { special: { waveEvery: 4 } } },
  {
    id: 'katana_inferno',
    level: 50,
    effect: {
      damageMul: 3,
      arcSet: 360,
      special: { burnTime: 3, burnShare: 0.04, burnBlastMul: 2 },
    },
  },
]

/** Axe: brute force. */
const axeMods: readonly ModDef[] = [
  { id: 'axe_heavy', level: 10, effect: { knockbackMul: 1.5 } },
  { id: 'axe_breaker', level: 20, effect: { special: { armorDamageMul: 2 } } },
  { id: 'axe_slam', level: 30, effect: { special: { slamEvery: 3 } } },
  { id: 'axe_execution', level: 40, effect: { special: { executeBelow: 0.2 } } },
  { id: 'axe_quake', level: 50, effect: { damageMul: 2, special: { slamEvery: 1 } } },
]

/** Cutlass: pirate (life steal and lightning). */
const cutlassMods: readonly ModDef[] = [
  { id: 'cutlass_steal', level: 10, effect: { special: { lifeStealChance: 0.15 } } },
  { id: 'cutlass_edge', level: 20, effect: { damageMul: 2 } },
  { id: 'cutlass_shock', level: 30, effect: { special: { shockChance: 0.2 } } },
  {
    id: 'cutlass_momentum',
    level: 40,
    effect: { special: { frenzyPerKill: 0.05, frenzyMax: 0.5 } },
  },
  { id: 'cutlass_crew', level: 50, effect: { damageMul: 2, special: { crewChance: 0.1 } } },
]

/** Pickaxe: diamond, armor breaking and mining (user 2026-12-24). */
const pickaxeMods: readonly ModDef[] = [
  { id: 'pickaxe_tip', level: 10, effect: { damageMul: 1.4 } },
  { id: 'pickaxe_ore', level: 20, effect: { special: { oreChance: 0.2 } } },
  { id: 'pickaxe_piercer', level: 30, effect: { special: { armorDamageMul: 3 } } },
  { id: 'pickaxe_cavein', level: 40, effect: { special: { slamEvery: 3 } } },
  { id: 'pickaxe_vein', level: 50, effect: { special: { shardShare: 0.5, gemChance: 0.01 } } },
]

/** Melee weapons each have their own 5 mods (one every 10 levels), not one list per class. */
export const weaponOwnMods: Partial<Record<WeaponId, readonly ModDef[]>> = {
  knife: knifeMods,
  katana: katanaMods,
  axe: axeMods,
  cutlass: cutlassMods,
  pickaxe: pickaxeMods,
}

/** Knife piercing stab: extra reach (m) of the stab line, half width (m), zombies it adds. */
export const STAB_REACH = 2.5
export const STAB_HALF_WIDTH = 0.5
export const STAB_EXTRA = 2
/** Thousand cuts: length (m) of the line every hit cuts through. */
export const LINE_STRIKE_REACH = 6
/** Knife bleed: seconds it lasts. */
export const BLEED_TIME = 4
/** Katana fire wave: length (m), half width (m), seconds its fire stays on the ground. */
export const WAVE_REACH = 7
export const WAVE_HALF_WIDTH = 0.8
export const WAVE_FIRE_TIME = 1
/** Axe ground slam / earthquake: radius (m) and stun (s). */
export const SLAM_RADIUS = 2.6
export const QUAKE_RADIUS = 3.5
export const SLAM_STUN = 1
/** [provisional] Ore vein: a zombie that drops coins gives this many kills' worth of the round. */
export const ORE_KILLS = 2
/** [provisional] Diamond vein: fragments per zombie hit (nearest zombies) and their range (m). */
export const SHARD_COUNT = 4
export const SHARD_RANGE = 2.5
/** Cutlass life steal: HP healed. */
export const LIFE_STEAL_HP = 2
/**
 * Ghost crew: ghosts at once, seconds they stay, seconds before they can come back, speed
 * (m/s), slashes per second, sight (m). Strong but short and rare (user 2026-12-21).
 */
export const CREW_MAX = 2
export const CREW_TIME = 1.5
export const CREW_REST = 15
export const CREW_SPEED = 8
export const CREW_RATE = 2
export const CREW_SIGHT = 14

/** Chain shot: range (m) of each jump of a critical hit. */
export const CHAIN_RANGE = 4
/** Akimbo: side gap (m) between the two pistols' bullets. */
export const AKIMBO_GAP = 0.4

/** Ricochet: a bounce looks for the next zombie within this range (m). */
export const RICOCHET_RANGE = 7
/** Frenzy: the bonus is lost after this many seconds without a kill. */
export const FRENZY_TIME = 2
/** Shock rounds: zombies the arc jumps to, its range (m), and the stun (s) it gives. */
export const SHOCK_ARCS = 3
export const SHOCK_RANGE = 4
export const SHOCK_STUN = 0.8
/** Bullet storm: seconds without spending ammo every `stormEvery` kills. */
export const STORM_TIME = 5

/** Seconds a Wildfire spread lasts on the zombie it catches. */
export const BURN_SPREAD_TIME = 3
/** Fire burns bosses for at most this share of their max HP per second (normal zombies: the mod's). */
export const BOSS_BURN_SHARE = 0.01
/** Steps between two Wildfire spread checks (0.5 s at 60 Hz). */
export const BURN_SPREAD_STEPS = 30
/** Dragon's breath: radius (m) of the explosion of a zombie that dies burning. */
export const BURN_BLAST_RADIUS = 1.8
/** Pending dragon explosions handled per step at most (the rest wait for the next steps). */
export const BURSTS_PER_STEP = 16

/** Mods of each weapon class. Classes left out have none yet (track "em construção"). */
export const classMods: Partial<Record<WeaponClass, readonly ModDef[]>> = {
  rifle: rifleMods,
  shotgun: shotgunMods,
  smg: smgMods,
  sniper: sniperMods,
  pistol: pistolMods,
  lmg: lmgMods,
}

/** Every mod, in a fixed order: its index is the checksum id (append, never reorder). */
export const modList: readonly ModDef[] = [
  ...rifleMods,
  ...shotgunMods,
  ...smgMods,
  ...sniperMods,
  ...pistolMods,
  ...knifeMods,
  ...katanaMods,
  ...axeMods,
  ...cutlassMods,
  ...lmgMods,
  ...pickaxeMods,
]

export function getMod(id: string): ModDef | undefined {
  return modList.find((m) => m.id === id)
}

export function modIndex(id: ModId): number {
  return modList.findIndex((m) => m.id === id)
}

/** Mods a weapon can use (its class's), in track order. Empty when the class has none yet. */
export function modsFor(def: Pick<WeaponDef, 'id' | 'weaponClass'>): readonly ModDef[] {
  return weaponOwnMods[def.id] ?? classMods[def.weaponClass] ?? []
}

/** The weapon's mod unlocked at track `level`, if its class has one. */
export function modAt(
  def: Pick<WeaponDef, 'id' | 'weaponClass'>,
  level: number,
): ModDef | undefined {
  return modsFor(def).find((m) => m.level === level)
}

/**
 * Valid equipped list for a weapon: known mods of its class, no repeats, one per group, at most
 * `maxEquippedFor(def)` (first ones win).
 */
export function sanitizeEquippedMods(
  def: Pick<WeaponDef, 'id' | 'weaponClass'>,
  ids: readonly unknown[],
  max = maxEquippedFor(def),
): ModId[] {
  const allowed = modsFor(def)
  const out: ModId[] = []
  const groups = new Set<string>()
  for (const id of ids) {
    if (out.length >= max) break
    const m = allowed.find((x) => x.id === id)
    if (!m || out.includes(m.id)) continue
    if (m.group) {
      if (groups.has(m.group)) continue
      groups.add(m.group)
    }
    out.push(m.id)
  }
  return out
}

const NO_SPECIAL: WeaponSpecial = {
  markPerHit: 0,
  markMax: 0,
  critChance: 0,
  critMul: 1,
  explosiveEvery: 0,
  explosiveRadius: 0,
  explosiveDamageMul: 0,
  laser: false,
  burnTime: 0,
  burnShare: 0,
  burnSpread: false,
  burnBlastMul: 0,
  ricochet: 0,
  frenzyPerKill: 0,
  frenzyMax: 0,
  shockChance: 0,
  stormEvery: 0,
  hpShare: 0,
  killBlastMul: 0,
  railTrail: false,
  executeBelow: 0,
  critChain: 0,
  akimbo: false,
  stabChance: 0,
  bleedShare: 0,
  lineStrike: false,
  healOnKill: 0,
  waveEvery: 0,
  armorDamageMul: 0,
  slamEvery: 0,
  lifeStealChance: 0,
  crewChance: 0,
  stillSpreadCut: 0,
  slowShare: 0,
  tracerEvery: 0,
  spinMax: 0,
  barrelFire: false,
  oreChance: 0,
  shardShare: 0,
  gemChance: 0,
}

/** Two mods with the same special keep the stronger value (fire from 3 mods is not 3x fire). */
function mergeSpecial(a: WeaponSpecial, b: Partial<WeaponSpecial>): WeaponSpecial {
  const out = { ...a }
  for (const [k, v] of Object.entries(b) as [keyof WeaponSpecial, number | boolean][]) {
    const cur = out[k]
    ;(out as Record<string, number | boolean>)[k] =
      typeof v === 'boolean' ? v || cur === true : Math.max(v, typeof cur === 'number' ? cur : 0)
  }
  return out
}

/**
 * The weapon with its equipped mods applied (a copy; the base def is untouched). Stat mods change
 * the def's fields, so magazine, reload, HUD and replays need nothing else; special effects go in
 * `special`. No valid mods = the base def itself.
 */
export function moddedWeapon(
  def: WeaponDef,
  ids: readonly unknown[],
  max = maxEquippedFor(def),
): WeaponDef {
  const mods = sanitizeEquippedMods(def, ids, max)
    .map(getMod)
    .filter((m): m is ModDef => m !== undefined)
  if (mods.length === 0) return def
  const out: WeaponDef = { ...def }
  let special: WeaponSpecial | undefined
  let magSet = 0
  let arcSet = 0
  for (const { effect: e } of mods) {
    if (e.magSet) magSet = Math.max(magSet, e.magSet)
    if (e.magMul) out.magSize = Math.round(out.magSize * e.magMul)
    if (e.magAdd) out.magSize += e.magAdd
    if (e.pelletsAdd) out.pellets += e.pelletsAdd
    if (e.fanMul) out.pelletFanDeg *= e.fanMul
    if (e.lifetimeMul) out.projectileLifetime *= e.lifetimeMul
    if (e.speedMul) out.projectileSpeed *= e.speedMul
    if (e.arcMul) out.meleeArcDeg = Math.min(360, out.meleeArcDeg * e.arcMul)
    if (e.arcSet) arcSet = Math.max(arcSet, e.arcSet)
    if (e.rangeAdd) out.meleeRange += e.rangeAdd
    if (e.knockbackMul) out.knockback *= e.knockbackMul
    if (e.knockbackAdd) out.knockback += e.knockbackAdd
    if (e.blastRadiusMul) out.blastRadius *= e.blastRadiusMul
    if (e.blastDamageMul) out.blastDamage *= e.blastDamageMul
    if (e.reloadMul) out.reloadTime *= e.reloadMul
    if (e.spreadMul) out.spreadDeg *= e.spreadMul
    if (e.damageMul) out.damage *= e.damageMul
    if (e.fireRateMul) out.fireRate *= e.fireRateMul
    if (e.pierceAdd) out.pierce += e.pierceAdd
    if (e.pierceArmor) out.pierceArmor = true
    if (e.special) special = mergeSpecial(special ?? NO_SPECIAL, e.special)
  }
  out.magSize = Math.max(out.magSize, magSet)
  out.meleeArcDeg = Math.max(out.meleeArcDeg, arcSet)
  if (special) out.special = special
  return out
}
