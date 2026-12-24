import {
  AdditiveBlending,
  Color,
  DynamicDrawUsage,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  Quaternion,
  Vector3,
} from 'three'
import type { World } from '../core/world'
import { RAIL_TRAIL_HALF_WIDTH, RAIL_TRAIL_TIME } from '../data/weaponMods'

/** Strips per trail: a wide orange glow and a thin bright core. */
const LAYERS = 2
/** Above the base's wooden floor, whose planks stick out of the ground (m). */
const HEIGHT = 0.1

export type TrailView = {
  update(world: World, timeS: number): void
  dispose(): void
}

/**
 * Burning trails (Railgun, fire wave, Burning barrel): flat additive strips on the ground along each live trail
 * in `world.trails`, fading out with its timer and flickering. Draw only.
 */
export function createTrailView(parent: Object3D, maxTrails: number): TrailView {
  const geometry = new PlaneGeometry(1, 1)
  geometry.rotateX(-Math.PI / 2)
  const material = new MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    blending: AdditiveBlending,
    depthWrite: false,
  })
  const mesh = new InstancedMesh(geometry, material, maxTrails * LAYERS)
  mesh.instanceMatrix.setUsage(DynamicDrawUsage)
  mesh.frustumCulled = false
  mesh.count = 0
  parent.add(mesh)
  const matrix = new Matrix4()
  const pos = new Vector3()
  const scale = new Vector3()
  const rot = new Quaternion()
  const up = new Vector3(0, 1, 0)
  const outer = new Color(0xff4a0a)
  const inner = new Color(0xffd060)
  const tint = new Color()

  return {
    update(world, timeS) {
      let n = 0
      for (let i = 0; i < world.trails.length; i++) {
        const t = world.trails[i]
        if (!t || t.timer <= 0) continue
        const dx = t.x1 - t.x0
        const dz = t.z1 - t.z0
        const len = Math.hypot(dx, dz)
        if (len < 1e-3) continue
        const fade = Math.min(1, t.timer / (RAIL_TRAIL_TIME * 0.4))
        const flicker = 0.8 + 0.2 * Math.sin(timeS * 23 + i * 1.9)
        rot.setFromAxisAngle(up, Math.atan2(dx, dz))
        for (let l = 0; l < LAYERS; l++) {
          pos.set((t.x0 + t.x1) / 2, HEIGHT + l * 0.01, (t.z0 + t.z1) / 2)
          const w = RAIL_TRAIL_HALF_WIDTH * 2 * (l === 0 ? 1 : 0.3) * flicker * (0.4 + 0.6 * t.glow)
          scale.set(w, 1, len)
          matrix.compose(pos, rot, scale)
          mesh.setMatrixAt(n, matrix)
          tint.copy(l === 0 ? outer : inner).multiplyScalar(fade * t.glow * (l === 0 ? 0.7 : 1))
          mesh.setColorAt(n, tint)
          n++
        }
      }
      mesh.count = n
      mesh.instanceMatrix.needsUpdate = true
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true
    },
    dispose() {
      mesh.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
