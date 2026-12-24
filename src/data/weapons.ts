/**
 * [provisional] Weapon definitions. Tune by playing.
 * Ids match the models in `art/weapons/<id>.glb` and the trooper clips `hold_<id>`, `fire_<id>`,
 * `reload_<id>` (see agents/MODELS.md).
 */
export type WeaponId =
  | 'pistol'
  | 'assault_rifle'
  | 'smg'
  | 'shotgun'
  | 'sniper'
  | 'knife'
  | 'katana'
  | 'axe'
  | 'm1911'
  | 'revolver'
  | 'ak47'
  | 'scar'
  | 'uzi'
  | 'shotgun_tactical'
  | 'shotgun_short'
  | 'springfield'
  | 'cutlass'
  | 'm60'
  | 'pickaxe'

/** `gun` fires projectiles; `melee` swings an arc in front of the player (no ammo). */
export type WeaponKind = 'gun' | 'melee'

/**
 * Weapon class (type). Several weapons can share one class (e.g. more rifles later): cards,
 * shop upgrades and character specials target a class, so a new weapon of that class gets them.
 * Primary classes: `rifle`, `smg`, `lmg` (light machine gun), `shotgun`, `sniper`.
 */
export type WeaponClass = 'pistol' | 'rifle' | 'smg' | 'lmg' | 'shotgun' | 'sniper' | 'melee'

/** Classes that go in the primary loadout slot. */
export const PRIMARY_CLASSES: readonly WeaponClass[] = ['rifle', 'smg', 'lmg', 'shotgun', 'sniper']

export type WeaponDef = {
  id: WeaponId
  kind: WeaponKind
  /** Type of the weapon (rifle, smg, lmg, shotgun, sniper, pistol, melee). */
  weaponClass: WeaponClass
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
  /** Melee: reach from the player's center (m) and total opening of the arc (degrees). */
  meleeRange: number
  meleeArcDeg: number
  /** Melee: push speed (m/s) given to a zombie that survives the hit (half on armor). */
  knockback: number
  /** Melee: seconds from the start of the swing to the moment it hits. */
  hitDelay: number
  /**
   * Special effects of the weapon mods equipped on it (`data/weaponMods.ts`, `moddedWeapon`).
   * Missing = none. Stat mods (magazine, damage...) change the fields above instead.
   */
  special?: WeaponSpecial
}

/** Weapon mod effects that are not plain stats (see `moddedWeapon` in `data/weaponMods.ts`). */
export type WeaponSpecial = {
  /** Marked target: each hit on the same zombie adds this much damage (0.1 = +10%)... */
  markPerHit: number
  /** ...up to this bonus (1 = +100%). */
  markMax: number
  /** Critical: chance (0..1) per shot of `critMul` damage. */
  critChance: number
  critMul: number
  /** Every Nth shot is explosive (0 = never): `explosiveRadius` m, `explosiveDamageMul` x damage. */
  explosiveEvery: number
  explosiveRadius: number
  explosiveDamageMul: number
  /** Laser sight: a visible beam along the aim (render only). */
  laser: boolean
  /** Flaming shells: a hit sets the zombie on fire for `burnTime` s... */
  burnTime: number
  /** ...losing this share of its max HP per second (bosses: `BOSS_BURN_SHARE` at most). */
  burnShare: number
  /** Wildfire: a burning zombie sets the zombies touching it on fire. */
  burnSpread: boolean
  /** Dragon's breath: a zombie that dies burning explodes for this x the shot's damage (0 = no). */
  burnBlastMul: number
  /** Ricochet (SMG): times a bullet jumps to another zombie after a hit. */
  ricochet: number
  /** Frenzy: each kill adds this fire rate (0.05 = +5%) up to `frenzyMax`, lost after a pause. */
  frenzyPerKill: number
  frenzyMax: number
  /** Shock rounds: chance per shot to stun the target and arc to nearby zombies. */
  shockChance: number
  /** Bullet storm: every this many kills, `STORM_TIME` s without spending ammo (0 = never). */
  stormEvery: number
  /** Giant slayer: each hit also removes this share of max HP (bosses: `BOSS_HP_SHARE` at most). */
  hpShare: number
  /** Head burst: a zombie this shot kills explodes for this x the shot's damage (0 = no). */
  killBlastMul: number
  /** Railgun: each shot leaves a burning trail along its path. */
  railTrail: boolean
  /** Execution: a hit leaves a non-boss zombie below this share of max HP dead (0 = off). */
  executeBelow: number
  /** Chain shot: a critical hit jumps to this many nearby zombies (0 = off). */
  critChain: number
  /** Akimbo: two pistols, their bullets side by side (not a fan). */
  akimbo: boolean
  /** Knife piercing stab: chance per swing the hit also goes through to zombies behind. */
  stabChance: number
  /** Knife bleed: share of max HP lost per second for `BLEED_TIME` s after a hit. */
  bleedShare: number
  /** Thousand cuts: every hit also cuts the whole line in front; kills heal `healOnKill` HP. */
  lineStrike: boolean
  healOnKill: number
  /** Katana fire wave: every Nth swing throws a wave of fire forward (0 = off). */
  waveEvery: number
  /** Axe / pickaxe armor breaker: damage multiplier on armored zombies (0 = off). */
  armorDamageMul: number
  /** Axe ground slam: every Nth hit also slams the area (1 = every swing: earthquake). */
  slamEvery: number
  /** Cutlass life steal: chance per zombie hit to heal `LIFE_STEAL_HP`. */
  lifeStealChance: number
  /** Bipod: share of the spread taken away while the player stands still. */
  stillSpreadCut: number
  /** Suppressing fire: a hit zombie loses this share of its speed for `SLOW_TIME` s. */
  slowShare: number
  /** Tracer rounds: every Nth bullet pierces and sets the zombie on fire (0 = never). */
  tracerEvery: number
  /** Spin-up: the fire rate climbs up to this bonus while firing, lost when it stops. */
  spinMax: number
  /** Burning barrel: the stream of bullets leaves a line of fire on the ground. */
  barrelFire: boolean
  /** Cutlass ghost crew: chance per zombie hit by a swing to call the ghost pirates. */
  crewChance: number
  /** Pickaxe ore vein: chance per kill of a swing to drop `ORE_KILLS` kills' worth of coins. */
  oreChance: number
  /** Pickaxe diamond vein: share of the damage each fragment of a hit zombie does (0 = off). */
  shardShare: number
  /** Pickaxe diamond vein: chance per kill of a swing to drop a gem. */
  gemChance: number
}

