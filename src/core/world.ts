import { type ArenaDef, arena as defaultArena } from '../data/arena'
import { type BaseDef, base as defaultBase, tierDef } from '../data/base'
import { MAX_BOTS } from '../data/bots'
import type { BoxEntry, Rarity } from '../data/box'
import { type CardDef, DECK_SIZE } from '../data/cards'
import type { CharacterDef } from '../data/characters'
import { roundsFor } from '../data/difficulty'
import { economy as defaultEconomy, type EconomyDef } from '../data/economy'
import {
  type BruteDef,
  brute as defaultBrute,
  mage as defaultMage,
  werewolf as defaultWerewolf,
  type EnemyDef,
  KIND_BRUTE,
  type MageDef,
  type WerewolfDef,
  walker,
} from '../data/enemies'
import { decodeHideGrid, type MapDef, testArena } from '../data/maps'
import type { DifficultyId } from '../data/modes'
import { player as defaultPlayer, type PlayerDef } from '../data/player'
import type { RoundsDef } from '../data/rounds'
import { spawn as defaultSpawn, type SpawnDef } from '../data/spawn'
import { turret as defaultTurret, type TurretDef } from '../data/turrets'
import { MAX_ULT_SHOTS } from '../data/ults'
import { CREW_MAX, type ModId, moddedWeapon } from '../data/weaponMods'
import {
  defaultLoadout,
  SLOT_COUNT,
  slotOf,
  startingWeapon,
  type WeaponDef,
  type WeaponId,
  weaponIds,
} from '../data/weapons'
import { dailyBoxPool } from './boxPool'
import { createNavGrid, type NavGrid } from './navGrid'
import { createRng, type Rng } from './rng'
import { createSpatialHash, type SpatialHash } from './spatialHash'

/** Broad-phase cell size in world units (~2x the biggest common radius). */
const HASH_CELL_SIZE = 2
/** Explosions remembered for the render effect. */
const BLAST_RING = 16
/** Melee slashes remembered for the render effect. */
const SLASH_RING = 8
/** Fixed pool size for boulders thrown by the Zombie Brute. */
export const MAX_BOSS_ROCKS = 8

export type Player = {
  x: number
  z: number
  /** Position at the start of the last step, for render interpolation. */
  prevX: number
  prevZ: number
  /** Unit vector of where the player is facing. Starts facing screen up (-z). */
  facingX: number
  facingZ: number
  /** Seconds until the next shot. */
  fireCooldown: number
  /** The gun fires by itself (AUTO). Off = only while the trigger (`input.fire`) is held. */
  autoFire: boolean
  /** Rounds left in the magazine of the equipped weapon (reserve is infinite). */
  ammo: number
  /** Equipped loadout slot (0 primary, 1 secondary, 2 melee; see `World.loadout`). */
  slot: number
  /** Magazine of each slot while holstered (the equipped one lives in `ammo`). */
  slotAmmo: number[]
  /** Seconds left of a weapon switch (no firing meanwhile; 0 = none). */
  swapTimer: number
  /** Seconds left of the reload in progress (0 = not reloading) and how long it takes in all. */
  reloadTimer: number
  reloadTime: number
  /** Shots fired so far (monotonic; render plays the fire/recoil animation when it changes). */
  shots: number
  /** SMG Frenzy: fire rate bonus (0.5 = +50%), seconds before it is lost, kills already counted. */
  frenzy: number
  frenzyTimer: number
  frenzyKills: number
  /** SMG Bullet storm: kills toward the next storm and seconds left without spending ammo. */
  stormKills: number
  stormTimer: number
  /** LMG Spin-up: fire rate bonus now, seconds without a shot before it is lost. */
  spin: number
  spinTimer: number
  /** LMG Burning barrel: index in `World.trails` of its line (-1 = none), seconds until a new one. */
  barrelTrail: number
  barrelTimer: number
  /** Melee: seconds until the swing in progress hits (0 = none pending) and its direction. */
  swingTimer: number
  /** Melee swings that hit this run (fire wave / ground slam every Nth). */
  swingHits: number
  swingX: number
  swingZ: number
  /** Most health he can have now (`playerDef.maxHp`, more during the gunner's ult). */
  maxHp: number
  /** Gunner's ult: seconds left of the boost (0 = off). */
  rageTimer: number
  /** Ult (systems/ult.ts): kills toward it (max `ULT_KILLS`) and `World.kills` already counted. */
  ultCharge: number
  ultSeenKills: number
  /** Ult running, seconds since it started, shots already out, ults used this run. */
  ultActive: boolean
  /** Aiming a thrown ult (Bombernite): nothing used yet, the hands are busy. */
  ultAiming: boolean
  ultTime: number
  ultShotsFired: number
  ultUses: number
  /** Dash direction (unit vector) and where the ult started. */
  ultDirX: number
  ultDirZ: number
  ultX: number
  ultZ: number
  /** On a frozen lake: the slide's velocity (m/s); off the ice it is 0. */
  sliding: boolean
  slideX: number
  slideZ: number
  hp: number
  /** Absorbs damage before HP. Never regenerates. */
  shield: number
  /** Invulnerability left after a hit, in seconds. */
  hurtTimer: number
  /** Seconds since the last hit (HP regen starts after `regenDelay`). */
  sinceHurt: number
  /** Speed potion: seconds left and the multiplier while it lasts. */
  speedBoostTimer: number
  speedBoostMultiplier: number
  /** Damage potion: seconds left and the multiplier while it lasts. */
  damageBoostTimer: number
  damageBoostMultiplier: number
  /** Standing in a hiding spot (tree/bush) and not found: zombies lose track, the gun is quiet. */
  hidden: boolean
  /** A zombie touched the player while in cover: found until they leave the cover. */
  exposed: boolean
}

