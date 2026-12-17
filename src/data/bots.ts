import type { CharacterId } from './characters'
import { assaultRifle, shotgun, smg, type WeaponDef } from './weapons'

/**
 * [provisional] Dev ally bots (DESIGN.md "Difficulty"): stand-ins for co-op players to balance
 * the difficulties. Immortal, zombies ignore them; they follow the player and shoot.
 */
/** A squad is 4 players: the player plus up to 3 bots. */
export const MAX_BOTS = 3

export type BotDef = {
  /** Look (an existing character skin). */
  skin: CharacterId
  /** Fixed weapon, base stats (no cards, no levels). */
  weapon: WeaponDef
  /** Side of the player it first appears on, in radians. */
  angle: number
}

export const botDefs: readonly BotDef[] = [
  { skin: 'soldier', weapon: assaultRifle, angle: Math.PI * 0.75 },
  { skin: 'ninja', weapon: shotgun, angle: -Math.PI * 0.75 },
  { skin: 'cowboy', weapon: smg, angle: 0 },
]

/** Distance (m) from the player where a bot appears. */
export const BOT_FORMATION_RADIUS = 2.5
/** Bots roam on their own: each picks a random spot up to this far (m) from the player... */
export const BOT_ROAM_RADIUS = 10
/** ...and a new one every this many seconds (random in the range) or when it gets there. */
export const BOT_ROAM_TIME: readonly [number, number] = [3, 6]
/** Walking speed, share of the player's. */
export const BOT_SPEED_SHARE = 0.8
/** Farther than this (m) from the player, a bot reappears next to them (stuck behind a wall). */
export const BOT_TELEPORT_DISTANCE = 20
/** Regular zombies closer to a bot than to the player, and within this (m), go for the bot. */
export const BOT_AGGRO_RANGE = 8
/** Each bot adds this share of zombies to a round (full squad, 3 bots = 2.5x). */
export const ZOMBIES_PER_BOT = 0.5
