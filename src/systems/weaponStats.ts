import type { World } from '../core/world'
import { deckIncreased } from '../data/cards'
import { getWeaponUpgrade } from '../data/upgrades'
import { activeRage } from './ult'

/** Upgrade level bought for the equipped weapon. */
export function weaponLevel(world: World, upgradeId: string): number {
  return world.weaponLevels[world.weapon.id]?.[upgradeId] ?? 0
}

/** 1 + perLevel x level for the equipped weapon (1 = no upgrade). */
export function upgradeMultiplier(world: World, upgradeId: string): number {
  const def = getWeaponUpgrade(upgradeId)
  return def ? 1 + def.perLevel * weaponLevel(world, upgradeId) : 1
}

/** 1 + the deck cards' `increased` bonus to `stat` for the held weapon (1 = no card). */
function cardMultiplier(world: World, stat: 'damage' | 'blastDamage' | 'fireRate'): number {
  return 1 + deckIncreased(world.deck, stat, world.weapon)
}

/** 1 + the character special's damage bonus if the held weapon matches (1 = none). */
export function characterMultiplier(world: World): number {
  const bonus = world.character?.special?.damageBonus
  if (!bonus) return 1
  const w = world.weapon
  const match = bonus.classes.includes(w.weaponClass) || bonus.weapons?.includes(w.id) === true
  return match ? 1 + bonus.increased : 1
}

/** Damage per hit: base x weapon upgrade x deck cards x character special x damage potion x the
 * gunner's ult (while active). */
export function effectiveDamage(world: World): number {
  const p = world.player
  const potion = p.damageBoostTimer > 0 ? p.damageBoostMultiplier : 1
  return (
    world.weapon.damage *
    upgradeMultiplier(world, 'damage') *
    cardMultiplier(world, 'damage') *
    characterMultiplier(world) *
    potion *
    (activeRage(world)?.damageMul ?? 1)
  )
}

/** Explosion (area) damage of a shot: base x deck cards (shotgun area cards) x the gunner's ult. */
export function effectiveBlastDamage(world: World): number {
  return (
    world.weapon.blastDamage *
    cardMultiplier(world, 'blastDamage') *
    (activeRage(world)?.damageMul ?? 1)
  )
}

/** Shots (or melee swings) per second: base x weapon upgrade x deck cards. */
export function effectiveFireRate(world: World): number {
  return (
    world.weapon.fireRate * upgradeMultiplier(world, 'fireRate') * cardMultiplier(world, 'fireRate')
  )
}

/** Seconds a reload takes now: the weapon's, capped while the gunner's ult lasts. */
export function effectiveReloadTime(world: World): number {
  return Math.min(
    world.weapon.reloadTime,
    activeRage(world)?.reloadTime ?? Number.POSITIVE_INFINITY,
  )
}

/** Zombies a shot goes through: base + pierce upgrade levels. */
export function effectivePierce(world: World): number {
  return world.weapon.pierce + weaponLevel(world, 'pierce')
}

/** Whether shots go through armored zombies (base or the armorPierce upgrade). */
export function effectivePierceArmor(world: World): boolean {
  return world.weapon.pierceArmor || weaponLevel(world, 'armorPierce') > 0
}
