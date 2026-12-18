import type { SkyLook } from './dayNight'

/**
 * [provisional] Rain (see "Weather" in DESIGN.md). Only on boss rounds (every 10), each with
 * `chance` of rain, rolled from the run seed and the round number (pure, no RNG draw). Rain is
 * when the Mage boss will come; visual only for now.
 */
export const RAIN = {
  chance: 0.2,
  /** Seconds the rain takes to start / stop (look and drops fade together). */
  fadeSeconds: 2.5,
  /** Drops in the box around the player, box half size (m) and top height (m). */
  drops: 700,
  halfSize: 16,
  height: 14,
  /** Fall speed (m/s), small sideways drift (m/s) and streak length (m). */
  speed: 24,
  drift: 2.5,
  length: 0.7,
  color: 0xcfe0ff,
  opacity: 0.45,
}

/**
 * [provisional] Snow map: the same particles fall as snow (slow short white flakes). A light
 * snowfall is always on (`light`); the boss-round "rain" becomes a heavy snowfall.
 */
export const SNOWFALL = {
  speed: 2.4,
  drift: 0.9,
  length: 0.08,
  color: 0xffffff,
  opacity: 0.9,
  /** Flakes always shown on the snow map (fraction of the full snowfall). */
  light: 0.35,
}

/** Rainy day: overcast gray sky, weak sun. */
export const RAIN_DAY: SkyLook = {
  sky: 0x8d969e,
  sun: 0xd9dde2,
  sunIntensity: 0.9,
  hemiSky: 0xb4bcc4,
  hemiGround: 0x56704a,
  hemiIntensity: 1.05,
  playerLight: 0,
}

/** Rainy night: the normal night, only a little darker. */
export const RAIN_NIGHT: SkyLook = {
  sky: 0x0a1128,
  sun: 0x8ea3e0,
  sunIntensity: 0.45,
  hemiSky: 0x313f66,
  hemiGround: 0x172117,
  hemiIntensity: 0.62,
  playerLight: 6,
}
