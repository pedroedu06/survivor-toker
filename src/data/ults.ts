/**
 * Ultimates (user 2026-12-21): each character's active special, unlocked by kills.
 * The timing comes from the character's own clip: `frames` are frames of that clip (24 fps, see
 * agents/MODELS.md) and `speed` plays it faster, so the sim and the animation always agree.
 */
import type { WeaponId } from './weapons'

/** Zombies to kill before the ult button shows up (user 2026-12-24: 50, it was 40; same for everyone). */
export const ULT_KILLS = 50
const CLIP_FPS = 24
/** Bullets and cards in flight at the same time (fixed pool on `World.ultShots`). */
export const MAX_ULT_SHOTS = 12

type UltBase = {
  /** Character clip, without the model prefix (`Ninja_dash_katana` -> `dash_katana`). */
  clip: string
  /** Clip length in frames and how much faster it plays. */
  clipFrames: number
  speed: number
  /** Weapon shown in the hand meanwhile, whatever is equipped (null = the clip hides it). */
  weapon: WeaponId | null
  /** Takes no damage while it lasts. */
  immortal: boolean
  /** Share of a boss's max HP taken by each hit (every other zombie dies). */
  bossShare: number
  /** The game runs at this speed while it lasts (presentation only; 1 = normal). */
  timeScale: number
}

/** Ryu: dashes through the horde. */
export type DashUlt = UltBase & {
  kind: 'dash'
  startFrame: number
  endFrame: number
  distance: number
  /** Goes for the nearest zombie up to this far. */
  aimRange: number
  /** Kills this far around the path. */
  radius: number
}

/** John: homing bullets that go through everything. */
export type BulletsUlt = UltBase & {
  kind: 'bullets'
  frames: readonly number[]
  range: number
  shotSpeed: number
  /** Seconds a bullet keeps flying after its target is hit. */
  pierceTime: number
}

/** Misty: cards that fly to the zombies around and explode. */
export type CardsUlt = UltBase & {
  kind: 'cards'
  frames: readonly number[]
  range: number
  shotSpeed: number
  /** With no zombie to aim at, the cards open in a ring at this distance. */
  fanDistance: number
  blastRadius: number
}

/** Jack: spins with the cutlass, each turn killing everything around him. */
export type SpinUlt = UltBase & {
  kind: 'spin'
  /** One hit per turn, on these frames. */
  frames: readonly number[]
  radius: number
}

/** Bombernite: aims, then throws the giant dynamite bundle where the circle is. */
export type BombUlt = UltBase & {
  kind: 'bomb'
  /** Looping clip while he aims (`clip` is the throw). */
  aimClip: string
  aimFrames: number
  /** The bundle leaves the hands on this frame of the throw. */
  releaseFrame: number
  /** Farthest throw (m). */
  range: number
  /** Seconds in the air and on the ground before it blows up. */
  flyTime: number
  fuseTime: number
  /** Kills this far around it. */
  radius: number
}

/** Ryan: a burst of big rifle bullets wherever the player aims. */
export type BurstUlt = UltBase & {
  kind: 'burst'
  /** One bullet on each of these frames. */
  frames: readonly number[]
  shotSpeed: number
  /** Seconds a bullet flies. */
  shotLife: number
  shotRadius: number
  /** Zombies a bullet goes through before it is gone. */
  hits: number
}

/**
 * The gunner (user 2026-12-24): powers up and then fights as usual, stronger, for a long while. The
 * clip is only the start; the boost has its own clock (`Player.rageTimer`).
 */
export type RageUlt = UltBase & {
  kind: 'rage'
  /** The boost starts on this frame of the clip. */
  startFrame: number
  /** Seconds the boost lasts. */
  duration: number
  /** Health while it lasts (he starts it with all of it). */
  maxHp: number
  speedMul: number
  damageMul: number
  /** Every gun reloads in at most this long (s). */
  reloadTime: number
  /** Red aura: how far it reaches (m), drawn on the ground. */
  auraRadius: number
  /**
   * Share of max HP a zombie inside the aura loses per second (0 = the aura is only for show), and
   * the same for a boss. [open] The user is still deciding whether the aura hurts.
   */
  auraShare: number
  auraBossShare: number
}