export type Projectile = {
  active: boolean
  x: number
  z: number
  prevX: number
  prevZ: number
  vx: number
  vz: number
  /** Seconds left before it disappears. */
  life: number
  /** Damage dealt on hit (set when fired: player weapon or turret). */
  damage: number
  /** Collision radius. */
  radius: number
  /** Zombies it can still go through. */
  pierceLeft: number
  /** Goes through armored zombies too. */
  pierceArmor: boolean
  /** Explodes on hit (area damage) when > 0. */
  blastRadius: number
  blastDamage: number
  /** Marked target mod: damage bonus per previous hit on the same zombie, and its cap. */
  markPerHit: number
  markMax: number
  /** Push (m/s) given to a zombie it hits and does not kill (shotgun Brutal kick). */
  knockback: number
  /** Fire it sets (shotgun mods): seconds, share of max HP per second, spread, death blast. */
  burnTime: number
  burnShare: number
  burnSpread: boolean
  burnBlast: number
  /** Giant slayer share of max HP per hit; head burst damage on a kill (sniper mods). */
  hpShare: number
  killBlast: number
  /** LMG mods: share of speed a hit takes away; a tracer (render: its look). */
  slowShare: number
  tracer: boolean
  /** Ricochet: jumps left to another zombie; shock: stuns and arcs on hit. */
  bounceLeft: number
  shock: boolean
  /** A critical hit (chain shot jumps from it); execution threshold (pistol mods). */
  crit: boolean
  critChain: number
  executeBelow: number
  /** Index in `weaponList`, -1 = turret (render: look of the shot). */
  weapon: number
  /** spawnIds of the zombies it already went through (0 = empty), so it never hits one twice. */
  hit0: number
  hit1: number
  hit2: number
  hit3: number
}

/** A bullet or card of an ult (fixed pool on `World.ultShots`, apart from `projectiles`). */
export type UltShot = {
  active: boolean
  /** Exploding card (Misty) or piercing bullet (John). */
  card: boolean
  x: number
  z: number
  prevX: number
  prevZ: number
  vx: number
  vz: number
  life: number
  /** spawnId of the zombie it goes for (0 = flies straight) and where that is. */
  targetId: number
  targetX: number
  targetZ: number
  /** Its bit in `Enemy.ultMask`. */
  bit: number
  /** Ryan's bullets: zombies it can still hit. */
  hitsLeft: number
}

/** Bombernite's dynamite bundle, from the throw to the explosion (one at a time). */
export type UltBomb = {
  active: boolean
  /** Seconds since the throw command (see `bombReleaseTime` / `bombBoomTime`). It keeps its last
   * value after the explosion, so the render can tell a blast from a reset (0). */
  time: number
  /** Where it left the hands and where it lands. */
  fromX: number
  fromZ: number
  x: number
  z: number
}

/** A melee swing that hit its moment (render only: the slash effect). Not gameplay state. */
export type Slash = {
  x: number
  z: number
  /** Swing direction (unit vector). */
  dirX: number
  dirZ: number
  range: number
  arcDeg: number
  /** Tick of the hit (-1 = empty). */
  tick: number
}

/** Where a shot exploded (render only: the effect). Not gameplay state. */
export type Blast = {
  x: number
  z: number
  radius: number
  /** Tick of the explosion (-1 = empty). */
  tick: number
}

/** A boulder thrown by a boss (fixed pool on `World.bossRocks`). */
export type BossRock = {
  active: boolean
  x: number
  z: number
  prevX: number
  prevZ: number
  vx: number
  vz: number
  /** Seconds left before the boulder vanishes. */
  life: number
  /** What flies: 0 brute boulder, 1 mage lightning orb (render model, radius, damage). */
  type: number
  radius: number
  damage: number
}

