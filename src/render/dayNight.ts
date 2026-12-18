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
  LineBasicMaterial,
  LineSegments,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  PointLight,
  Points,
  PointsMaterial,
  type Scene,
} from 'three'
import type { World } from '../core/world'
import {
  FIREFLIES,
  DAY as FOREST_DAY,
  NIGHT as FOREST_NIGHT,
  PLAYER_LIGHT,
  type SkyLook,
  SNOW_LOOK,
  TRANSITION_SECONDS,
} from '../data/dayNight'
import { KIND_MAGE } from '../data/enemies'
import { decodeHideGrid } from '../data/maps'
import {
  RAIN_DAY as FOREST_RAIN_DAY,
  RAIN_NIGHT as FOREST_RAIN_NIGHT,
  RAIN,
  SNOWFALL,
} from '../data/weather'
import { isNight } from '../systems/dayNight'
import { isRaining } from '../systems/weather'

export type DayNight = {
  /** Call once per rendered frame with the player's (interpolated) position. */
  update(world: World, dt: number, px: number, pz: number): void
  /** Debug: force night (true) / day (false), or follow the rounds (null). Visual only. */
  setOverride(night: boolean | null): void
  /** Debug: force rain on (true) / off (false), or follow the rounds (null). Visual only. */
  setRainOverride(rain: boolean | null): void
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
  // The snow map has its own light bounce and snow instead of rain and fireflies.
  const snow = world.map.theme === 'snow'
  const look = (base: SkyLook, over: Partial<SkyLook>): SkyLook =>
    snow ? { ...base, ...over } : base
  const DAY = look(FOREST_DAY, SNOW_LOOK.day)
  const NIGHT = look(FOREST_NIGHT, SNOW_LOOK.night)
  const RAIN_DAY = look(FOREST_RAIN_DAY, SNOW_LOOK.rainDay)
  const RAIN_NIGHT = look(FOREST_RAIN_NIGHT, SNOW_LOOK.rainNight)
  const fall = snow ? SNOWFALL : RAIN
  const playerLight = new PointLight(PLAYER_LIGHT.color, 0, PLAYER_LIGHT.range, 2)
  scene.add(playerLight)

  // Fireflies: small swarms on fixed spots (edges of bushes/trees), one Points draw call,
  // plus a soft additive glow on the ground under each swarm (one instanced draw call).
  const spots = snow ? [] : fireflySpots(world)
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
  const rainDay = colors3(RAIN_DAY)
  const rainNight = colors3(RAIN_NIGHT)
  const tmp = new Color()
  const tmp2 = new Color()

  // Rain: simple streaks (one LineSegments draw call) in a box that follows the player; they
  // fall, drift a little and wrap back to the top. Hidden when dry.
  const rainCount = RAIN.drops
  const rainBase = new Float32Array(rainCount * 3)
  for (let i = 0; i < rainCount; i++) {
    rainBase[i * 3] = (Math.random() * 2 - 1) * RAIN.halfSize
    rainBase[i * 3 + 1] = Math.random() * RAIN.height
    rainBase[i * 3 + 2] = (Math.random() * 2 - 1) * RAIN.halfSize
  }
  const rainPos = new Float32Array(rainCount * 6)
  const rainGeo = new BufferGeometry()
  rainGeo.setAttribute('position', new BufferAttribute(rainPos, 3))
  const rainMat = new LineBasicMaterial({
    color: fall.color,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    fog: false,
  })
  const rain = new LineSegments(rainGeo, rainMat)
  rain.frustumCulled = false
  rain.visible = false
  scene.add(rain)
  let rainAmount = 0
  let rainOverride: boolean | null = null
  let rainFall = 0

  let amount = 0
  let shown = -1
  let override: boolean | null = null
  let lastSeed = Number.NaN
  let time = 0

  /** Day/night blend `t`, then toward the rainy look by `r` (gray by day, a bit darker by night). */
  const mix = (out: Color, key: 'sky' | 'sun' | 'hemiSky' | 'hemiGround', t: number, r: number) => {
    out.lerpColors(day[key], night[key], t)
    if (r > 0) {
      tmp2.lerpColors(rainDay[key], rainNight[key], t)
      out.lerp(tmp2, r)
    }
  }
  const mixValue = (key: 'sunIntensity' | 'hemiIntensity', t: number, r: number) =>
    lerp(lerp(DAY[key], NIGHT[key], t), lerp(RAIN_DAY[key], RAIN_NIGHT[key], t), r)
  const apply = (t: number, r: number) => {
    mix(lights.background, 'sky', t, r)
    lights.fog.color.copy(lights.background)
    mix(lights.sun.color, 'sun', t, r)
    lights.sun.intensity = mixValue('sunIntensity', t, r)
    mix(lights.hemi.color, 'hemiSky', t, r)
    mix(lights.hemi.groundColor, 'hemiGround', t, r)
    lights.hemi.intensity = mixValue('hemiIntensity', t, r)
  }
  apply(0, 0)
  let shownRain = -1

  function updateRain(dt: number, px: number, pz: number) {
    const shownAmount = snow ? Math.max(SNOWFALL.light, rainAmount) : rainAmount
    rain.visible = shownAmount > 0.01
    if (!rain.visible) return
    rainMat.opacity = fall.opacity * shownAmount
    rainFall = (rainFall + dt * fall.speed) % RAIN.height
    const drift = (rainFall / fall.speed) * fall.drift
    const size = RAIN.halfSize * 2
    const dx = (fall.drift / fall.speed) * fall.length
    // Light snowfall: only part of the flakes (the first ones) are drawn. Rain draws all.
    if (snow) rainGeo.setDrawRange(0, Math.ceil(rainCount * Math.min(1, shownAmount)) * 2)
    for (let i = 0; i < rainCount; i++) {
      const b = i * 3
      // Each drop falls from its own start height and wraps at the ground; x/z wrap in the box
      // around the player, so the rain never ends at the box edge.
      let y = (rainBase[b + 1] ?? 0) - rainFall
      if (y < 0) y += RAIN.height
      const x = px + wrap((rainBase[b] ?? 0) + drift - px, size)
      const z = pz + wrap((rainBase[b + 2] ?? 0) - pz, size)
      const k = i * 6
      rainPos[k] = x
      rainPos[k + 1] = y + fall.length
      rainPos[k + 2] = z
      rainPos[k + 3] = x + dx
      rainPos[k + 4] = y
      rainPos[k + 5] = z
    }
    const attr = rainGeo.getAttribute('position')
    attr.needsUpdate = true
  }

  return {
    night: () => Math.max(shown, 0),
    setOverride(night) {
      override = night
    },
    setRainOverride(next) {
      rainOverride = next
    },
    update(world, dt, px, pz) {
      time += dt
      const target = (override ?? isNight(world.round)) ? 1 : 0
      // New run: start at day at once (no dawn animation over the first round).
      if (world.seed !== lastSeed) {
        lastSeed = world.seed
        if (override === null && world.round.number <= 1) amount = target
      }
      // Rain fades in/out over a couple of seconds (a new run starts at the right weather).
      const rainTarget =
        (rainOverride ??
        (isRaining(world.seed, world.round.number, world.roundsDef.bossEvery) || mageAlive(world)))
          ? 1
          : 0
      if (world.round.number <= 1 && world.tick < 2) rainAmount = rainTarget
      const rainStep = dt / RAIN.fadeSeconds
      rainAmount =
        rainTarget > rainAmount
          ? Math.min(rainTarget, rainAmount + rainStep)
          : Math.max(rainTarget, rainAmount - rainStep)
      updateRain(dt, px, pz)

      const step = dt / TRANSITION_SECONDS
      amount = target > amount ? Math.min(target, amount + step) : Math.max(target, amount - step)
      // Smooth (ease in-out) so the dusk does not start or end abruptly.
      const t = amount * amount * (3 - 2 * amount)
      if (Math.abs(t - shown) > 0.002 || Math.abs(rainAmount - shownRain) > 0.002) {
        shown = t
        shownRain = rainAmount
        apply(t, rainAmount)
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

function colors3(look: SkyLook) {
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

/** Wraps `v` into [-size/2, size/2). */
function wrap(v: number, size: number): number {
  return v - size * Math.floor(v / size + 0.5)
}

/** It always rains while a Mage boss is on the field (also when spawned from the DEV panel). */
function mageAlive(world: World): boolean {
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i]
    if (e?.active && e.kind === KIND_MAGE) return true
  }
  return false
}
