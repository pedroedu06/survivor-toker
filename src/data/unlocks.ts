import { type ItemRarity, SKIN_RARITIES, type SkinRarity } from './store'
import { getWeapon, type WeaponId } from './weapons'

/**
 * [provisional] How the player gets each weapon (see "Unlocking weapons" under "Arsenal" in
 * DESIGN.md). The starters are always owned (user 2026-12-24: M16, pistol and knife); the others
 * come from crates and store chests, or are bought with wallet coins in the Arsenal.
 */
export const STARTER_WEAPONS: readonly WeaponId[] = ['assault_rifle', 'pistol', 'knife']

/**
 * Every weapon is a common item (user 2026-12-24): only skins and cards have rarities. It is what a
 * chest shows and what a repeated weapon pays.
 */
export const WEAPON_RARITY: ItemRarity = 'common'

/**
 * How hard a weapon is to get (null = a starter): its price, and the roll of a chest that can give
 * it. Never shown to the player, and not the Mystery Box rarity of a run.
 */
export const WEAPON_TIER: Record<WeaponId, ItemRarity | null> = {
  assault_rifle: null,
  pistol: null,
  knife: null,
  ak47: 'uncommon',
  m1911: 'uncommon',
  smg: 'uncommon',
  axe: 'uncommon',
  shotgun: 'rare',
  uzi: 'rare',
  revolver: 'rare',
  katana: 'rare',
  springfield: 'rare',
  shotgun_short: 'epic',
  shotgun_tactical: 'epic',
  sniper: 'epic',
  scar: 'legendary',
  cutlass: 'legendary',
  m60: 'legendary',
  pickaxe: 'rare',
}

/** Wallet coins to buy a weapon, by its tier. */
export const WEAPON_PRICES: Record<ItemRarity, number> = {
  common: 250,
  uncommon: 500,
  rare: 1000,
  epic: 1500,
  legendary: 2500,
  mythic: 5000,
}

/** Wallet coins a weapon costs (0 = a starter). */
export function weaponPrice(id: WeaponId): number {
  const tier = WEAPON_TIER[id]
  return tier ? WEAPON_PRICES[tier] : 0
}

/** Weapons a chest can give when it rolls `tier`. */
export function weaponsOfTier(tier: ItemRarity): WeaponId[] {
  return (Object.keys(WEAPON_TIER) as WeaponId[]).filter((id) => WEAPON_TIER[id] === tier)
}

/**
 * [provisional] Weapon skins: one per weapon and skin rarity. Their looks are not made yet (user
 * 2026-12-24): the store's chests already give them, and the save keeps them for when they are.
 */
export type WeaponSkinId = `${WeaponId}:${SkinRarity}`

export function weaponSkinId(weapon: WeaponId, rarity: SkinRarity): WeaponSkinId {
  return `${weapon}:${rarity}`
}

export function isSkinRarity(rarity: string): rarity is SkinRarity {
  return Object.hasOwn(SKIN_RARITIES, rarity)
}

export function isWeaponSkinId(id: string): id is WeaponSkinId {
  const [weapon = '', rarity = '', ...rest] = id.split(':')
  return rest.length === 0 && getWeapon(weapon) !== undefined && isSkinRarity(rarity)
}