export type Enemy = {
  active: boolean
  /** Monotonic id set on spawn (>= 1). Render: detects slot reuse; collision: pierced zombies. */
  spawnId: number
  x: number
  z: number
  prevX: number
  prevZ: number
  hp: number
  /** Zombie type: index in `enemyKinds` (0 walker, 1 knight, 2 brute, 3 werewolf, 4 mage). */
  kind: number
  /** Hitting the player or a wall this step (render: attack animation). Not gameplay state. */
  attacking: boolean
  /** Knockback velocity (m/s) from a melee hit; decays fast. While strong, the zombie is stunned. */
  kbX: number
  kbZ: number
  /** While the player is hidden: wander target, seconds until a new decision, standing still. */
  wanderX: number
  wanderZ: number
  wanderTimer: number
  /** Hits taken from a Marked target shot (weapon mod): each one adds damage to the next. */
  marks: number
  /** Health at spawn (burn damage is a share of it). */
  maxHp: number
  /** Seconds stunned by a shock arc (SMG mod): does not move or attack. */
  stunTimer: number
  /** Suppressing fire (LMG mod): seconds left walking slower and the share of speed lost. */
  slowTimer: number
  slowShare: number
  /** On a frozen lake: the slide's velocity (m/s); off the ice it is 0. */
  sliding: boolean
  slideX: number
  slideZ: number
  /** Knife bleed: seconds left and share of max HP lost per second. */
  bleedTimer: number
  bleedShare: number
  /** Seconds of fire left (shotgun mods; 0 = not burning) and the share of `maxHp` it burns per second. */
  burnTimer: number
  burnShare: number
  /** Wildfire: sets the zombies touching it on fire. */
  burnSpread: boolean
  /** Dragon's breath: explodes for this much damage if it dies burning (0 = no). */
  burnBlast: number
  idle: boolean
  /** Boss attack in progress (`BOSS_ATTACK_*` in systems/boss.ts; 0 none). */
  attack: number
  /** Seconds since the current boss attack started. */
  attackTimer: number
  /** Whether the impact or rock release of the current boss attack already happened. */
  attackDone: boolean
  /** Seconds until the boss may start another attack. */
  attackCooldown: number
  /** Seconds until the boss may use its ranged attack again (melee only waits `attackCooldown`). */
  rangedCooldown: number
  /** Locked aim/facing unit vector for the current boss attack. */
  aimX: number
  aimZ: number
  /** Bosses: which hits of the current ult already reached it (one bit each). */
  ultMask: number
}

/** One breakable piece of the base (same index as `map.slots`). */
export type Structure = {
  hp: number
  maxHp: number
  /** Door only: open for the player (zombies always collide with an intact door). */
  open: boolean
}

/** A ghost pirate called by the cutlass (fixed pool on `World.ghosts`). Immortal; expires. */
export type Ghost = {
  active: boolean
  x: number
  z: number
  prevX: number
  prevZ: number
  facingX: number
  facingZ: number
  /** Seconds before it vanishes. */
  life: number
  /** Damage of each slash on a boss (the swing that called it); other zombies just die. */
  damage: number
  /** Seconds until the next slash; once it vanished, until it can be called again. */
  cooldown: number
  /** Seconds until the slash in progress hits (0 = none). */
  swingTimer: number
  /** spawnId of the zombie it goes for (0 = none), so the two pick different ones. */
  targetId: number
  /** Slashes so far (render: swing animation). */
  shots: number
}

/** One turret position (same index as `map.turretSlots`). */
/** Dev ally bot (see `data/bots.ts`): roams near the player and shoots zombies. Immortal. */
export type Bot = {
  active: boolean
  x: number
  z: number
  prevX: number
  prevZ: number
  facingX: number
  facingZ: number
  /** Roaming: where it walks to and seconds until it picks a new spot. */
  roamX: number
  roamZ: number
  roamTimer: number
  ammo: number
  reloadTimer: number
  fireCooldown: number
  /** Shots fired (render: fire animation). */
  shots: number
}

export type Turret = {
  active: boolean
  /** Aim yaw (Three.js rotation.y convention: direction = (sin, cos)). */
  yaw: number
  prevYaw: number
  cooldown: number
}

export type RoundPhase = 'active' | 'intermission' | 'failed'

export type RoundState = {
  /** Current round. 0 = not started yet (the round director starts round 1 on the first step). */
  number: number
  phase: RoundPhase
  /** Seconds left in the current phase. */
  timer: number
  /** Zombies in this round, how many already spawned and how many were killed. */
  total: number
  spawned: number
  killed: number
  /** HP of (walker) zombies spawned this round; other kinds scale it. */
  enemyHp: number
  /** Knights (armored zombies) in this round and how many already spawned. */
  knightsTotal: number
  knightsSpawned: number
  /** Bosses in this round and how many already spawned. */
  bossTotal: number
  bossSpawned: number
  /** Which boss kind this round brings (drawn when the round starts). */
  bossKind: number
  /** Seconds between spawns this round. */
  spawnInterval: number
  /** Why the run ended, when phase is 'failed'. */
  failReason: FailReason | null
  /** Bitmask of the map spawn points active this round (bit i = map.spawnPoints[i]). */
  spawnMask: number
  /** Coins paid for the last cleared round (shown in the intermission). */
  lastReward: number
}

export type FailReason = 'timeUp' | 'died' | 'left'

