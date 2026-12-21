import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type Material,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  type Scene,
  SkinnedMesh,
} from 'three'
import type { GLTF } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { FIXED_DT } from '../core/loop'
import type { World } from '../core/world'
import { bombBoomTime, bombReleaseTime } from '../data/ults'
import { mergeSkinned } from './characters'

export type BundleTemplate = { root: Object3D; explode: AnimationClip }

export type UltBombView = {
  /** `dt` already slowed by the ult. */
  update(world: World, alpha: number, dt: number): void
  dispose(): void
}

/** Frames of `DynamiteBundle_explode` (24 fps): the blast, and where the clip is at the release. */
const FPS = 24
const BOOM_FRAME = 30
const RELEASE_FRAME = 4
/** Middle of the bundle (m): it tumbles around it. */
const HALF = 0.48
/** The one in his hands is this small; it grows in the air. */
const HAND_SCALE = 0.24
/** The bundle in the hands when it leaves them (`throw_bundle`, frame 17). */
const HAND_Y = 0.5
const HAND_FORWARD = 0.26
const TURNS = 1
const FLOOR_GAP = 0.08
/** Fire is drawn unlit, so it glows at night. */
const GLOW = /Fire|Flash/

/** Two skinned meshes on one skeleton: the lit bundle and smoke, and the glowing fire. */
export function prepareBundle(gltf: GLTF): BundleTemplate | null {
  const lit: SkinnedMesh[] = []
  const glow: SkinnedMesh[] = []
  gltf.scene.traverse((o) => {
    if (!(o instanceof SkinnedMesh)) return
    const mat = (Array.isArray(o.material) ? o.material[0] : o.material) as Material
    ;(mat instanceof MeshStandardMaterial && GLOW.test(mat.name) ? glow : lit).push(o)
  })
  const explode = gltf.animations.find((a) => a.name.endsWith('_explode'))
  if (!explode || lit.length === 0 || glow.length === 0) {
    console.error('The dynamite bundle has no blast animation or parts')
    return null
  }
  const solid = mergeSkinned(lit, new MeshLambertMaterial({ vertexColors: true }))
  const fire = mergeSkinned(glow, new MeshBasicMaterial({ vertexColors: true }))
  solid.castShadow = true
  for (const m of [solid, fire]) m.frustumCulled = false
  for (const p of [...lit, ...glow]) p.removeFromParent()
  return { root: gltf.scene, explode }
}

/** Height of the throw at `u` (0-1), for a throw this long (m). The aim arc draws the same curve. */
export function throwHeight(u: number, distance: number): number {
  return HAND_Y * (1 - u) + HALF * u + 4 * u * (1 - u) * (1.1 + distance * 0.18)
}

/** Bombernite's bundle after it leaves his hands: flight, swelling on the ground and the blast. */
export function createUltBombView(scene: Scene, t: BundleTemplate): UltBombView {
  const pivot = new Object3D()
  t.root.position.y = -HALF
  pivot.add(t.root)
  pivot.visible = false
  scene.add(pivot)
  const mixer = new AnimationMixer(t.root)
  const action: AnimationAction = mixer.clipAction(t.explode)
  action.play()
  action.paused = true
  const length = t.explode.duration - 1e-3

  /** Seconds since the throw, as drawn. Runs on by itself after the blast (-1 = nothing). */
  let time = -1

  return {
    update(world, alpha, dt) {
      const b = world.ultBomb
      const def = world.character?.ult
      if (def?.kind !== 'bomb' || b.time === 0) {
        time = -1
        pivot.visible = false
        return
      }
      const failed = world.round.phase === 'failed'
      if (b.active && !failed) time = Math.max(0, b.time - (1 - alpha) * FIXED_DT)
      else if (time >= 0) time += dt // after the blast, or the run ended with it in the air
      const release = bombReleaseTime(def)
      if (time < release) {
        pivot.visible = false
        return
      }
      const fly = time - release
      const boom = bombBoomTime(def)
      // The clip runs so its blast falls exactly on the sim's.
      const u = Math.min(1, fly / def.flyTime)
      const clip =
        time < boom
          ? RELEASE_FRAME / FPS +
            ((time - release) / (boom - release)) * ((BOOM_FRAME - RELEASE_FRAME) / FPS)
          : BOOM_FRAME / FPS + (time - boom)
      if (clip >= length) {
        time = -1
        pivot.visible = false
        return
      }
      pivot.visible = true
      const dx = b.x - b.fromX
      const dz = b.z - b.fromZ
      const dist = Math.hypot(dx, dz)
      const hand = dist > 0 ? Math.min(HAND_FORWARD, dist) * (1 - u) : 0
      pivot.position.set(
        b.fromX + dx * u + (dist > 0 ? (dx / dist) * hand : 0),
        // The blast's ground ring stays clear of the wooden floor.
        throwHeight(u, dist) + (time < boom ? 0 : FLOOR_GAP),
        b.fromZ + dz * u + (dist > 0 ? (dz / dist) * hand : 0),
      )
      pivot.rotation.order = 'YXZ'
      pivot.rotation.set(u * TURNS * Math.PI * 2, dist > 0 ? Math.atan2(dx, dz) : 0, 0)
      const grow = Math.min(1, u * 1.25)
      pivot.scale.setScalar(HAND_SCALE + (1 - HAND_SCALE) * grow * (2 - grow))
      action.time = clip
      mixer.update(0)
    },
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(t.root)
      pivot.removeFromParent()
    },
  }
}
