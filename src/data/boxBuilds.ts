import type { Rarity } from './box'
import { type ModId, moddedWeapon } from './weaponMods'
import type { WeaponClass, WeaponDef, WeaponId } from './weapons'

/**
 * Mystery Box builds (user 2026-12-17): a box weapon comes with ready-made mods by rarity, and
 * replaces the player's own mods for that weapon. Lower rarities have several builds; the daily
 * pool picks one per entry (`BoxEntry.build`), so the same weapon and rarity changes build from
 * day to day. Mythic is the one strongest build of the class. Classes left out (melee, until
 * their mods exist) come without mods.
 */
type ClassBuilds = Record<Rarity, readonly (readonly ModId[])[]>

/** Mods per build of each rarity. */
export const BOX_BUILD_SIZE: Record<Rarity, number> = {
  common: 1,
  rare: 2,
  epic: 3,
  legendary: 4,
  mythic: 5,
}

/** Track levels a rarity's mods may come from (common 10..30, rare 10..50, epic 10..40). */
export const BOX_BUILD_LEVELS: Record<Rarity, readonly [number, number]> = {
  common: [10, 30],
  rare: [10, 50],
  epic: [10, 40],
  legendary: [5, 50],
  mythic: [5, 50],
}

const rifle: ClassBuilds = {
  common: [
    ['rifle_heavy_ammo'],
    ['rifle_piercing'],
    ['rifle_light_trigger'],
    ['rifle_fast_reload'],
  ],
  rare: [
    ['rifle_heavy_ammo', 'rifle_overload'],
    ['rifle_heavy_ammo', 'rifle_crit'],
    ['rifle_piercing', 'rifle_marked'],
  ],
  epic: [
    ['rifle_heavy_ammo', 'rifle_piercing', 'rifle_marked'],
    ['rifle_heavy_ammo', 'rifle_light_trigger', 'rifle_drum'],
    ['rifle_heavy_ammo', 'rifle_fast_reload', 'rifle_laser'],
  ],
  legendary: [
    ['rifle_heavy_ammo', 'rifle_overload', 'rifle_piercing', 'rifle_drum'],
    ['rifle_heavy_ammo', 'rifle_overload', 'rifle_crit', 'rifle_light_trigger'],
  ],
  mythic: [['rifle_heavy_ammo', 'rifle_overload', 'rifle_marked', 'rifle_crit', 'rifle_drum']],
}

const shotgun: ClassBuilds = {
  common: [['shotgun_buckshot'], ['shotgun_flaming'], ['shotgun_kick'], ['shotgun_double_load']],
  rare: [
    ['shotgun_buckshot', 'shotgun_dragon'],
    ['shotgun_buckshot', 'shotgun_extra_charge'],
    ['shotgun_flaming', 'shotgun_explosive'],
  ],
  epic: [
    ['shotgun_buckshot', 'shotgun_extra_charge', 'shotgun_wildfire'],
    ['shotgun_buckshot', 'shotgun_choke', 'shotgun_kick'],
    ['shotgun_flaming', 'shotgun_double_load', 'shotgun_choke'],
  ],
  legendary: [
    ['shotgun_buckshot', 'shotgun_dragon', 'shotgun_wildfire', 'shotgun_extra_charge'],
    ['shotgun_buckshot', 'shotgun_explosive', 'shotgun_extra_charge', 'shotgun_double_load'],
  ],
  mythic: [
    [
      'shotgun_buckshot',
      'shotgun_dragon',
      'shotgun_wildfire',
      'shotgun_extra_charge',
      'shotgun_explosive',
    ],
  ],
}

const smg: ClassBuilds = {
  common: [['smg_hollow_points'], ['smg_ricochet'], ['smg_turbo'], ['smg_quick_hands']],
  rare: [
    ['smg_hollow_points', 'smg_storm'],
    ['smg_hollow_points', 'smg_frenzy'],
    ['smg_ricochet', 'smg_shock'],
  ],
  epic: [
    ['smg_hollow_points', 'smg_ricochet', 'smg_frenzy'],
    ['smg_hollow_points', 'smg_turbo', 'smg_drum'],
    ['smg_hollow_points', 'smg_grip', 'smg_quick_hands'],
  ],
  legendary: [
    ['smg_hollow_points', 'smg_storm', 'smg_frenzy', 'smg_turbo'],
    ['smg_hollow_points', 'smg_shock', 'smg_ricochet', 'smg_drum'],
  ],
  mythic: [['smg_hollow_points', 'smg_storm', 'smg_frenzy', 'smg_turbo', 'smg_shock']],
}

