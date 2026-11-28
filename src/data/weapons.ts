/**
 * [provisional] Weapon definitions. Tune by playing.
 * Ids match the models in `art/weapons/<id>.glb` and the trooper clips `hold_<id>`, `fire_<id>`,
 * `reload_<id>` (see agents/MODELS.md).
 */
export type WeaponId = 'pistol' | 'assault_rifle' | 'smg' | 'shotgun' | 'sniper'

export type WeaponDef = {
  id: WeaponId
  /** Shots per second. */
  fireRate: number
  /** Rounds in a full magazine. Reserve ammo is infinite: reloading always fills it. */
  magSize: number
  /** Seconds to reload (= length of the `reload_<id>` clip, so the animation matches). */
  reloadTime: number
  /** Projectiles per shot (shotgun pellets). */
  pellets: number
  /** Total fan angle between the first and last pellet, in degrees (pellets > 1). */
  pelletFanDeg: number
  /** Random spread of each shot, +- this many degrees (seeded RNG). */
  spreadDeg: number
  /** World units per second. */
  projectileSpeed: number
  /** Seconds before a projectile disappears (range = speed x lifetime). */
  projectileLifetime: number
  /** Collision radius of the projectile. */
  projectileRadius: number
  /** Damage per hit. */
  damage: number
  /** Zombies a projectile goes through before stopping (0 = stops at the first). */
  pierce: number
  /** Goes through armored zombies (knights) too. Without it, a knight stops the shot. */
  pierceArmor: boolean
  /** Explodes on hit: damage to every zombie within this radius (0 = no explosion). */
  blastRadius: number
  blastDamage: number
  /** Distance from the player's center where the projectile spawns (about the muzzle). */
  spawnOffset: number
}

const base = {
  pellets: 1,
  pelletFanDeg: 0,
  spreadDeg: 0,
  projectileRadius: 0.12,
  pierce: 0,
  pierceArmor: false,
  blastRadius: 0,
  blastDamage: 0,
  spawnOffset: 0.75,
}

/** Starting weapon: semi-auto, steady, weak. */
export const pistol: WeaponDef = {
  ...base,
  id: 'pistol',
  fireRate: 4,
  magSize: 12,
  reloadTime: 1.5,
  spreadDeg: 3,
  projectileSpeed: 24,
  projectileLifetime: 0.8,
  damage: 1.2,
  spawnOffset: 0.6,
}

/** Medium/high rate, tight shots. */
export const assaultRifle: WeaponDef = {
  ...base,
  id: 'assault_rifle',
  fireRate: 8,
  magSize: 31,
  reloadTime: 1.83,
  spreadDeg: 2,
  projectileSpeed: 28,
  projectileLifetime: 0.9,
  damage: 1,
}

/** High rate, fast but loose shots. */
export const smg: WeaponDef = {
  ...base,
  id: 'smg',
  fireRate: 12,
  magSize: 35,
  reloadTime: 1.75,
  spreadDeg: 7,
  projectileSpeed: 34,
  projectileLifetime: 0.6,
  damage: 0.7,
  spawnOffset: 0.65,
}

/** 3 explosive pellets in a fan, short range: clears crowds. */
export const shotgun: WeaponDef = {
  ...base,
  id: 'shotgun',
  fireRate: 1.1,
  magSize: 5,
  reloadTime: 2.67,
  pellets: 3,
  pelletFanDeg: 20,
  spreadDeg: 1.5,
  projectileSpeed: 22,
  projectileLifetime: 0.4,
  projectileRadius: 0.16,
  damage: 1.5,
  blastRadius: 1.2,
  blastDamage: 1,
}

/** Slow bolt action, goes through 2 zombies (not through armor without the upgrade). */
export const sniper: WeaponDef = {
  ...base,
  id: 'sniper',
  fireRate: 1,
  magSize: 5,
  reloadTime: 2.17,
  projectileSpeed: 45,
  projectileLifetime: 1,
  damage: 5,
  pierce: 2,
  spawnOffset: 0.85,
}

/** Every weapon, in a fixed order (the index is saved in projectiles and the checksum). */
export const weaponList: readonly WeaponDef[] = [pistol, assaultRifle, smg, shotgun, sniper]

export const weaponIds: readonly WeaponId[] = weaponList.map((w) => w.id)

export function getWeapon(id: string): WeaponDef | undefined {
  return weaponList.find((w) => w.id === id)
}

export function weaponIndex(id: string): number {
  return weaponList.findIndex((w) => w.id === id)
}

/** Weapon the player starts a run with (others: dev panel today, lobby / box later). */
export const startingWeapon = pistol
