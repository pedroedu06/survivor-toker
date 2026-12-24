import type { CharacterModel } from './characters'
import type { WeaponId } from './weapons'

/**
 * Lobby scene numbers (see "Lobby" in DESIGN.md). [provisional] All tunable here.
 *
 * The platform is derived from the MEASURED character (bounding box of the loaded Trooper),
 * never a fixed size: diameter = width × diameterPerWidth, height = height × heightPerHeight,
 * the dark outer rim takes `rimFraction` of the radius.
 */
export const LOBBY_PLATFORM = {
  diameterPerWidth: 1.5,
  heightPerHeight: 0.1,
  rimFraction: 0.2,
  /** Top of the rim is this much narrower than its base (bevel), as a fraction of the radius. */
  bevelFraction: 0.06,
  /** Grounded blob + per-boot contact shadow: radius (× character width) and opacity. */
  shadowRadius: 0.62,
  shadowOpacity: 0.72,
  rimColor: 0x4a5059,
  discColor: 0x7c838d,
}

export const LOBBY_CAMERA = {
  fov: 30,
  /** Eye height and look-at height, as a fraction of the character height. */
  eyeHeight: 1.15,
  lookHeight: 0.5,
  /** Character + platform height on screen, as a fraction of the free area's height. */
  fill: 0.62,
  /** Character turned toward the camera by this much (rad): 3/4 view. */
  yaw: -0.5,
}

export type LobbyAnimation = {
  /** Weapon in the hand socket (clips may scale the socket to hide it: holstered, sheathed). */
  weapon: WeaponId
  loop: string
  fallbackLoop: string
  oneShots: readonly string[]
}

/**
 * Lobby animations made for each model (see agents/MODELS.md): `lobby_idle` in a loop and, every
 * 6-10 s, one of the one-shots, then back to the loop. `fallbackLoop` is used if a model has no
 * lobby clips.
 */
export const LOBBY_ANIMATIONS: Record<CharacterModel, LobbyAnimation> = {
  trooper: {
    weapon: 'assault_rifle',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_rifle_up', 'lobby_scan'],
  },
  ninja: {
    weapon: 'katana',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_katana'],
  },
  cowboy: {
    weapon: 'revolver',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_revolver'],
  },
  pirate: {
    weapon: 'cutlass',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_threaten', 'lobby_arrr'],
  },
  mystic: {
    // Unarmed in the lobby: her clips hide the socket.
    weapon: 'pistol',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_tarot'],
  },
  miner: {
    // Empty-handed in the lobby (his clips hide the socket; the pickaxe is on his back); the
    // one-shot takes a stick of dynamite from his belt.
    weapon: 'pistol',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_dynamite'],
  },
  rambo: {
    // The one-shot plays with the gun's own `m60_lobby_belt` (feed cover and ammo belt).
    weapon: 'm60',
    loop: 'lobby_idle',
    fallbackLoop: 'idle',
    oneShots: ['lobby_belt'],
  },
}

/** Seconds between the one-shots, random in this range. */
export const LOBBY_ONE_SHOT = { min: 6, max: 10 }