const sniper: ClassBuilds = {
  common: [
    ['sniper_heavy_caliber'],
    ['sniper_full_pen'],
    ['sniper_smooth_bolt'],
    ['sniper_fast_reload'],
  ],
  rare: [
    ['sniper_heavy_caliber', 'sniper_railgun'],
    ['sniper_heavy_caliber', 'sniper_crit'],
    ['sniper_full_pen', 'sniper_head_burst'],
  ],
  epic: [
    ['sniper_heavy_caliber', 'sniper_full_pen', 'sniper_giant_slayer'],
    ['sniper_heavy_caliber', 'sniper_smooth_bolt', 'sniper_fast_reload'],
    ['sniper_heavy_caliber', 'sniper_scope', 'sniper_full_pen'],
  ],
  legendary: [
    ['sniper_heavy_caliber', 'sniper_railgun', 'sniper_giant_slayer', 'sniper_head_burst'],
    ['sniper_heavy_caliber', 'sniper_crit', 'sniper_full_pen', 'sniper_smooth_bolt'],
  ],
  mythic: [
    [
      'sniper_heavy_caliber',
      'sniper_railgun',
      'sniper_giant_slayer',
      'sniper_head_burst',
      'sniper_crit',
    ],
  ],
}

const pistol: ClassBuilds = {
  common: [
    ['pistol_magnum'],
    ['pistol_headhunter'],
    ['pistol_hair_trigger'],
    ['pistol_speed_loader'],
  ],
  rare: [
    ['pistol_magnum', 'pistol_akimbo'],
    ['pistol_magnum', 'pistol_execution'],
    ['pistol_headhunter', 'pistol_chain_shot'],
  ],
  epic: [
    ['pistol_magnum', 'pistol_headhunter', 'pistol_execution'],
    ['pistol_magnum', 'pistol_hair_trigger', 'pistol_long_barrel'],
    ['pistol_magnum', 'pistol_red_dot', 'pistol_speed_loader'],
  ],
  legendary: [
    ['pistol_magnum', 'pistol_akimbo', 'pistol_headhunter', 'pistol_chain_shot'],
    ['pistol_magnum', 'pistol_execution', 'pistol_hair_trigger', 'pistol_long_barrel'],
  ],
  mythic: [
    [
      'pistol_magnum',
      'pistol_akimbo',
      'pistol_headhunter',
      'pistol_chain_shot',
      'pistol_execution',
    ],
  ],
}

const lmg: ClassBuilds = {
  common: [['lmg_heavy_ammo'], ['lmg_suppress'], ['lmg_double_belt'], ['lmg_reload']],
  rare: [
    ['lmg_heavy_ammo', 'lmg_barrel'],
    ['lmg_heavy_ammo', 'lmg_spin'],
    ['lmg_tracer', 'lmg_suppress'],
  ],
  epic: [
    ['lmg_heavy_ammo', 'lmg_suppress', 'lmg_tracer'],
    ['lmg_heavy_ammo', 'lmg_spin', 'lmg_double_belt'],
    ['lmg_heavy_ammo', 'lmg_reload', 'lmg_bipod'],
  ],
  legendary: [
    ['lmg_heavy_ammo', 'lmg_barrel', 'lmg_tracer', 'lmg_double_belt'],
    ['lmg_heavy_ammo', 'lmg_spin', 'lmg_suppress', 'lmg_endless'],
  ],
  mythic: [['lmg_heavy_ammo', 'lmg_barrel', 'lmg_spin', 'lmg_tracer', 'lmg_double_belt']],
}

export const boxBuilds: Partial<Record<WeaponClass, ClassBuilds>> = {
  rifle,
  shotgun,
  smg,
  sniper,
  pistol,
  lmg,
}

// Melee weapons: each has its own 5 mods, so their builds are per weapon. Only 3 mods fit the
// common/rare/epic level ranges, so they have 3 builds there. The box may give more mods than
// the 3 a player can equip (legendary 4, mythic all 5): the box weapon is special.
const knife: ClassBuilds = {
  common: [['knife_pierce'], ['knife_quick'], ['knife_bleed']],
  rare: [
    ['knife_quick', 'knife_thousand'],
    ['knife_bleed', 'knife_crit'],
    ['knife_pierce', 'knife_thousand'],
  ],
  epic: [
    ['knife_pierce', 'knife_quick', 'knife_bleed'],
    ['knife_quick', 'knife_bleed', 'knife_crit'],
    ['knife_pierce', 'knife_crit', 'knife_quick'],
  ],
  legendary: [
    ['knife_quick', 'knife_bleed', 'knife_crit', 'knife_thousand'],
    ['knife_pierce', 'knife_quick', 'knife_crit', 'knife_thousand'],
  ],
  mythic: [['knife_pierce', 'knife_quick', 'knife_bleed', 'knife_crit', 'knife_thousand']],
}

const katana: ClassBuilds = {
  common: [['katana_flame'], ['katana_long'], ['katana_wildfire']],
  rare: [
    ['katana_flame', 'katana_inferno'],
    ['katana_wildfire', 'katana_wave'],
    ['katana_long', 'katana_inferno'],
  ],
  epic: [
    ['katana_flame', 'katana_long', 'katana_wave'],
    ['katana_long', 'katana_wildfire', 'katana_wave'],
    ['katana_flame', 'katana_long', 'katana_wildfire'],
  ],
  legendary: [
    ['katana_long', 'katana_wildfire', 'katana_wave', 'katana_inferno'],
    ['katana_flame', 'katana_long', 'katana_wave', 'katana_inferno'],
  ],
  mythic: [['katana_flame', 'katana_long', 'katana_wildfire', 'katana_wave', 'katana_inferno']],
}

