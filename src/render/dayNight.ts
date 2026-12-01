import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  type DirectionalLight,
  type Fog,
  type HemisphereLight,
  InstancedMesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
} from 'three'
import type { World } from '../core/world'
import { DAY, FIREFLIES, NIGHT, PLAYER_LIGHT, TRANSITION_SECONDS } from '../data/dayNight'
import { decodeHideGrid } from '../data/maps'
import { isNight } from '../systems/dayNight'

export type DayNight = {
  /** Call once per rendered frame with the player's (interpolated) position. */
  update(world: World, dt: number, px: number, pz: number): void
  /** Debug: force night (true) / day (false), or follow the rounds (null). Visual only. */
  setOverride(night: boolean | null): void
  /** How dark it is now: 0 = day, 1 = night (eased, follows the dusk / dawn). */
  night(): number
}

type Lights = {
  sun: DirectionalLight
  hemi: HemisphereLight
  fog: Fog
  background: Color
}

/** Seconds a firefly blink cycle takes, and how far one floats up/down (m). */
const BLINK_PERIOD = 2.6
const BOB = 0.35

/**
 * Day and night look (rule in systems/dayNight.ts): eases the sky, fog, sun (moon at night)
 * and ambient light between the DAY and NIGHT palettes in `TRANSITION_SECONDS` when the round
 * ends, and adds the night extras: a warm light carried by the player and swarms of fireflies that light the ground a little.
 * The player light is always in the scene (only its intensity changes) so phones never
 * recompile shaders; the fireflies are one Points draw call and their ground glow one instanced draw call,
 * both hidden by day.
 */
export function createDayNight(scene: Scene, world: World, lights: Lights): DayNight {
  const playerLight = new PointLight(PLAYER_LIGHT.color, 0, PLAYER_LIGHT.range, 2)
  scene.add(playerLight)

  // Fireflies: small swarms on fixed spots (edges of bushes/trees), one Points draw call,
  // plus a soft additive glow on the ground under each swarm (one instanced draw call).
  const spots = fireflySpots(world)
  const per = FIREFLIES.perCluster
  const n = spots.length * per
  const offset = new Float32Array(n * 3)
  const phase = new Float32Array(n)
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * Math.PI * 2
    const r = Math.sqrt(Math.random()) * FIREFLIES.spread
    offset[i * 3] = Math.cos(angle) * r
    offset[i * 3 + 1] = 0.4 + Math.random() * 1.4
    offset[i * 3 + 2] = Math.sin(angle) * r
    phase[i] = Math.random()
  }
  const positions = new Float32Array(n * 3)
  const colors = new Float32Array(n * 3)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', new BufferAttribute(positions, 3))
  geometry.setAttribute('color', new BufferAttribute(colors, 3))
  const glowMap = glowTexture()
  const material = new PointsMaterial({
    size: FIREFLIES.size,
    map: glowMap,
    color: FIREFLIES.color,
    vertexColors: true,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  })
  const fireflies = new Points(geometry, material)
  fireflies.frustumCulled = false
  fireflies.visible = false
  scene.add(fireflies)

  const glowGeo = new PlaneGeometry(FIREFLIES.glowRadius * 2, FIREFLIES.glowRadius * 2)
  glowGeo.rotateX(-Math.PI / 2)
  const glows = new InstancedMesh(
    glowGeo,
    new MeshBasicMaterial({
      map: glowMap,
      color: FIREFLIES.color,
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      fog: false,
    }),
    Math.max(1, spots.length),
  )
  const place = new Object3D()
  const black = new Color(0, 0, 0)
  spots.forEach((spot, i) => {
    place.position.set(spot.x, 0.04, spot.z)
    place.updateMatrix()
    glows.setMatrixAt(i, place.matrix)
    glows.setColorAt(i, black)
  })
  glows.count = spots.length
  glows.frustumCulled = false
  glows.visible = false
  scene.add(glows)

  const day = colors3(DAY)
  const night = colors3(NIGHT)
  const tmp = new Color()

  let amount = 0
  let shown = -1
  let override: boolean | null = null
  let lastSeed = Number.NaN
  let time = 0

  const apply = (t: number) => {
    lights.background.lerpColors(day.sky, night.sky, t)
    lights.fog.color.copy(lights.background)
    lights.sun.color.lerpColors(day.sun, night.sun, t)
    lights.sun.intensity = lerp(DAY.sunIntensity, NIGHT.sunIntensity, t)
    lights.hemi.color.lerpColors(day.hemiSky, night.hemiSky, t)
    lights.hemi.groundColor.lerpColors(day.hemiGround, night.hemiGround, t)
    lights.hemi.intensity = lerp(DAY.hemiIntensity, NIGHT.hemiIntensity, t)
  }
  apply(0)

  return {
    night: () => Math.max(shown, 0),
    setOverride(night) {
      override = night
    },
    update(world, dt, px, pz) {
      time += dt
      const target = (override ?? isNight(world.round)) ? 1 : 0
      // New run: start at day at once (no dawn animation over the first round).
      if (world.seed !== lastSeed) {
        lastSeed = world.seed
        if (override === null && world.round.number <= 1) amount = target
      }
      const step = dt / TRANSITION_SECONDS
      amount = target > amount ? Math.min(target, amount + step) : Math.max(target, amount - step)
      // Smooth (ease in-out) so the dusk does not start or end abruptly.
      const t = amount * amount * (3 - 2 * amount)
      if (Math.abs(t - shown) > 0.002) {
        shown = t
        apply(t)
      }

      playerLight.position.set(px, PLAYER_LIGHT.height, pz)
      playerLight.intensity = lerp(DAY.playerLight, NIGHT.playerLight, t)

      fireflies.visible = t > 0.02 && n > 0
      glows.visible = fireflies.visible
      if (!fireflies.visible) return
      for (let i = 0; i < n; i++) {
        const k = i * 3
        const p = phase[i] ?? 0
        const spot = spots[Math.floor(i / per)]
        if (!spot) continue
        // Lazy loops around the swarm center + a bob, out of sync.
        positions[k] = spot.x + (offset[k] ?? 0) + Math.sin(time * 0.5 + p * 9) * 0.5
        positions[k + 1] = (offset[k + 1] ?? 1) + Math.sin(time * 1.3 + p * 20) * BOB
        positions[k + 2] = spot.z + (offset[k + 2] ?? 0) + Math.cos(time * 0.4 + p * 7) * 0.5
        // Blink: mostly on, a short dark gap each cycle, out of sync.
        const cycle = (time / BLINK_PERIOD + p) % 1
        const glow = (cycle < 0.7 ? 1 : Math.max(0, 1 - (cycle - 0.7) * 6)) * t
        colors[k] = glow
        colors[k + 1] = glow
        colors[k + 2] = glow
      }
      // Ground glow under each swarm: gentle breathing.
      for (let i = 0; i < spots.length; i++) {
        tmp.setScalar(FIREFLIES.glowStrength * t * (0.8 + 0.2 * Math.sin(time * 1.1 + i * 1.7)))
        glows.setColorAt(i, tmp)
      }
      if (glows.instanceColor) glows.instanceColor.needsUpdate = true
      const pos = geometry.getAttribute('position')
      const col = geometry.getAttribute('color')
      pos.needsUpdate = true
      col.needsUpdate = true
    },
  }
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t
}

