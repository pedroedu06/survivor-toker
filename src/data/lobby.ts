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

/**
 * Lobby animations made for it in the Trooper template (see agents/MODELS.md): the rifle in the
 * hand, `lobby_idle` in a loop and, every 6-10 s, one of the one-shots, then back to the loop.
 * `fallbackLoop` is used if a model has no lobby clips.
 */
export const LOBBY_ANIMATION = {
  weapon: 'assault_rifle',
  loop: 'lobby_idle',
  fallbackLoop: 'idle',
  oneShots: ['lobby_rifle_up', 'lobby_scan'],
} as const

/** Seconds between the one-shots, random in this range. */
export const LOBBY_ONE_SHOT = { min: 6, max: 10 }