const axe: ClassBuilds = {
  common: [['axe_heavy'], ['axe_breaker'], ['axe_slam']],
  rare: [
    ['axe_breaker', 'axe_quake'],
    ['axe_slam', 'axe_execution'],
    ['axe_heavy', 'axe_quake'],
  ],
  epic: [
    ['axe_heavy', 'axe_breaker', 'axe_slam'],
    ['axe_breaker', 'axe_slam', 'axe_execution'],
    ['axe_heavy', 'axe_slam', 'axe_execution'],
  ],
  legendary: [
    ['axe_breaker', 'axe_slam', 'axe_execution', 'axe_quake'],
    ['axe_heavy', 'axe_breaker', 'axe_execution', 'axe_quake'],
  ],
  mythic: [['axe_heavy', 'axe_breaker', 'axe_slam', 'axe_execution', 'axe_quake']],
}

const cutlass: ClassBuilds = {
  common: [['cutlass_steal'], ['cutlass_edge'], ['cutlass_shock']],
  rare: [
    ['cutlass_edge', 'cutlass_crew'],
    ['cutlass_steal', 'cutlass_momentum'],
    ['cutlass_shock', 'cutlass_crew'],
  ],
  epic: [
    ['cutlass_steal', 'cutlass_edge', 'cutlass_shock'],
    ['cutlass_edge', 'cutlass_shock', 'cutlass_momentum'],
    ['cutlass_steal', 'cutlass_edge', 'cutlass_momentum'],
  ],
  legendary: [
    ['cutlass_edge', 'cutlass_shock', 'cutlass_momentum', 'cutlass_crew'],
    ['cutlass_steal', 'cutlass_edge', 'cutlass_momentum', 'cutlass_crew'],
  ],
  mythic: [['cutlass_steal', 'cutlass_edge', 'cutlass_shock', 'cutlass_momentum', 'cutlass_crew']],
}

const pickaxe: ClassBuilds = {
  common: [['pickaxe_tip'], ['pickaxe_ore'], ['pickaxe_piercer']],
  rare: [
    ['pickaxe_tip', 'pickaxe_vein'],
    ['pickaxe_ore', 'pickaxe_cavein'],
    ['pickaxe_piercer', 'pickaxe_vein'],
  ],
  epic: [
    ['pickaxe_tip', 'pickaxe_piercer', 'pickaxe_cavein'],
    ['pickaxe_tip', 'pickaxe_ore', 'pickaxe_cavein'],
    ['pickaxe_tip', 'pickaxe_ore', 'pickaxe_piercer'],
  ],
  legendary: [
    ['pickaxe_tip', 'pickaxe_piercer', 'pickaxe_cavein', 'pickaxe_vein'],
    ['pickaxe_tip', 'pickaxe_ore', 'pickaxe_cavein', 'pickaxe_vein'],
  ],
  mythic: [['pickaxe_tip', 'pickaxe_ore', 'pickaxe_piercer', 'pickaxe_cavein', 'pickaxe_vein']],
}

/** Builds of weapons with their own mods (melee), checked before the class builds. */
export const boxBuildsById: Partial<Record<WeaponId, ClassBuilds>> = {
  knife,
  katana,
  axe,
  cutlass,
  pickaxe,
}

function buildsOf(def: Pick<WeaponDef, 'id' | 'weaponClass'>): ClassBuilds | undefined {
  return boxBuildsById[def.id] ?? boxBuilds[def.weaponClass]
}

/** How many builds a weapon has at this rarity (0 = none: it comes without mods). */
export function boxBuildCount(def: Pick<WeaponDef, 'id' | 'weaponClass'>, rarity: Rarity): number {
  return buildsOf(def)?.[rarity].length ?? 0
}

/** The mods of build `build` of this weapon at this rarity (empty when it has none). */
export function boxBuildFor(
  def: Pick<WeaponDef, 'id' | 'weaponClass'>,
  rarity: Rarity,
  build: number,
): readonly ModId[] {
  const list = buildsOf(def)?.[rarity]
  if (!list || list.length === 0) return []
  const i = ((Math.trunc(build) % list.length) + list.length) % list.length
  return list[i] ?? []
}

/** The weapon as the box gives it: its rarity build applied (`moddedWeapon` copy). */
export function boxWeapon(def: WeaponDef, rarity: Rarity, build: number): WeaponDef {
  const mods = boxBuildFor(def, rarity, build)
  // No equip limit here: a melee box weapon may carry more than the 3 a player equips.
  return mods.length > 0 ? moddedWeapon(def, mods, mods.length) : def
}