function colors3(look: typeof DAY) {
  return {
    sky: new Color(look.sky),
    sun: new Color(look.sun),
    hemiSky: new Color(look.hemiSky),
    hemiGround: new Color(look.hemiGround),
  }
}

/** Soft round glow (white center fading out), drawn once on a small canvas. */
function glowTexture(): CanvasTexture {
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.25, 'rgba(255,255,255,0.8)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return new CanvasTexture(canvas)
}

/**
 * Swarm spots: open ground right on the edge of bushes / trees (free cells next to hiding
 * cells), at least `minGap` apart, picked in a fixed pseudo-random order so every run looks the
 * same. Maps without a hide grid get spots on a ring around the center.
 */
export function fireflySpots(world: World): Array<{ x: number; z: number }> {
  const map = world.map
  const half = map.halfSize - FIREFLIES.edgeMargin
  const candidates: Array<{ x: number; z: number }> = []
  const grid = map.hideGrid
  if (grid) {
    const cells = decodeHideGrid(grid)
    const n = grid.cells
    const hide = (i: number, j: number) =>
      i >= 0 && j >= 0 && i < n && j < n && cells[j * n + i] === 1
    for (let j = 0; j < n; j++) {
      for (let i = 0; i < n; i++) {
        if (hide(i, j)) continue
        if (!hide(i + 1, j) && !hide(i - 1, j) && !hide(i, j + 1) && !hide(i, j - 1)) continue
        const x = -map.halfSize + (i + 0.5) * grid.cellSize
        const z = -map.halfSize + (j + 0.5) * grid.cellSize
        if (Math.abs(x) < half && Math.abs(z) < half) candidates.push({ x, z })
      }
    }
  }
  if (candidates.length === 0) {
    for (let k = 0; k < 24; k++) {
      const angle = (k / 24) * Math.PI * 2
      candidates.push({ x: Math.cos(angle) * half * 0.7, z: Math.sin(angle) * half * 0.7 })
    }
  }
  // Fixed shuffle (LCG), then keep the ones far enough from the others.
  let seed = 12345
  const rand = () => {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0
    return seed / 4294967296
  }
  for (let i = candidates.length - 1; i > 0; i--) {
    const k = Math.floor(rand() * (i + 1))
    const here = candidates[i]
    const there = candidates[k]
    if (here && there) {
      candidates[i] = there
      candidates[k] = here
    }
  }
  // A few swarms close to the center, around the base (not inside it), placed first so the
  // edge spots keep their distance from them.
  const out: Array<{ x: number; z: number }> = []
  const center = map.playerStart ?? { x: 0, z: 0 }
  const near = FIREFLIES.nearCenter
  if (map.fireflySpots) {
    for (const s of map.fireflySpots) out.push({ x: s.x, z: s.z })
  } else {
    for (let k = 0; k < near.count; k++) {
      const angle = near.startAngle + (k / near.count) * Math.PI * 2
      out.push({
        x: center.x + Math.cos(angle) * near.radius,
        z: center.z + Math.sin(angle) * near.radius,
      })
    }
  }
  const placed = out.length
  const gap2 = FIREFLIES.minGap * FIREFLIES.minGap
  for (const c of candidates) {
    if (out.length >= FIREFLIES.clusters + placed) break
    if (out.every((o) => (o.x - c.x) ** 2 + (o.z - c.z) ** 2 >= gap2)) out.push(c)
  }
  return out
}
