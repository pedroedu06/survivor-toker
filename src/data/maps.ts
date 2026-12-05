import { startBaseData } from './maps/startBase.gen'

/**
 * Maps: size, zombie spawn points and (for Blender maps) obstacles, base slots and hiding spots.
 * See "Maps" in DESIGN.md and MAPS.md. Blender maps are imported with `bun run import-map <id>`,
 * which writes `data/maps/<id>.gen.ts`.
 */
export type SpawnPointDef = {
  id: string
  x: number
  z: number
}

/** Base sides. Index order is used in world arrays (sideTier, turrets). */
export type Side = 'n' | 'e' | 's' | 'w'
export const SIDES: readonly Side[] = ['n', 'e', 's', 'w']

/**
 * Oriented box on the ground (x, z): center, half sizes along its local axes and the unit
 * local x axis `(ux, uz)`. The local z axis is `(-uz, ux)`.
 */
export type BoxDef = {
  x: number
  z: number
  hx: number
  hz: number
  ux: number
  uz: number
}

export type SlotKind = 'wall' | 'door'

/** A breakable piece of the base (wall section or door). */
export type SlotDef = {
  /** Blender object name, e.g. `wall_n1`, `door_ne`. */
  id: string
  kind: SlotKind
  /** Which base wall it belongs to (upgrades are bought per side). */
  side: Side
  /** Collision footprint (from `col_box_<id>`). */
  box: BoxDef
  /** Visual origin (doors: the hinge) and yaw (Three.js rotation.y). */
  x: number
  z: number
  yaw: number
}

/** Where a turret goes when bought (top of a turret block). */
export type TurretSlotDef = {
  side: Side
  x: number
  y: number
  z: number
  yaw: number
}

/**
 * Hiding spots (tree canopies, bushes) as a bit grid over the play area.
 * Cell (i, j) covers x in [-halfSize + i*cellSize, ...), z likewise; bit index = j * cells + i.
 * `hex` packs 4 cells per hex digit, lowest bit first.
 */
export type HideGridDef = {
  cellSize: number
  cells: number
  hex: string
}

export type MapDef = {
  id: string
  /** Half the side of the square map, centered at the origin (screen up = -z). */
  halfSize: number
  spawnPoints: readonly SpawnPointDef[]
  /** Zombies appear at a random spot within this radius of the chosen point. */
  spawnSpread: number
  /**
   * How many spawn points are active in a round:
   * min(points, start + floor((round - 1) / everyRounds)).
   */
  activePoints: { start: number; everyRounds: number }
  /** Where the player starts (default: the center). */
  playerStart?: { x: number; z: number }
  /** Static, unbreakable obstacles (turret blocks, props). */
  obstacles?: readonly BoxDef[]
  /** Breakable base pieces (walls and doors). */
  slots?: readonly SlotDef[]
  /** Turret positions, at most one per side. */
  turretSlots?: readonly TurretSlotDef[]
  hideGrid?: HideGridDef
  /** Mystery Box spot (ground point under the crate, yaw = Three.js rotation.y). */
  box?: { x: number; z: number; yaw: number }
  /** Decorative props (render only; their collision goes in `obstacles`). */
  props?: readonly PropDef[]
  /** Night firefly swarm spots placed by hand (more are picked on the bush edges). */
  fireflySpots?: readonly { x: number; z: number }[]
}

/** Prop models in `art/props/` (see agents/MODELS.md "Props: camp"). */
export type PropModel = 'tent_a' | 'tent_b' | 'campfire' | 'wall_lantern'

export type PropDef = {
  model: PropModel
  x: number
  z: number
  /** Three.js rotation.y (the tents' entrance is their local +Z). */
  yaw: number
  /** Height of the origin (m); 0 = on the ground. Wall lanterns hang on a wall. */
  y?: number
}

/**
 * Collision footprint (x, z full sizes) of each prop, from the glTF extras. `null` = no collision
 * (wall lanterns hang on something that already collides).
 */
const PROP_FOOTPRINT: Record<PropModel, { w: number; d: number } | null> = {
  tent_a: { w: 1.7, d: 2.1 },
  tent_b: { w: 1.9, d: 2.4 },
  campfire: { w: 1.1, d: 1.1 },
  wall_lantern: null,
}

/** Oriented collision box of a prop (local x axis in world = (cos yaw, -sin yaw)), or null. */
export function propObstacle(p: PropDef): BoxDef | null {
  const f = PROP_FOOTPRINT[p.model]
  if (!f) return null
  return { x: p.x, z: p.z, hx: f.w / 2, hz: f.d / 2, ux: Math.cos(p.yaw), uz: -Math.sin(p.yaw) }
}

