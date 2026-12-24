import type { ItemRarity } from './store'
import type { WeaponId } from './weapons'

/**
 * [provisional] How the player gets each weapon (see "Unlocking weapons" under "Arsenal" in
 * DESIGN.md). The starters are always owned (user 2026-12-24: M16, pistol and knife); the others
 * come from the run's crate, by rarity, or are bought with wallet coins in the Arsenal.
 */
export const STARTER_WEAPONS: readonly WeaponId[] = ['assault_rifle', 'pistol', 'knife']

/** Rarity a weapon is unlocked at (null = a starter). Not the Mystery Box rarity of a run. */
export const WEAPON_UNLOCK_RARITY: Record<WeaponId, ItemRarity | null> = {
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
}

/** Wallet coins to buy a weapon, by its unlock rarity. */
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
  const rarity = WEAPON_UNLOCK_RARITY[id]
  return rarity ? WEAPON_PRICES[rarity] : 0
}

/** Weapons a crate can give at `rarity`. */
export function weaponsOfRarity(rarity: ItemRarity): WeaponId[] {
  return (Object.keys(WEAPON_UNLOCK_RARITY) as WeaponId[]).filter(
    (id) => WEAPON_UNLOCK_RARITY[id] === rarity,
  )
}