export type World = {
  seed: number
  rng: Rng
  tick: number
  arena: ArenaDef
  map: MapDef
  playerDef: PlayerDef
  /** Equipped weapon (= `loadout[player.slot]`). */
  weapon: WeaponDef
  /** Weapons carried, one per slot: [primary, secondary, melee] (dev `weapon:<id>` swaps one). */
  loadout: WeaponDef[]
  /** Loadout and starting weapon of a run (restored by `resetWorld`). */
  initialLoadout: readonly WeaponDef[]
  initialWeapon: WeaponDef
  enemyDef: EnemyDef
  bruteDef: BruteDef
  werewolfDef: WerewolfDef
  mageDef: MageDef
  spawnDef: SpawnDef
  roundsDef: RoundsDef
  round: RoundState
  player: Player
  /** Fixed-size pools. Never grow; inactive slots are reused. */
  projectiles: Projectile[]
  enemies: Enemy[]
  bossRocks: BossRock[]
  ultShots: UltShot[]
  ultBomb: UltBomb
  ghosts: Ghost[]
  activeProjectiles: number
  activeEnemies: number
  /** Monotonic counter for `Enemy.spawnId`. */
  nextEnemyId: number
  kills: number
  /**
   * Kills per weapon id (every entry in `weaponIds`, initialized to 0). This is the per-weapon
   * XP source for the Arsenal, read directly at run end. Credited in `damageEnemy` to the weapon
   * HELD at the moment of the kill (`loadout[player.slot]`), so a mid-run swap into that slot
   * cannot move earlier kills (provisional: a turret or an in-flight projectile still credits
   * the currently held weapon). Allocated once, zeroed in place by `resetWorld`.
   */
  weaponKills: Record<WeaponId, number>
  /** Seconds until the next spawn. */
  spawnTimer: number
  /** Broad phase of active enemies, rebuilt every step. */
  enemyHash: SpatialHash
  /** Scratch buffer for hash queries (no allocation in the loop). */
  queryBuffer: Int32Array
  /** Second scratch buffer, for queries made while `queryBuffer` is being read (explosions). */
  blastBuffer: Int32Array
  /** Recent explosions (fixed ring, render only) and the next slot to write. */
  blasts: Blast[]
  blastCursor: number
  /** Recent melee slashes (fixed ring, render only) and the next slot to write. */
  slashes: Slash[]
  slashCursor: number
  /** Debug only (god mode): the player takes no damage. */
  debugGod: boolean
  /** Debug only: the round and intermission clocks stop (infinite time to test). */
  debugFreezeTime: boolean
  /** Debug only: the player's guns never spend ammo nor reload. */
  debugAmmo: boolean
  /** Dev ally bots (fixed pool of `MAX_BOTS`, the first `botCount` active; `bots:N`). */
  bots: Bot[]
  botCount: number
  economyDef: EconomyDef
  /** In-run coins (shop currency). */
  coins: number
  /** Gems dropped by zombies this run (pickaxe); they join the crate when it ends. */
  gems: number
  /** Carried shop items (potions), by item id. */
  inventory: Record<string, number>
  /** Weapon upgrade levels bought in the shop: weaponId -> upgradeId -> level. */
  weaponLevels: Record<string, Record<string, number>>
  baseDef: BaseDef
  turretDef: TurretDef
  /** Base pieces (walls/doors), one per `map.slots` entry. */
  structures: Structure[]
  /** Tier (1..4) of each base side, indexed like `SIDES` (n, e, s, w). */
  sideTier: number[]
  turrets: Turret[]
  /** Hiding spots, one byte per cell of `map.hideGrid` (empty when the map has none). */
  hideCells: Uint8Array
  /** Zombie navigation (flow field toward the player). */
  nav: NavGrid
  /** Mystery Box keys: each boss drops one (`BOSS_KEY_DROP`); DEV starts with `DEV_KEYS`. */
  keys: number
  /** Day (UTC index) the run was started on: picks the daily box pool. */
  boxDay: number
  /** The 10 weapons the box can give in this run (`dailyBoxPool(boxDay)`). */
  boxPool: BoxEntry[]
  /** Box roll: `timer` > 0 while the roulette spins; `prize` is decided when it opens. */
  box: BoxState
  /** Rarity of the weapon in each loadout slot (color only for now). */
  slotRarity: Rarity[]
  /**
   * Deck cards of the run (equipped in the Arsenal, at most `DECK_SIZE`, unique). Fixed for the
   * whole run: nothing in the simulation changes it, so `resetWorld` keeps it and the run start
   * sets it with `setDeck` (like `setBoxDay`). Read by `systems/weaponStats.ts` and spawn.
   */
  deck: readonly CardDef[]
  /**
   * Selected character of the run (fixed for the whole run, so `resetWorld` keeps it and the run
   * start sets it with `setCharacter`, like `setDeck`). Null in tests and older replay logs (no
   * character special bonus).
   */
  character: CharacterDef | null
  /**
   * Difficulty of the run (picks `roundsDef`, see `setDifficulty`). Fixed for the run like the
   * character. Null in tests and older replay logs (today's `rounds`).
   */
  difficulty: DifficultyId | null
  /**
   * Weapon mods equipped per weapon id (MODIFICAR). Fixed for the run like the deck: the run
   * start sets it with `setWeaponMods` and `resetWorld` applies it to the loadout weapons
   * (`moddedWeapon`). A Mystery Box weapon comes without mods.
   */
  weaponMods: Partial<Record<WeaponId, readonly ModId[]>>
  /**
   * Dragon's breath: zombies that died burning and still have to explode (x, z, damage), in a
   * fixed pool (`MAX_BURSTS`); `burstCount` are pending. Drained by `systems/burn.ts`.
   */
  bursts: { x: number; z: number; damage: number; radius: number }[]
  /** Burning trails: railgun, fire wave, burning barrel (ring of `MAX_TRAILS`): segment, seconds left
   * (0 = off) and how bright it is drawn (1 = railgun; render only). */
  trails: { x0: number; z0: number; x1: number; z1: number; timer: number; glow: number }[]
  trailCursor: number
  burstCount: number
  /** Shock arcs and diamond fragments (`shard`) for the render (ring of `MAX_ARCS`, newest at `arcCursor - 1`). */
  arcs: { x0: number; z0: number; x1: number; z1: number; tick: number; shard: boolean }[]
  arcCursor: number
}

