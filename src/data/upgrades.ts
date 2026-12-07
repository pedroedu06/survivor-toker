import type { WeaponClass, WeaponDef } from './weapons'
/**
 * [provisional] Weapon upgrades sold in the shop's "Weapon" tab.
 * They apply to the weapon you have equipped (later: also the one from the Mystery Box),
 * and are tracked per weapon id.
 */
export type WeaponUpgradeId = 'damage' | 'fireRate' | 'pierce' | 'armorPierce'

export type WeaponUpgradeDef = {
  id: WeaponUpgradeId
  /** Bonus per level, added to 1 (0.25 = +25% per level, so level 2 = x1.5). */
  perLevel: number
  maxLevel: number
  /** Price of level 1; each next level costs `priceGrowth` times more. */
  basePrice: number
  priceGrowth: number
  /** Only for weapons of these classes (missing = every weapon). */
  classes?: readonly WeaponClass[]
}

export const weaponUpgrades: readonly WeaponUpgradeDef[] = [
  { id: 'damage', perLevel: 0.25, maxLevel: 5, basePrice: 30, priceGrowth: 1.6 },
  { id: 'fireRate', perLevel: 0.15, maxLevel: 5, basePrice: 30, priceGrowth: 1.6 },
  // Sniper: +1 zombie pierced per level; armorPierce lets the shot go through knights.
  { id: 'pierce', perLevel: 1, maxLevel: 3, basePrice: 45, priceGrowth: 1.7, classes: ['sniper'] },
  {
    id: 'armorPierce',
    perLevel: 1,
    maxLevel: 1,
    basePrice: 90,
    priceGrowth: 1,
    classes: ['sniper'],
  },
]

/** Whether an upgrade can be bought for this weapon. */
export function upgradeFitsWeapon(def: WeaponUpgradeDef, weapon: WeaponDef): boolean {
  return !def.classes || def.classes.includes(weapon.weaponClass)
}

export function getWeaponUpgrade(id: string): WeaponUpgradeDef | undefined {
  return weaponUpgrades.find((u) => u.id === id)
}
