/**
 * Day and night (see "Day and night" in DESIGN.md): 10 rounds of day, 10 of night, switching
 * when a round ends. Visual only for now. [provisional] colors and intensities.
 */
export const DAY_NIGHT_ROUNDS = 10

/** [provisional] Seconds the dusk / dawn takes (fast, at the start of the intermission). */
export const TRANSITION_SECONDS = 3

export type SkyLook = {
  /** Sky (background) and fog color. */
  sky: number
  /** Sun (by day) / moon (by night) color and intensity. */
  sun: number
  sunIntensity: number
  /** HemisphereLight: sky color, ground bounce color, intensity. */
  hemiSky: number
  hemiGround: number
  hemiIntensity: number
  /** Warm light carried by the player (0 = off). */
  playerLight: number
}

export const DAY: SkyLook = {
  sky: 0x8fd6ff,
  sun: 0xfff1d6,
  sunIntensity: 2.1,
  hemiSky: 0xd6f0ff,
  hemiGround: 0x6f9a3c,
  hemiIntensity: 1.25,
  playerLight: 0,
}

export const NIGHT: SkyLook = {
  sky: 0x0d1733,
  sun: 0x9db4ff,
  sunIntensity: 0.6,
  hemiSky: 0x3a4f80,
  hemiGround: 0x1d2a1c,
  hemiIntensity: 0.75,
  playerLight: 6,
}

/**
 * [provisional] Snow map ("Gelo"): changes on top of each look. The ground bounce is snow
 * blue-white instead of grass green, and the sun is a little weaker by day so the snow does not
 * glare.
 */
export const SNOW_LOOK: {
  day: Partial<SkyLook>
  night: Partial<SkyLook>
  rainDay: Partial<SkyLook>
  rainNight: Partial<SkyLook>
} = {
  day: { sky: 0xa9d8f5, sunIntensity: 1.55, hemiGround: 0x9fb0c4, hemiIntensity: 1.05 },
  night: { hemiGround: 0x2a3550 },
  rainDay: { sky: 0xa4adb8, hemiGround: 0x8794a4 },
  rainNight: { hemiGround: 0x1d2538 },
}

/** [provisional] Player light: warm lantern, range (m) and height over the feet (m). */
export const PLAYER_LIGHT = { color: 0xffe2a8, range: 8, height: 1.6 }

/**
 * [provisional] Fireflies at night: small swarms on the edges of bushes and trees (fixed spots),
 * each lighting a bit of the ground around it.
 */
export const FIREFLIES = {
  /** Swarms on the map edges (bushes/trees) and fireflies in each one. */
  clusters: 10,
  perCluster: 6,
  /** How far a firefly flies from its swarm center (m). */
  spread: 1.4,
  /** Minimum distance between two swarms (m), and how far from the map edge. */
  minGap: 7,
  edgeMargin: 3,
  /**
   * Maps without hand-placed spots (`MapDef.fireflySpots`) get swarms around the map center:
   * how many, how far from the center (m) and the angle of the first (rad).
   */
  nearCenter: { count: 4, radius: 9.5, startAngle: Math.PI / 6 },
  color: 0xd8ff6a,
  /** Point size (m). */
  size: 0.35,
  /** Glow on the ground under a swarm: radius (m) and strength (0..1). */
  glowRadius: 2.5,
  glowStrength: 0.25,
}