/** Pending death explosions kept at most (more in the same step are dropped). */
export const MAX_BURSTS = 64
export const MAX_ARCS = 32
export const MAX_TRAILS = 16

export type BoxState = {
  timer: number
  prize: BoxEntry | null
  /** Boxes opened this run (the render starts the roulette when it changes). */
  opened: number
  /** Round whose intermission already had its opening (one per intermission; 0 = none yet). */
  openedRound: number
  /** DEV (`boxFree` dev command): no one-per-intermission limit. */
  free: boolean
}

export type WorldOptions = {
  seed?: number
  arena?: ArenaDef
  /** Map (spawn points, size). The arena size comes from it unless `arena` is given. */
  map?: MapDef
  playerDef?: PlayerDef
  /** Weapon the run starts with (goes in its loadout slot). Default: `startingWeapon`. */
  weapon?: WeaponDef
  /** [primary, secondary, melee]. Default: `defaultLoadout`. */
  loadout?: readonly WeaponDef[]
  enemyDef?: EnemyDef
  bruteDef?: BruteDef
  werewolfDef?: WerewolfDef
  mageDef?: MageDef
  spawnDef?: SpawnDef
  roundsDef?: RoundsDef
  economyDef?: EconomyDef
  baseDef?: BaseDef
  turretDef?: TurretDef
  /** Day index (UTC) for the daily box pool. Default 0. */
  boxDay?: number
  /** Deck cards of the run. Default: none. */
  deck?: readonly CardDef[]
  /** Selected character of the run. Default: null (no special bonus). */
  character?: CharacterDef | null
  /** Difficulty of the run (its round rules). Default: null (today's `rounds`). */
  difficulty?: DifficultyId | null
  /** Weapon mods per weapon id. Default: none. */
  mods?: Partial<Record<WeaponId, readonly ModId[]>>
}

function initialRound(): RoundState {
  return {
    number: 0,
    phase: 'active',
    timer: 0,
    total: 0,
    spawned: 0,
    killed: 0,
    enemyHp: 0,
    knightsTotal: 0,
    knightsSpawned: 0,
    bossTotal: 0,
    bossSpawned: 0,
    bossKind: KIND_BRUTE,
    spawnInterval: 0,
    failReason: null,
    lastReward: 0,
    spawnMask: 0,
  }
}

/** Loadout with `weapon` put in its slot. */
function makeLoadout(loadout: readonly WeaponDef[], weapon: WeaponDef): WeaponDef[] {
  const out = loadout.slice(0, SLOT_COUNT)
  out[slotOf(weapon)] = weapon
  return out
}

function initialPlayer(
  def: PlayerDef,
  map: MapDef,
  weapon: WeaponDef,
  loadout: readonly WeaponDef[],
): Player {
  const x = map.playerStart?.x ?? 0
  const z = map.playerStart?.z ?? 0
  return {
    x,
    z,
    prevX: x,
    prevZ: z,
    facingX: 0,
    facingZ: -1,
    fireCooldown: 0,
    autoFire: true,
    ammo: weapon.magSize,
    slot: slotOf(weapon),
    slotAmmo: loadout.map((w) => w.magSize),
    swapTimer: 0,
    reloadTimer: 0,
    reloadTime: 0,
    shots: 0,
    frenzy: 0,
    frenzyTimer: 0,
    frenzyKills: 0,
    stormKills: 0,
    stormTimer: 0,
    spin: 0,
    spinTimer: 0,
    barrelTrail: -1,
    barrelTimer: 0,
    swingTimer: 0,
    swingHits: 0,
    swingX: 0,
    swingZ: -1,
    ultCharge: 0,
    ultSeenKills: 0,
    ultActive: false,
    ultAiming: false,
    ultTime: 0,
    ultShotsFired: 0,
    ultUses: 0,
    ultDirX: 0,
    ultDirZ: -1,
    ultX: x,
    ultZ: z,
    sliding: false,
    slideX: 0,
    slideZ: 0,
    hp: def.maxHp,
    maxHp: def.maxHp,
    rageTimer: 0,
    shield: def.maxShield,
    hurtTimer: 0,
    sinceHurt: 0,
    speedBoostTimer: 0,
    speedBoostMultiplier: 1,
    damageBoostTimer: 0,
    damageBoostMultiplier: 1,
    hidden: false,
    exposed: false,
  }
}

