import {
  BoxGeometry,
  Color,
  DoubleSide,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  Object3D,
  PlaneGeometry,
  type Scene,
} from 'three'
import type { World } from '../core/world'
import { MAX_ULT_SHOTS, ultFrameTime } from '../data/ults'

export type UltView = {
  /** `x`, `z`: the player where it is drawn; `dt` already slowed by the ult. */
  update(world: World, alpha: number, x: number, z: number, dt: number): void
  dispose(): void
}

const SHOT_HEIGHT = 0.75
const CARD_SPIN = 16
const BULLET_COLOR = new Color(0xffc45a)
/** Ryan's bullets: the rifle's tracer (0.09 x 0.55), almost twice as big. */
const BURST_COLOR = new Color(0xffe066)
const BURST_WIDTH = 0.17
const BURST_LENGTH = 0.95
/** They leave from his center in the sim: not drawn until they pass the muzzle. */
const BURST_MUZZLE = 0.75
const CARD_COLOR = new Color(0x8b4dff)
/** Seconds the dash streak stays after the dash. */
const STREAK_FADE = 0.3

/**
 * Effects of the ults: John's glowing bullets, Misty's spinning cards (one instanced draw call
 * each) and the streak Ryu's dash leaves on the ground.
 */
export function createUltView(scene: Scene): UltView {
  const dummy = new Object3D()
  const bullets = new InstancedMesh(
    new BoxGeometry(0.12, 0.12, 1.5),
    new MeshBasicMaterial({ color: BULLET_COLOR }),
    MAX_ULT_SHOTS,
  )
  // A gold rim around a purple card: two boxes, the rim a bit bigger and thinner.
  const cards = new InstancedMesh(
    new BoxGeometry(0.3, 0.05, 0.46),
    new MeshBasicMaterial({ color: CARD_COLOR }),
    MAX_ULT_SHOTS,
  )
  const rims = new InstancedMesh(
    new BoxGeometry(0.4, 0.03, 0.56),
    new MeshBasicMaterial({ color: 0xffd873 }),
    MAX_ULT_SHOTS,
  )
  const burst = new InstancedMesh(
    new BoxGeometry(BURST_WIDTH, BURST_WIDTH, BURST_LENGTH),
    new MeshBasicMaterial({ color: BURST_COLOR }),
    MAX_ULT_SHOTS,
  )
  const meshes = [bullets, cards, rims, burst]
  for (const m of meshes) {
    m.frustumCulled = false
    m.count = 0
    scene.add(m)
  }

  // Unit strip along +z, from the start of the dash to the player.
  const strip = new PlaneGeometry(1, 1)
  strip.rotateX(-Math.PI / 2)
  strip.translate(0, 0, 0.5)
  const layers = [
    { width: 1.7, opacity: 0.35, color: 0x7fe6ff, y: 0.06 },
    { width: 0.35, opacity: 0.85, color: 0xffffff, y: 0.6 },
  ].map((l) => {
    const mat = new MeshBasicMaterial({
      color: l.color,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    })
    const mesh = new Mesh(strip, mat)
    mesh.visible = false
    scene.add(mesh)
    return { ...l, mesh, mat }
  })
  let spin = 0

  return {
    update(world, alpha, x, z, dt) {
      spin += dt * CARD_SPIN
      let nb = 0
      let nc = 0
      let nr = 0
      const isBurst = world.character?.ult?.kind === 'burst'
      for (let i = 0; i < world.ultShots.length; i++) {
        const s = world.ultShots[i]
        if (!s?.active) continue
        dummy.position.set(
          s.prevX + (s.x - s.prevX) * alpha,
          SHOT_HEIGHT,
          s.prevZ + (s.z - s.prevZ) * alpha,
        )
        dummy.rotation.y = s.card ? spin + i : Math.atan2(s.vx, s.vz)
        dummy.updateMatrix()
        if (s.card) {
          cards.setMatrixAt(nc, dummy.matrix)
          rims.setMatrixAt(nc++, dummy.matrix)
        } else if (isBurst) {
          if (Math.hypot(dummy.position.x - x, dummy.position.z - z) < BURST_MUZZLE) continue
          burst.setMatrixAt(nr++, dummy.matrix)
        } else bullets.setMatrixAt(nb++, dummy.matrix)
      }
      bullets.count = nb
      burst.count = nr
      if (nr > 0) burst.instanceMatrix.needsUpdate = true
      cards.count = rims.count = nc
      if (nb > 0) bullets.instanceMatrix.needsUpdate = true
      if (nc > 0) cards.instanceMatrix.needsUpdate = rims.instanceMatrix.needsUpdate = true

      const p = world.player
      const def = world.character?.ult
      let k = 0
      if (p.ultActive && def?.kind === 'dash') {
        const since = p.ultTime - ultFrameTime(def, def.endFrame)
        if (p.ultTime >= ultFrameTime(def, def.startFrame)) {
          k = since <= 0 ? 1 : Math.max(0, 1 - since / STREAK_FADE)
        }
      }
      const dx = x - p.ultX
      const dz = z - p.ultZ
      const len = Math.hypot(dx, dz)
      for (const l of layers) {
        l.mesh.visible = k > 0 && len > 0.05
        if (!l.mesh.visible) continue
        l.mesh.position.set(p.ultX, l.y, p.ultZ)
        l.mesh.rotation.y = Math.atan2(dx, dz)
        l.mesh.scale.set(l.width * k, 1, len)
        l.mat.opacity = l.opacity * k
      }
    },
    dispose() {
      for (const m of meshes) {
        m.removeFromParent()
        m.geometry.dispose()
        ;(m.material as MeshBasicMaterial).dispose()
        m.dispose()
      }
      for (const l of layers) {
        l.mesh.removeFromParent()
        l.mat.dispose()
      }
      strip.dispose()
    },
  }
}