export type UltDef = DashUlt | BulletsUlt | CardsUlt | SpinUlt | BombUlt | BurstUlt | RageUlt

export const dashUlt: DashUlt = {
  kind: 'dash',
  clip: 'dash_katana',
  clipFrames: 65,
  speed: 1.6,
  weapon: 'katana',
  immortal: true,
  bossShare: 0.25,
  timeScale: 1,
  startFrame: 15,
  endFrame: 51,
  distance: 8,
  aimRange: 14,
  radius: 1.5,
}

export const bulletsUlt: BulletsUlt = {
  kind: 'bullets',
  clip: 'fan_revolver',
  clipFrames: 56,
  speed: 1.5,
  weapon: 'revolver',
  immortal: false,
  bossShare: 0.05,
  timeScale: 0.45,
  frames: [8, 13, 18, 23, 28, 33],
  range: 16,
  shotSpeed: 26,
  pierceTime: 0.5,
}

export const cardsUlt: CardsUlt = {
  kind: 'cards',
  clip: 'tarot_barrage',
  clipFrames: 96,
  speed: 1.3,
  weapon: null,
  immortal: true,
  bossShare: 0.035,
  timeScale: 1,
  frames: [26, 32, 38, 44, 50, 56, 62, 68],
  range: 7,
  shotSpeed: 14,
  fanDistance: 4,
  blastRadius: 2.5,
}

export const spinUlt: SpinUlt = {
  kind: 'spin',
  clip: 'cutlass_spin',
  clipFrames: 48,
  speed: 1.5,
  weapon: 'cutlass',
  immortal: true,
  bossShare: 0.08,
  timeScale: 1,
  frames: [18, 28, 38],
  radius: 3.5,
}

export const bombUlt: BombUlt = {
  kind: 'bomb',
  clip: 'throw_bundle',
  clipFrames: 40,
  speed: 1.5,
  weapon: null,
  immortal: false,
  bossShare: 0.25,
  timeScale: 1,
  aimClip: 'aim_bundle',
  aimFrames: 48,
  releaseFrame: 17,
  range: 6,
  flyTime: 0.5,
  fuseTime: 0.25,
  radius: 3.5,
}

export const burstUlt: BurstUlt = {
  kind: 'burst',
  clip: 'rifle_burst',
  clipFrames: 84,
  speed: 1,
  weapon: 'assault_rifle',
  immortal: false,
  bossShare: 0.0125,
  timeScale: 1,
  frames: [16, 19, 22, 25, 28, 31, 34, 37, 40, 43, 46, 49, 52, 55, 58, 61, 64, 67, 70, 73],
  shotSpeed: 28,
  shotLife: 0.9,
  shotRadius: 0.2,
  hits: 2,
}

export const rageUlt: RageUlt = {
  kind: 'rage',
  clip: 'power_up',
  clipFrames: 40,
  speed: 1,
  weapon: null,
  immortal: true, // only during the clip
  bossShare: 0,
  timeScale: 1,
  startFrame: 16,
  duration: 45,
  maxHp: 300,
  speedMul: 1.4,
  damageMul: 3,
  reloadTime: 1.2,
  auraRadius: 2.2,
  auraShare: 0.5,
  auraBossShare: 0.005,
}

/** Seconds from the start of the ult to a frame of its clip. */
export const ultFrameTime = (def: UltDef, frame: number): number => frame / CLIP_FPS / def.speed

/** Seconds from the throw command to the bundle leaving the hands, and to the explosion. */
export const bombReleaseTime = (def: BombUlt): number => ultFrameTime(def, def.releaseFrame)
export const bombBoomTime = (def: BombUlt): number =>
  bombReleaseTime(def) + def.flyTime + def.fuseTime

/** How long the ult lasts (s). */
export const ultDuration = (def: UltDef): number => ultFrameTime(def, def.clipFrames)