/** Empties a projectile slot (all fields, so a reused slot never keeps old values). */
export function clearProjectile(p: Projectile): void {
  p.active = false
  p.x = p.z = p.prevX = p.prevZ = p.vx = p.vz = p.life = p.damage = 0
  p.radius = 0
  p.pierceLeft = 0
  p.pierceArmor = false
  p.blastRadius = p.blastDamage = 0
  p.markPerHit = p.markMax = 0
  p.knockback = 0
  p.burnTime = p.burnShare = p.burnBlast = 0
  p.burnSpread = false
  p.slowShare = 0
  p.tracer = false
  p.bounceLeft = 0
  p.shock = false
  p.hpShare = p.killBlast = 0
  p.crit = false
  p.critChain = p.executeBelow = 0
  p.weapon = -1
  p.hit0 = p.hit1 = p.hit2 = p.hit3 = 0
}

/** Puts out a zombie's fire. */
export function clearBurn(e: Enemy): void {
  e.burnTimer = e.burnShare = e.burnBlast = 0
  e.burnSpread = false
}

/** Empties a boss rock slot so a reused slot never keeps stale velocity or position. */
export function clearBossRock(r: BossRock): void {
  r.active = false
  r.x = r.z = r.prevX = r.prevZ = r.vx = r.vz = r.life = 0
  r.type = 0
  r.radius = 0
  r.damage = 0
}

function clearUltShot(s: UltShot): void {
  s.active = s.card = false
  s.x = s.z = s.prevX = s.prevZ = s.vx = s.vz = s.life = 0
  s.targetId = s.targetX = s.targetZ = s.bit = s.hitsLeft = 0
}

const makeUltBomb = (): UltBomb => ({ active: false, time: 0, fromX: 0, fromZ: 0, x: 0, z: 0 })

/** Puts every base piece back at tier 1, full life; removes turrets. */
function resetBase(world: World): void {
  const hp = tierDef(1).hp
  for (const s of world.structures) {
    s.hp = hp
    s.maxHp = hp
    s.open = false
  }
  world.sideTier.fill(1)
  for (const t of world.turrets) {
    t.active = false
    t.yaw = t.prevYaw = 0
    t.cooldown = 0
  }
  world.nav.dirty = true
}

/**
 * Restarts the run in place (same pools, same definitions). Used by "play again".
 * Not for the game loop: it allocates a little.
 */
export function resetWorld(world: World, seed: number = world.seed): void {
  world.seed = seed
  world.rng = createRng(seed)
  world.tick = 0
  world.round = initialRound()
  world.loadout = modLoadout(world.initialLoadout, world.weaponMods)
  world.weapon = world.loadout[slotOf(world.initialWeapon)] ?? world.initialWeapon
  world.player = initialPlayer(world.playerDef, world.map, world.weapon, world.loadout)
  for (const p of world.projectiles) clearProjectile(p)
  world.burstCount = 0
  world.arcCursor = 0
  world.trailCursor = 0
  for (const t of world.trails) t.timer = 0
  for (const a of world.arcs) a.tick = -1000
  for (const r of world.bossRocks) clearBossRock(r)
  for (const s of world.ultShots) clearUltShot(s)
  Object.assign(world.ultBomb, makeUltBomb())
  for (const g of world.ghosts) Object.assign(g, makeGhost())
  for (const b of world.blasts) b.tick = -1
  world.blastCursor = 0
  for (const s of world.slashes) s.tick = -1
  world.slashCursor = 0
  for (const e of world.enemies) {
    e.active = false
    e.spawnId = 0
    e.x = e.z = e.prevX = e.prevZ = e.hp = 0
    e.wanderX = e.wanderZ = e.wanderTimer = 0
    e.marks = 0
    clearBurn(e)
    e.maxHp = 0
    e.stunTimer = 0
    e.slowTimer = e.slowShare = 0
    e.sliding = false
    e.slideX = e.slideZ = 0
    e.bleedTimer = e.bleedShare = 0
    e.idle = false
    e.kind = 0
    e.attacking = false
    e.kbX = e.kbZ = 0
    e.attack = 0
    e.attackTimer = 0
    e.attackDone = false
    e.attackCooldown = 0
    e.rangedCooldown = 0
    e.aimX = e.aimZ = 0
    e.ultMask = 0
  }
  world.activeProjectiles = 0
  world.activeEnemies = 0
  world.nextEnemyId = 0
  world.kills = 0
  for (const id of weaponIds) world.weaponKills[id] = 0
  world.spawnTimer = 0
  world.enemyHash.clear()
  world.coins = 0
  world.gems = 0
  world.inventory = {}
  world.weaponLevels = {}
  // Dev state too: a new run must replay from its own log alone.
  world.debugGod = false
  world.debugFreezeTime = false
  world.debugAmmo = false
  // Bots are dev state: the game sends `bots:N` again at each run start (logged at tick 0).
  world.botCount = 0
  for (const b of world.bots) Object.assign(b, makeBot())
  world.keys = 0
  world.box = initialBox()
  world.slotRarity = world.loadout.map((): Rarity => 'common')
  resetBase(world)
}

