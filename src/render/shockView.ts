import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DynamicDrawUsage,
  LineBasicMaterial,
  LineSegments,
  type Object3D,
} from 'three'
import type { World } from '../core/world'

/** Steps an arc stays on screen (0.15 s at 60 Hz). */
const ARC_TICKS = 9
/** Jagged pieces per arc. */
const PIECES = 6
/** Part of its way a diamond fragment covers with its length. */
const SHARD_LENGTH = 0.35
/** Height (m) of the arc above the ground (zombie chest). */
const ARC_Y = 0.9

export type ShockView = {
  update(world: World): void
  dispose(): void
}

/**
 * Shock round arcs (SMG mod): a jagged cyan line between the zombies of each recent arc in
 * `world.arcs`, and the pickaxe's diamond fragments (`shard`): short splinters flying out. One preallocated line buffer; draw only.
 */
export function createShockView(parent: Object3D, maxArcs: number): ShockView {
  const positions = new Float32Array(maxArcs * PIECES * 2 * 3)
  const attr = new BufferAttribute(positions, 3)
  attr.setUsage(DynamicDrawUsage)
  const geometry = new BufferGeometry()
  geometry.setAttribute('position', attr)
  geometry.setDrawRange(0, 0)
  const material = new LineBasicMaterial({
    color: 0x7fe9ff,
    transparent: true,
    opacity: 0.95,
    blending: AdditiveBlending,
    depthWrite: false,
  })
  const lines = new LineSegments(geometry, material)
  lines.frustumCulled = false
  parent.add(lines)

  return {
    update(world) {
      let v = 0
      for (let i = 0; i < world.arcs.length; i++) {
        const a = world.arcs[i]
        if (!a || world.tick - a.tick > ARC_TICKS || world.tick < a.tick) continue
        const dx = a.x1 - a.x0
        const dz = a.z1 - a.z0
        if (a.shard) {
          const head = Math.min(1, (world.tick - a.tick + 1) / ARC_TICKS)
          const tail = Math.max(0, head - SHARD_LENGTH)
          // Two lines crossing the tail: a splinter with some width.
          for (let y = ARC_Y - 0.06; y < ARC_Y + 0.1; y += 0.12) {
            positions[v++] = a.x0 + dx * tail
            positions[v++] = y
            positions[v++] = a.z0 + dz * tail
            positions[v++] = a.x0 + dx * head
            positions[v++] = ARC_Y
            positions[v++] = a.z0 + dz * head
          }
          continue
        }
        const len = Math.hypot(dx, dz) || 1
        // Perpendicular for the zigzag; the jitter changes every step so the arc crackles.
        const nx = -dz / len
        const nz = dx / len
        let px = a.x0
        let pz = a.z0
        for (let k = 1; k <= PIECES; k++) {
          const t = k / PIECES
          const j = k === PIECES ? 0 : Math.sin(world.tick * 3.1 + k * 2.3 + i) * 0.25
          const x = a.x0 + dx * t + nx * j
          const z = a.z0 + dz * t + nz * j
          positions[v++] = px
          positions[v++] = ARC_Y
          positions[v++] = pz
          positions[v++] = x
          positions[v++] = ARC_Y
          positions[v++] = z
          px = x
          pz = z
        }
      }
      geometry.setDrawRange(0, v / 3)
      attr.needsUpdate = true
    },
    dispose() {
      lines.removeFromParent()
      geometry.dispose()
      material.dispose()
    },
  }
}