const base = {
  kind: 'gun' as WeaponKind,
  meleeRange: 0,
  meleeArcDeg: 0,
  knockback: 0,
  hitDelay: 0,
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
  weaponClass: 'pistol',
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
  weaponClass: 'rifle',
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
  weaponClass: 'smg',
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
  weaponClass: 'shotgun',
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
  weaponClass: 'sniper',
  fireRate: 1,
  magSize: 5,
  reloadTime: 2.17,
  projectileSpeed: 45,
  projectileLifetime: 1,
  damage: 5,
  pierce: 2,
  spawnOffset: 0.85,
}

// ---- Second set (user request, 2026-12-07). Reload times = length of their `reload_<id>`
// clips. Stats the user did not set copy the weapon of the same class.

/** M1911: the pistol with less damage. */
export const m1911: WeaponDef = {
  ...pistol,
  id: 'm1911',
  damage: 1,
}

/** Revolver: the pistol with 8 rounds. */
export const revolver: WeaponDef = {
  ...pistol,
  id: 'revolver',
  magSize: 8,
}

/** AK-47: more damage than the M16, a bit slower. */
export const ak47: WeaponDef = {
  ...assaultRifle,
  id: 'ak47',
  fireRate: 7,
  damage: 1.3,
}

/** SCAR: same as the M16. */
export const scar: WeaponDef = {
  ...assaultRifle,
  id: 'scar',
}

/** Uzi: the SMG with 25 rounds. */
export const uzi: WeaponDef = {
  ...smg,
  id: 'uzi',
  magSize: 25,
}

/** Tactical pump: the shotgun with 8 shells (longer reload, one shell at a time). */
export const shotgunTactical: WeaponDef = {
  ...shotgun,
  id: 'shotgun_tactical',
  magSize: 8,
  reloadTime: 3.67,
}

/** Sawed-off: more damage than the 870, but a wide fan that dies close (short range). */
export const shotgunShort: WeaponDef = {
  ...shotgun,
  id: 'shotgun_short',
  magSize: 5,
  pelletFanDeg: 34,
  projectileLifetime: 0.27,
  damage: 1.8,
}

/** Springfield M1903: the sniper with a slower reload (stripper clip). */
export const springfield: WeaponDef = {
  ...sniper,
  id: 'springfield',
  magSize: 5,
  reloadTime: 2.67,
}

/**
 * M60, the first light machine gun (user 2026-12-24: 60 rounds). Keeps shooting
 * for long, with loose shots and the slowest reload (a new ammo belt).
 */
