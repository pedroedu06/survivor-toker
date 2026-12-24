import {
  CircleGeometry,
  Color,
  ConeGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  RingGeometry,
  type Scene,
} from 'three'
import type { World } from '../core/world'

export type RageView = {
  /** `x`, `z`: the player where it is drawn. */
  update(world: World, x: number, z: number, dt: number): void
  dispose(): void
}

/** Above the base's wooden floor, whose planks stick out of the ground (m). */
const FLOOR = 0.1
/** Seconds the aura takes to open when he powers up. */
const OPEN_TIME = 0.35
/** Seconds before the end when it starts to blink. */
const WARN_TIME = 4
const FLAMES = 22
const RED = new Color(0xff1c0c)
const ORANGE = new Color(0xff7a1a)
/** Flames: how far from his center (m), how tall (m) and how fast each one rises (1/s). */
const FLAME_RADIUS = 0.62
const FLAME_HEIGHT = 0.9
const FLAME_SPEED = 1.7

/**
 * The gunner's ult: a red aura on the ground, as wide as it burns, and red flames rising around
 * him. It blinks when it is about to end. Draw only.
 */
export function createRageView(scene: Scene): RageView {
  const flat = (color: number, opacity: number) =>
    new MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false })
  const discMat = flat(0xff1a10, 0.22)
  const ringMat = flat(0xff3a1e, 0.85)
  const flameMat = flat(0xffffff, 0.7)
  const discGeo = new CircleGeometry(1, 40).rotateX(-Math.PI / 2)
  const ringGeo = new RingGeometry(0.93, 1, 48).rotateX(-Math.PI / 2)
  const flameGeo = new ConeGeometry(0.17, 1, 7, 1, true).translate(0, 0.5, 0)
  const disc = new Mesh(discGeo, discMat)
  const ring = new Mesh(ringGeo, ringMat)
  const flames = new InstancedMesh(flameGeo, flameMat, FLAMES)
  flames.frustumCulled = false
  for (let i = 0; i < FLAMES; i++) flames.setColorAt(i, i % 3 === 2 ? ORANGE : RED)
  const parts = [disc, ring, flames]
  for (const m of parts) {
    m.visible = false
    scene.add(m)
  }
  const dummy = new Object3D()
  let time = 0

  return {
    update(world, x, z, dt) {
      const p = world.player
      const def = world.character?.ult
      const on = def?.kind === 'rage' && p.rageTimer > 0 && world.round.phase !== 'failed'
      for (const m of parts) m.visible = on
      if (!on || def?.kind !== 'rage') return
      time += dt
      const open = Math.min(1, (def.duration - p.rageTimer) / OPEN_TIME)
      const ending = p.rageTimer < WARN_TIME && Math.sin(time * 14) < 0
      const fade = open * (ending ? 0.35 : 1)
      const pulse = 1 + 0.03 * Math.sin(time * 6)
      disc.position.set(x, FLOOR, z)
      ring.position.set(x, FLOOR + 0.01, z)
      const r = def.auraRadius * (1 - (1 - open) ** 3)
      disc.scale.set(r, 1, r)
      ring.scale.set(r * pulse, 1, r * pulse)
      discMat.opacity = 0.22 * fade
      ringMat.opacity = 0.85 * fade
      flameMat.opacity = 0.7 * fade
      for (let i = 0; i < FLAMES; i++) {
        // Each flame grows from the ground, rises and thins out, out of step with the others.
        const u = (time * FLAME_SPEED + i * 0.37) % 1
        const a = (i / FLAMES) * Math.PI * 2 + time * 0.6
        const wide = Math.sin(u * Math.PI)
        dummy.position.set(x + Math.cos(a) * FLAME_RADIUS, u * 0.6, z + Math.sin(a) * FLAME_RADIUS)
        dummy.scale.set(wide, wide * FLAME_HEIGHT, wide)
        dummy.updateMatrix()
        flames.setMatrixAt(i, dummy.matrix)
      }
      flames.instanceMatrix.needsUpdate = true
    },
    dispose() {
      for (const m of parts) m.removeFromParent()
      flames.dispose()
      for (const g of [discGeo, ringGeo, flameGeo]) g.dispose()
      for (const m of [discMat, ringMat, flameMat]) m.dispose()
    },
  }
}