/** A prop at `(x, z)` facing the point `(tx, tz)` (local +Z toward it). */
function facing(model: PropModel, x: number, z: number, tx: number, tz: number): PropDef {
  return { model, x, z, yaw: Math.atan2(tx - x, tz - z) }
}

/**
 * [provisional] Wall lanterns of start_base: one on the inner face of each turret block (they
 * never break, unlike the walls), facing into the base, so the base is not so dark at night.
 * The north one is centered too, just above the Mystery Box (1 m tall). Blocks: 2 x 1.2 m, centers 6 m from the middle.
 */
const LANTERN_HEIGHT = 1.0
const LANTERN_FACE = 5.4
const startBaseLanterns: readonly PropDef[] = [
  { model: 'wall_lantern', x: 0, z: -LANTERN_FACE, yaw: 0, y: LANTERN_HEIGHT },
  { model: 'wall_lantern', x: LANTERN_FACE, z: 0, yaw: -Math.PI / 2, y: LANTERN_HEIGHT },
  { model: 'wall_lantern', x: 0, z: LANTERN_FACE, yaw: Math.PI, y: LANTERN_HEIGHT },
  { model: 'wall_lantern', x: -LANTERN_FACE, z: 0, yaw: Math.PI / 2, y: LANTERN_HEIGHT },
]


/**
 * [provisional] Camp in the north-east forest of start_base: two tents side by side (the
 * green one on the spot the user picked, x 26.1 z -17.5) with their entrances facing a
 * campfire in the clearing south of them.
 */
const CAMP_TENT = { x: 26.1, z: -17.5 }
const CAMP_FIRE = { x: 25.3, z: -14.5 }
const startBaseProps: readonly PropDef[] = [
  { model: 'campfire', x: CAMP_FIRE.x, z: CAMP_FIRE.z, yaw: 0 },
  facing('tent_a', CAMP_TENT.x, CAMP_TENT.z, CAMP_FIRE.x, CAMP_FIRE.z),
  facing('tent_b', CAMP_TENT.x - 2.6, CAMP_TENT.z + 0.4, CAMP_FIRE.x, CAMP_FIRE.z),
  ...startBaseLanterns,
]

/** [provisional] Test arena: 4 cardinal points near the edges (walls at 30), no obstacles. */
export const testArena: MapDef = {
  id: 'testArena',
  halfSize: 30,
  spawnPoints: [
    { id: 'north', x: 0, z: -25 },
    { id: 'south', x: 0, z: 25 },
    { id: 'east', x: 25, z: 0 },
    { id: 'west', x: -25, z: 0 },
  ],
  spawnSpread: 2.5,
  activePoints: { start: 1, everyRounds: 4 },
}

/** Starting map ("Forest" in the final game): wooden base in the center, trees, bushes. */
export const startBase: MapDef = {
  ...startBaseData,
  id: 'startBase',
  // [provisional] Mystery Box inside the base against the north wall, front to the south.
  box: { x: 0, z: -4.7, yaw: 0 },
  props: startBaseProps,
  obstacles: [
    ...(startBaseData.obstacles ?? []),
    { x: 0, z: -4.7, hx: 0.55, hz: 0.24, ux: 1, uz: 0 },
    ...startBaseProps.flatMap((p) => propObstacle(p) ?? []),
  ],
  // [provisional] Hand-placed firefly swarms near the base (south-west, north-east by the
  // bush, east and west); more are picked on the bush edges further out.
  fireflySpots: [
    { x: -9.5, z: 12 },
    { x: 10.5, z: -12.5 },
    { x: 8.2, z: 4.75 },
    { x: -8.2, z: -4.75 },
  ],
  spawnSpread: 2.5,
  activePoints: { start: 1, everyRounds: 4 },
}

export const maps: Record<string, MapDef> = { testArena, startBase }

/** Number of active spawn points in round `n` of `map`. */
export function activePointCount(map: MapDef, n: number): number {
  const { start, everyRounds } = map.activePoints
  const count = start + Math.floor(Math.max(0, n - 1) / everyRounds)
  return Math.max(1, Math.min(map.spawnPoints.length, count))
}

/** Decodes a hide grid into one byte per cell (1 = hiding spot). Allocates: call once. */
export function decodeHideGrid(grid: HideGridDef): Uint8Array {
  const out = new Uint8Array(grid.cells * grid.cells)
  for (let d = 0; d < grid.hex.length; d++) {
    const v = Number.parseInt(grid.hex[d] ?? '0', 16)
    for (let b = 0; b < 4; b++) {
      const i = d * 4 + b
      if (i < out.length) out[i] = (v >> b) & 1
    }
  }
  return out
}

/** Index of a side in `SIDES`. */
export function sideIndex(side: Side): number {
  return SIDES.indexOf(side)
}
