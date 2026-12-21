import {
  AdditiveBlending,
  AnimationMixer,
  CanvasTexture,
  Color,
  LoopRepeat,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  type Scene,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import tentAUrl from '../../art/props/camp_tent_a.glb?url'
import tentBUrl from '../../art/props/camp_tent_b.glb?url'
import campfireUrl from '../../art/props/campfire.glb?url'
import lanternUrl from '../../art/props/wall_lantern.glb?url'
import type { World } from '../core/world'
import type { PropModel } from '../data/maps'
import { vibrant } from './mapAssets'

export type PropsView = {
  /** `night` = 0 (day) .. 1 (night): the campfire glow on the ground shows at night. */
  update(dt: number, night: number): void
}

const URLS: Record<PropModel, string> = {
  tent_a: tentAUrl,
  tent_b: tentBUrl,
  campfire: campfireUrl,
  wall_lantern: lanternUrl,
}

type GlowLook = {
  color: number
  /** Radius of the glow on the ground (m). */
  radius: number
  /** Opacity by day and at night. */
  day: number
  night: number
  /** How far in front of the prop the glow is centered (m, along its local +Z). */
  ahead: number
  /** Flicker strength (0 = steady). */
  flicker: number
  /** Height of the glow plane (m): above the base's wooden floor for the lanterns. */
  y: number
}

/**
 * [provisional] Warm glow on the ground (no real light: cheap on phones): around a campfire,
 * and in front of a wall lantern (only at night: it lights the inside of the base).
 */
const GLOWS: Partial<Record<PropModel, GlowLook>> = {
  campfire: { color: 0xff8a2a, radius: 3.2, day: 0.12, night: 0.55, ahead: 0, flicker: 1, y: 0.05 },
  wall_lantern: {
    color: 0xffc46b,
    radius: 4.2,
    day: 0,
    night: 0.5,
    ahead: 1.3,
    flicker: 0.3,
    y: 0.25,
  },
}

/** Flames, embers and lantern glass glow by themselves; smoke stays see-through. */
const GLOWING = /Flame|Ember|LanternGlass/
const SMOKE = /Smoke/

/**
 * Decorative props of the map (`MapDef.props`): tents, campfires and wall lanterns. Render only (collision is
 * in the map obstacles). Each model loads once and is cloned per prop; the campfire plays its
 * `campfire_loop` (flames + smoke) and gets a flickering additive glow on the ground.
 */
export function createPropsView(scene: Scene, world: World): PropsView {
  const props = world.map.props ?? []
  const mixers: AnimationMixer[] = []
  const glows: Array<{ material: MeshBasicMaterial; look: GlowLook; phase: number }> = []
  let time = 0
  let night = 0

  const used = [...new Set(props.map((p) => p.model))]
  const loader = new GLTFLoader()
  Promise.all(used.map((m) => loader.loadAsync(URLS[m]).then((g) => [m, g] as const)))
    .then((loaded) => {
      const byModel = new Map(loaded)
      for (const g of byModel.values()) prepare(g.scene)
      for (const p of props) {
        const gltf = byModel.get(p.model)
        if (!gltf) continue
        const root = gltf.scene.clone(true)
        root.position.set(p.x, p.y ?? 0, p.z)
        root.rotation.y = p.yaw
        scene.add(root)
        if (gltf.animations.length > 0) {
          const mixer = new AnimationMixer(root)
          for (const clip of gltf.animations) {
            const action = mixer.clipAction(clip)
            action.setLoop(LoopRepeat, Number.POSITIVE_INFINITY)
            action.play()
            // Out of sync if there are several campfires.
            action.time = Math.random() * clip.duration
          }
          mixers.push(mixer)
        }
        const look = GLOWS[p.model]
        if (look) {
          const material = new MeshBasicMaterial({
            map: glowTexture(),
            color: look.color,
            transparent: true,
            depthWrite: false,
            blending: AdditiveBlending,
            opacity: look.day,
            fog: false,
          })
          const geo = new PlaneGeometry(look.radius * 2, look.radius * 2)
          geo.rotateX(-Math.PI / 2)
          const mesh = new Mesh(geo, material)
          mesh.position.set(
            p.x + Math.sin(p.yaw) * look.ahead,
            look.y,
            p.z + Math.cos(p.yaw) * look.ahead,
          )
          scene.add(mesh)
          glows.push({ material, look, phase: Math.random() * 10 })
        }
      }
    })
    .catch((e: unknown) => console.error('Prop models failed to load', e))

  return {
    update(dt, n) {
      time += dt
      night = n
      for (const m of mixers) m.update(dt)
      for (const g of glows) {
        // Flicker: two out-of-phase waves, stronger at night.
        const wave = 0.1 * Math.sin(time * 9 + g.phase) + 0.05 * Math.sin(time * 23 + g.phase)
        const flicker = 1 + (wave - 0.15) * g.look.flicker
        g.material.opacity = (g.look.day + (g.look.night - g.look.day) * night) * flicker
      }
    },
  }
}

/** Lambert like the map, except flames/embers (unlit, they glow) and smoke (see-through). */
function prepare(root: Object3D): void {
  const cache = new Map<Material, Material>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    const mats = Array.isArray(o.material) ? o.material : [o.material]
    const special = mats.some((m) => GLOWING.test(m.name) || SMOKE.test(m.name))
    if (!special) {
      vibrant(o, cache)
      o.castShadow = true
      o.receiveShadow = true
      return
    }
    const convert = (m: Material): Material => {
      if (!(m instanceof MeshStandardMaterial)) return m
      if (GLOWING.test(m.name)) {
        return new MeshBasicMaterial({
          name: m.name,
          color: new Color().copy(m.emissive).lerp(m.color, 0.3),
        })
      }
      return new MeshBasicMaterial({
        name: m.name,
        color: m.color,
        transparent: true,
        opacity: m.opacity,
        depthWrite: false,
      })
    }
    o.material = Array.isArray(o.material) ? o.material.map(convert) : convert(o.material)
  })
}

let glowCache: CanvasTexture | null = null

/** Soft round glow (white center fading out), drawn once on a small canvas. */
export function glowTexture(): CanvasTexture {
  if (glowCache) return glowCache
  const size = 64
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.3, 'rgba(255,255,255,0.6)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  glowCache = new CanvasTexture(canvas)
  return glowCache
}
