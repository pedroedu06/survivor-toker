import {
  AdditiveBlending,
  ConeGeometry,
  DynamicDrawUsage,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshBasicMaterial,
  type Object3D,
  Quaternion,
  Vector3,
} from 'three'
import type { World } from '../core/world'

/** Flames drawn at most (one per burning zombie; the rest burn unseen). */
const MAX_FLAMES = 96
/** Flame tongues per zombie (an outer orange and an inner yellow one). */
const LAYERS = 2

export type BurnView = {
  update(world: World, alpha: number, timeS: number): void
  dispose(): void
}

/**
 * Fire on burning zombies (shotgun mods): two additive cones per zombie in two instanced meshes,
 * flickering in size. Draw only, nothing here touches the simulation.
 */
export function createBurnView(parent: Object3D): BurnView {
  const geometry = new ConeGeometry(0.32, 1, 7, 1, true)
  geometry.translate(0, 0.5, 0)
  const colors = [0xff5a12, 0xffc23a]
  const meshes = colors.map((color) => {
    const m = new InstancedMesh(
      geometry,
      new MeshBasicMaterial({
        color,
        transparent: true,
        opacity: 0.75,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      MAX_FLAMES,
    )
    m.instanceMatrix.setUsage(DynamicDrawUsage)
    m.frustumCulled = false
    m.count = 0
    parent.add(m)
    return m
  })
  // Knife bleed: two small red drops dripping from each bleeding zombie.
  const dropGeo = new IcosahedronGeometry(0.07, 1)
  const drops = new InstancedMesh(
    dropGeo,
    new MeshBasicMaterial({ color: 0xc8101e, transparent: true, opacity: 0.9 }),
    MAX_FLAMES * 2,
  )
  drops.instanceMatrix.setUsage(DynamicDrawUsage)
  drops.frustumCulled = false
  drops.count = 0
  parent.add(drops)
  const matrix = new Matrix4()
  const pos = new Vector3()
  const scale = new Vector3()
  const rot = new Quaternion()

  return {
    update(world, alpha, timeS) {
      let n = 0
      for (let i = 0; i < world.enemies.length && n < MAX_FLAMES; i++) {
        const e = world.enemies[i]
        if (!e?.active || e.burnTimer <= 0) continue
        const x = e.prevX + (e.x - e.prevX) * alpha
        const z = e.prevZ + (e.z - e.prevZ) * alpha
        for (let l = 0; l < LAYERS; l++) {
          const mesh = meshes[l]
          if (!mesh) continue
          const flicker = 0.8 + 0.25 * Math.sin(timeS * (17 + l * 6) + i * 1.7)
          const w = l === 0 ? 1 : 0.6
          const h = (l === 0 ? 1.5 : 1.05) * flicker
          pos.set(x, 0.35 + l * 0.15, z)
          scale.set(w, h, w)
          matrix.compose(pos, rot, scale)
          mesh.setMatrixAt(n, matrix)
        }
        n++
      }
      for (const m of meshes) {
        m.count = n
        m.instanceMatrix.needsUpdate = true
      }
      let d = 0
      for (let i = 0; i < world.enemies.length && d < MAX_FLAMES * 2; i += 1) {
        const e = world.enemies[i]
        if (!e?.active || e.bleedTimer <= 0) continue
        const x = e.prevX + (e.x - e.prevX) * alpha
        const z = e.prevZ + (e.z - e.prevZ) * alpha
        for (let k = 0; k < 2; k++) {
          // Falls from chest height to the ground, then starts again.
          const t = (timeS * 1.6 + i * 0.37 + k * 0.5) % 1
          pos.set(x + (k === 0 ? 0.18 : -0.15), 0.8 * (1 - t * t), z + (k === 0 ? 0.05 : -0.1))
          scale.set(1, 1.6, 1)
          matrix.compose(pos, rot, scale)
          drops.setMatrixAt(d++, matrix)
        }
      }
      drops.count = d
      drops.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const m of meshes) {
        m.removeFromParent()
        ;(m.material as MeshBasicMaterial).dispose()
      }
      geometry.dispose()
      drops.removeFromParent()
      ;(drops.material as MeshBasicMaterial).dispose()
      dropGeo.dispose()
    },
  }
}