function makeGhost(): Ghost {
  return {
    active: false,
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    facingX: 0,
    facingZ: 1,
    life: 0,
    damage: 0,
    cooldown: 0,
    swingTimer: 0,
    targetId: 0,
    shots: 0,
  }
}

function makeBot(): Bot {
  return {
    active: false,
    x: 0,
    z: 0,
    prevX: 0,
    prevZ: 0,
    facingX: 0,
    facingZ: 1,
    roamX: 0,
    roamZ: 0,
    roamTimer: 0,
    ammo: 0,
    reloadTimer: 0,
    fireCooldown: 0,
    shots: 0,
  }
}

/** Day of the run (daily Mystery Box pool). Call before `resetWorld` or at the run start. */
export function setBoxDay(world: World, day: number): void {
  if (world.boxDay === day && world.boxPool.length > 0) return
  world.boxDay = day
  world.boxPool = dailyBoxPool(day)
}

/**
 * Loadout of the run, [primary, secondary, melee] (Arsenal). Call before `resetWorld`, like
 * `setBoxDay`: it only sets `initialLoadout`, and the next `resetWorld` applies it.
 *
 * It does NOT touch the live `world.loadout`: swapping weapons mid-run would leave
 * `weapon`, `player.slot`, `player.slotAmmo` and `slotRarity` describing the old loadout.
 * `resetWorld` rebuilds all of them together, so the run start (`setInitialLoadout` +
 * `resetWorld`) gets the same state `createWorld({ loadout })` builds, which is what a
 * replay uses. The starting weapon is put in its slot, as `createWorld` does.
 */
export function setInitialLoadout(world: World, loadout: readonly WeaponDef[]): void {
  world.initialLoadout = makeLoadout(loadout, world.initialWeapon)
}

/**
 * Deck of the run (Arsenal cards). Call at the run start, before `resetWorld`, like
 * `setBoxDay`. Duplicates are dropped and the list is cut at `DECK_SIZE`, as `createWorld` does.
 */
export function setDeck(world: World, deck: readonly CardDef[]): void {
  world.deck = makeDeck(deck)
}

/**
 * Character of the run (Personagens screen). Call at the run start, before `resetWorld`, like
 * `setDeck`. Fixed for the run; `resetWorld` keeps it.
 */
export function setCharacter(world: World, def: CharacterDef | null): void {
  world.character = def
}

/**
 * Sets the run's difficulty and its round rules (`data/difficulty.ts`). Fixed for the run like
 * `setCharacter`; call before `resetWorld`. Null = today's `rounds` (tests, older logs).
 */
export function setDifficulty(world: World, id: DifficultyId | null): void {
  world.difficulty = id
  world.roundsDef = roundsFor(id)
}

/**
 * Weapon mods of the run (MODIFICAR). Call at the run start, before `resetWorld`, like `setDeck`:
 * the next `resetWorld` applies them to the loadout.
 */
export function setWeaponMods(
  world: World,
  mods: Partial<Record<WeaponId, readonly ModId[]>>,
): void {
  world.weaponMods = mods
}

/** The loadout with each weapon's equipped mods applied (`moddedWeapon`). */
function modLoadout(
  loadout: readonly WeaponDef[],
  mods: Partial<Record<WeaponId, readonly ModId[]>>,
): WeaponDef[] {
  return loadout.map((w) => moddedWeapon(w, mods[w.id] ?? []))
}

function makeDeck(deck: readonly CardDef[]): CardDef[] {
  const out: CardDef[] = []
  for (const c of deck) {
    if (out.length >= DECK_SIZE) break
    if (!out.includes(c)) out.push(c)
  }
  return out
}

function createWeaponKills(): Record<WeaponId, number> {
  const kills = {} as Record<WeaponId, number>
  for (const id of weaponIds) kills[id] = 0
  return kills
}

function initialBox(): BoxState {
  return { timer: 0, prize: null, opened: 0, openedRound: 0, free: false }
}