export const m60: WeaponDef = {
  ...base,
  id: 'm60',
  weaponClass: 'lmg',
  fireRate: 9,
  magSize: 60,
  reloadTime: 4.5, // user 2026-12-24; the clip is 3.5 s and slows down to fit
  spreadDeg: 4.5,
  projectileSpeed: 28,
  projectileLifetime: 0.9,
  damage: 1.2,
  spawnOffset: 0.85,
}

/** Melee weapons: no magazine, no reload, no projectile. */
const melee = {
  ...base,
  kind: 'melee' as WeaponKind,
  weaponClass: 'melee' as WeaponClass,
  magSize: 0,
  reloadTime: 0,
  projectileSpeed: 0,
  projectileLifetime: 0,
}

/** Fast, short reach, light hits. */
export const knife: WeaponDef = {
  ...melee,
  id: 'knife',
  fireRate: 2.5,
  damage: 2,
  meleeRange: 1.4,
  meleeArcDeg: 100,
  knockback: 3,
  hitDelay: 0.12,
}

/** Wide arc, medium speed: hits several zombies at once. */
export const katana: WeaponDef = {
  ...melee,
  id: 'katana',
  fireRate: 1.6,
  damage: 3.5,
  meleeRange: 1.9,
  meleeArcDeg: 150,
  knockback: 5,
  hitDelay: 0.18,
}

/** Slow and heavy: big damage, pushes zombies far. */
export const axe: WeaponDef = {
  ...melee,
  id: 'axe',
  fireRate: 0.9,
  damage: 6,
  meleeRange: 1.7,
  meleeArcDeg: 120,
  knockback: 9,
  hitDelay: 0.3,
}

/**
 * Pickaxe (user 2026-12-24): the heaviest blow, from above. Slowest swing and a narrow arc, so it
 * hits what is right in front; a bit more reach than the axe.
 */
export const pickaxe: WeaponDef = {
  ...melee,
  id: 'pickaxe',
  fireRate: 0.8,
  damage: 9,
  meleeRange: 1.8,
  meleeArcDeg: 60,
  knockback: 6,
  hitDelay: 0.42,
}

/** The Pirate's cutlass: one-handed sabre, faster than the katana with a narrower arc. */
export const cutlass: WeaponDef = {
  ...melee,
  id: 'cutlass',
  fireRate: 2,
  damage: 3,
  meleeRange: 1.7,
  meleeArcDeg: 130,
  knockback: 4,
  hitDelay: 0.18,
}

/**
 * Every weapon, in a fixed order (the index is saved in projectiles and the checksum): new
 * weapons go at the end so old runs keep their indices.
 */
export const weaponList: readonly WeaponDef[] = [
  pistol,
  assaultRifle,
  smg,
  shotgun,
  sniper,
  knife,
  katana,
  axe,
  m1911,
  revolver,
  ak47,
  scar,
  uzi,
  shotgunTactical,
  shotgunShort,
  springfield,
  cutlass,
  m60,
  pickaxe,
]

export const weaponIds: readonly WeaponId[] = weaponList.map((w) => w.id)

export function getWeapon(id: string): WeaponDef | undefined {
  return weaponList.find((w) => w.id === id)
}

export function weaponIndex(id: string): number {
  return weaponList.findIndex((w) => w.id === id)
}

/** Definition of a known weapon id (logged / saved loadouts). Throws on an unknown id. */
export function weaponById(id: WeaponId): WeaponDef {
  const def = getWeapon(id)
  if (!def) throw new Error(`Unknown weapon id: ${id}`)
  return def
}

/** Weapon the player starts a run with (others: dev panel today, lobby / box later). */
export const startingWeapon = pistol

/** Loadout slots: 0 = primary, 1 = secondary (pistol), 2 = melee. */
export const SLOT_PRIMARY = 0
export const SLOT_SECONDARY = 1
export const SLOT_MELEE = 2
export const SLOT_COUNT = 3

/** Loadout slot a weapon goes in. */
export function slotOf(def: WeaponDef): number {
  if (def.kind === 'melee') return SLOT_MELEE
  return def.weaponClass === 'pistol' ? SLOT_SECONDARY : SLOT_PRIMARY
}

/**
 * [provisional] Loadout of a run until the lobby picks one: [primary, secondary, melee].
 * The run starts on the slot of `startingWeapon` (the pistol).
 */
export const defaultLoadout: readonly WeaponDef[] = [assaultRifle, pistol, knife]

/** [provisional] Seconds to switch weapons (no firing meanwhile). */
export const SWAP_TIME = 0.35
