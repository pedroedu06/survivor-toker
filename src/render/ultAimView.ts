import {
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  DoubleSide,
  DynamicDrawUsage,
  Mesh,
  MeshBasicMaterial,
  RingGeometry,
  type Scene,
} from 'three'
import type { World } from '../core/world'
import { bombBoomTime } from '../data/ults'
import { throwHeight } from './ultBombView'

export type UltAimView = {
  /** `x`, `z`: the player where it is drawn; `aim`: offset from there (m). */
  update(
    world: World,
    alpha: number,
    x: number,
    z: number,
    aim: { readonly x: number; readonly z: number },
  ): void
  dispose(): void
}

const COLOR = 0xffa21f
const ARC_COLOR = 0xffd24f
const SEGMENTS = 24
const ARC_WIDTH = 0.3

/**
 * Bombernite aiming: the circle that will blow up, the arc from his hands to it and a faint ring
 * at the farthest throw. The circle stays on the ground, filling up, until the blast.
 */
export function createUltAimView(scene: Scene): UltAimView {
  const flat = (color: number, opacity: number) =>
    new MeshBasicMaterial({
      color,
      transparent: true,
      opacity,
      depthWrite: false,
      side: DoubleSide,
    })
  // Unit sizes on the ground, scaled to the ult's.
  const disc = new CircleGeometry(1, 48).rotateX(-Math.PI / 2)
  const rim = new RingGeometry(0.955, 1, 64).rotateX(-Math.PI / 2)
  const edge = new RingGeometry(0.985, 1, 72).rotateX(-Math.PI / 2)
  const fill = new Mesh(disc, flat(COLOR, 0.22))
  const count = new Mesh(disc, flat(0xff4a1a, 0.3))
  const ring = new Mesh(rim, flat(COLOR, 0.95))
  const range = new Mesh(edge, flat(0xffffff, 0.55))

  const points = new Float32Array((SEGMENTS + 1) * 2 * 3)
  const index: number[] = []
  for (let i = 0; i < SEGMENTS; i++) {
    const a = i * 2
    index.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
  }
  const ribbon = new BufferGeometry()
  const position = new BufferAttribute(points, 3).setUsage(DynamicDrawUsage)
  ribbon.setAttribute('position', position)
  ribbon.setIndex(index)
  const arc = new Mesh(ribbon, flat(ARC_COLOR, 0.75))

  const meshes = [range, fill, count, ring, arc]
  meshes.forEach((m, i) => {
    m.visible = false
    m.frustumCulled = false
    m.renderOrder = 2 + i
    m.position.y = 0.08 + i * 0.008
    scene.add(m)
  })
  arc.position.y = 0

  const place = (m: Mesh, x: number, z: number, size: number) => {
    m.position.x = x
    m.position.z = z
    m.scale.set(size, 1, size)
    m.visible = size > 0
  }

  return {
    update(world, alpha, x, z, aim) {
      for (const m of meshes) m.visible = false
      const def = world.character?.ult
      if (def?.kind !== 'bomb' || world.round.phase === 'failed') return
      const b = world.ultBomb
      if (b.active) {
        const u = Math.min(1, (b.time + alpha / 60) / bombBoomTime(def))
        place(fill, b.x, b.z, def.radius)
        place(ring, b.x, b.z, def.radius)
        place(count, b.x, b.z, def.radius * u)
        return
      }
      if (!world.player.ultAiming) return
      place(range, x, z, def.range)
      const dist = Math.hypot(aim.x, aim.z)
      if (dist < 0.01) return
      place(fill, x + aim.x, z + aim.z, def.radius)
      place(ring, x + aim.x, z + aim.z, def.radius)
      // Ribbon along the throw, a bit wider where it lands.
      const sx = -aim.z / dist
      const sz = aim.x / dist
      for (let i = 0; i <= SEGMENTS; i++) {
        const u = i / SEGMENTS
        const y = throwHeight(u, dist) - 0.4 * u
        const w = ARC_WIDTH * (0.35 + 0.65 * u)
        const px = x + aim.x * u
        const pz = z + aim.z * u
        position.setXYZ(i * 2, px + sx * w, y, pz + sz * w)
        position.setXYZ(i * 2 + 1, px - sx * w, y, pz - sz * w)
      }
      position.needsUpdate = true
      arc.visible = true
    },
    dispose() {
      for (const m of meshes) {
        m.removeFromParent()
        m.material.dispose()
      }
      for (const g of [disc, rim, edge, ribbon]) g.dispose()
    },
  }
}