export function createWorld(options: WorldOptions = {}): World {
  const seed = options.seed ?? 1
  const map = options.map ?? testArena
  const arena = options.arena ?? { ...defaultArena, halfSize: map.halfSize }

  const projectiles: Projectile[] = []
  for (let i = 0; i < arena.maxProjectiles; i++) {
    const p = {} as Projectile
    clearProjectile(p)
    projectiles.push(p)
  }
  const initialWeapon = options.weapon ?? startingWeapon
  const initialLoadout = makeLoadout(options.loadout ?? defaultLoadout, initialWeapon)
  const weaponMods = options.mods ?? {}
  const loadout = modLoadout(initialLoadout, weaponMods)
  const weapon = loadout[slotOf(initialWeapon)] ?? initialWeapon
  const enemies: Enemy[] = []
  for (let i = 0; i < arena.maxEnemies; i++) {
    enemies.push({
      active: false,
      spawnId: 0,
      x: 0,
      z: 0,
      prevX: 0,
      prevZ: 0,
      hp: 0,
      kind: 0,
      attacking: false,
      kbX: 0,
      kbZ: 0,
      wanderX: 0,
      wanderZ: 0,
      wanderTimer: 0,
      marks: 0,
      maxHp: 0,
      stunTimer: 0,
      slowTimer: 0,
      slowShare: 0,
      sliding: false,
      slideX: 0,
      slideZ: 0,
      bleedTimer: 0,
      bleedShare: 0,
      burnTimer: 0,
      burnShare: 0,
      burnSpread: false,
      burnBlast: 0,
      idle: false,
      attack: 0,
      attackTimer: 0,
      attackDone: false,
      attackCooldown: 0,
      rangedCooldown: 0,
      aimX: 0,
      aimZ: 0,
      ultMask: 0,
    })
  }
  const bossRocks: BossRock[] = []
  for (let i = 0; i < MAX_BOSS_ROCKS; i++) {
    const r = {} as BossRock
    clearBossRock(r)
    bossRocks.push(r)
  }
  const ultShots = Array.from({ length: MAX_ULT_SHOTS }, () => {
    const s = {} as UltShot
    clearUltShot(s)
    return s
  })
  const enemyDef = options.enemyDef ?? walker

  const world: World = {
    seed,
    rng: createRng(seed),
    tick: 0,
    arena,
    map,
    playerDef: options.playerDef ?? defaultPlayer,
    weapon,
    loadout,
    initialLoadout,
    initialWeapon,
    enemyDef,
    bruteDef: options.bruteDef ?? defaultBrute,
    werewolfDef: options.werewolfDef ?? defaultWerewolf,
    mageDef: options.mageDef ?? defaultMage,
    spawnDef: options.spawnDef ?? defaultSpawn,
    roundsDef: options.roundsDef ?? roundsFor(options.difficulty ?? null),
    round: initialRound(),
    player: initialPlayer(options.playerDef ?? defaultPlayer, map, weapon, loadout),
    projectiles,
    enemies,
    bossRocks,
    ultShots,
    ultBomb: makeUltBomb(),
    ghosts: Array.from({ length: CREW_MAX }, () => makeGhost()),
    activeProjectiles: 0,
    activeEnemies: 0,
    nextEnemyId: 0,
    kills: 0,
    weaponKills: createWeaponKills(),
    spawnTimer: 0,
    enemyHash: createSpatialHash(arena.halfSize, HASH_CELL_SIZE, arena.maxEnemies),
    queryBuffer: new Int32Array(arena.maxEnemies),
    blastBuffer: new Int32Array(arena.maxEnemies),
    blasts: Array.from({ length: BLAST_RING }, () => ({ x: 0, z: 0, radius: 0, tick: -1 })),
    blastCursor: 0,
    slashes: Array.from({ length: SLASH_RING }, () => ({
      x: 0,
      z: 0,
      dirX: 0,
      dirZ: 0,
      range: 0,
      arcDeg: 0,
      tick: -1,
    })),
    slashCursor: 0,
    debugGod: false,
    debugFreezeTime: false,
    debugAmmo: false,
    bots: Array.from({ length: MAX_BOTS }, (): Bot => makeBot()),
    botCount: 0,
    economyDef: options.economyDef ?? defaultEconomy,
    coins: 0,
    gems: 0,
    inventory: {},
    weaponLevels: {},
    baseDef: options.baseDef ?? defaultBase,
    turretDef: options.turretDef ?? defaultTurret,
    structures: (map.slots ?? []).map(() => ({ hp: 0, maxHp: 0, open: false })),
    sideTier: [1, 1, 1, 1],
    turrets: (map.turretSlots ?? []).map(() => ({
      active: false,
      yaw: 0,
      prevYaw: 0,
      cooldown: 0,
    })),
    hideCells: map.hideGrid ? decodeHideGrid(map.hideGrid) : new Uint8Array(0),
    nav: createNavGrid(map, arena.halfSize, enemyDef.radius),
    keys: 0,
    boxDay: options.boxDay ?? 0,
    boxPool: dailyBoxPool(options.boxDay ?? 0),
    box: initialBox(),
    slotRarity: loadout.map((): Rarity => 'common'),
    deck: makeDeck(options.deck ?? []),
    character: options.character ?? null,
    difficulty: options.difficulty ?? null,
    weaponMods,
    bursts: Array.from({ length: MAX_BURSTS }, () => ({ x: 0, z: 0, damage: 0, radius: 0 })),
    trails: Array.from({ length: MAX_TRAILS }, () => ({
      x0: 0,
      z0: 0,
      x1: 0,
      z1: 0,
      timer: 0,
      glow: 1,
    })),
    trailCursor: 0,
    burstCount: 0,
    arcs: Array.from({ length: MAX_ARCS }, () => ({
      x0: 0,
      z0: 0,
      x1: 0,
      z1: 0,
      tick: -1000,
      shard: false,
    })),
    arcCursor: 0,
  }
  resetBase(world)
  return world
}
