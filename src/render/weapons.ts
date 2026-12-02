import {
  AdditiveBlending,
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  IcosahedronGeometry,
  LoopOnce,
  type Material,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import rifleUrl from '../../art/weapons/assault_rifle.glb?url'
import axeUrl from '../../art/weapons/axe.glb?url'
import katanaUrl from '../../art/weapons/katana.glb?url'
import knifeUrl from '../../art/weapons/knife.glb?url'
import pistolUrl from '../../art/weapons/pistol.glb?url'
import shotgunUrl from '../../art/weapons/shotgun.glb?url'
import smgUrl from '../../art/weapons/smg.glb?url'
import sniperUrl from '../../art/weapons/sniper.glb?url'
import type { WeaponId } from '../data/weapons'
import { loadGltfWithProgress, vibrant } from './mapAssets'

/** A weapon model ready to clone, with its own clips by short name (`fire`, `reload`, ...). */
export type WeaponTemplate = {
  root: Object3D
  clips: Map<string, AnimationClip>
}

/** Weapons with a 3D model attached to `weapon.R` (guns + melee). */
const URLS: Partial<Record<WeaponId, string>> = {
  pistol: pistolUrl,
  assault_rifle: rifleUrl,
  smg: smgUrl,
  shotgun: shotgunUrl,
  sniper: sniperUrl,
  knife: knifeUrl,
  katana: katanaUrl,
  axe: axeUrl,
}

const weaponCache = new Map<WeaponId, Promise<WeaponTemplate>>()

/** Loads and caches a single weapon model (Lambert materials, like the map). */
export function loadWeaponTemplate(
  id: WeaponId,
  onProgress?: (fraction: number) => void,
): Promise<WeaponTemplate | null> {
  const url = URLS[id]
  if (!url) {
    onProgress?.(1)
    return Promise.resolve(null)
  }
  const existing = weaponCache.get(id)
  if (existing) {
    return existing.then((t) => {
      onProgress?.(1)
      return t
    })
  }
  const loader = new GLTFLoader()
  const promise = loadGltfWithProgress(loader, url, onProgress).then((gltf) => {
    vibrant(gltf.scene)
    const clips = new Map<string, AnimationClip>()
    // "assault_rifle_fire" -> "fire", "shotgun_pump_action" -> "pump_action"
    for (const c of gltf.animations) clips.set(c.name.slice(id.length + 1), c)
    return { root: gltf.scene, clips }
  })
  weaponCache.set(id, promise)
  promise.catch(() => weaponCache.delete(id))
  return promise
}

/** Loads all weapon models (Lambert materials, like the map), reusing any already cached. */
export async function loadWeaponAssets(
  onProgress?: (fraction: number) => void,
): Promise<Map<WeaponId, WeaponTemplate>> {
  const ids = Object.keys(URLS) as WeaponId[]
  const progress = ids.map(() => 0)
  const emit = () => {
    if (!onProgress) return
    let sum = 0
    for (const p of progress) sum += p
    onProgress(ids.length > 0 ? sum / ids.length : 1)
  }
  const templates = await Promise.all(
    ids.map((id, i) =>
      loadWeaponTemplate(id, (f) => {
        progress[i] = f
        emit()
      }),
    ),
  )
  const out = new Map<WeaponId, WeaponTemplate>()
  ids.forEach((id, i) => {
    const t = templates[i]
    if (t) out.set(id, t)
  })
  onProgress?.(1)
  return out
}

/** Muzzle flash: visible for this long after each shot. */
const FLASH_TIME = 0.05

type Held = {
  root: Object3D
  mixer: AnimationMixer
  actions: Map<string, AnimationAction>
  muzzle: Object3D | null
}

export type WeaponView = {
  /** Shows this weapon in the hand (hides the others). */
  equip(id: WeaponId): void
  /**
   * One-shot weapon clip (`fire`, `reload`, `pump_action`, `bolt_cycle`) at this speed, together
   * with its companions named `<name>_<part>` (the pistol's `fire_slide`).
   */
  play(name: string, timeScale: number): void
  /** Starts the muzzle flash. */
  flash(): void
  update(dt: number): void
  /** Releases weapon mixers and flash resources owned by this instance (leaves templates intact). */
  dispose(): void
}

/**
 * Every weapon is cloned once and attached to the hand socket (`weapon.R`, "weaponR" in
 * Three.js): in Blender the weapon sits on that bone with an identity transform (grip in the
 * hand, barrel forward). Only the equipped one is visible.
 */
export function createWeaponView(
  socket: Object3D,
  templates: Map<WeaponId, WeaponTemplate>,
): WeaponView {
  const held = new Map<WeaponId, Held>()
  for (const [id, t] of templates) {
    const root = t.root.clone(true)
    // The glTF keeps the bone in Blender axes (+Z up, -Y forward) while the weapon file was
    // converted to +Y up: rotate it back so the identity attach from Blender holds.
    root.rotation.x = Math.PI / 2
    root.visible = false
    socket.add(root)
    const mixer = new AnimationMixer(root)
    const actions = new Map<string, AnimationAction>()
    for (const [name, clip] of t.clips) {
      const a = mixer.clipAction(clip)
      a.setLoop(LoopOnce, 1)
      actions.set(name, a)
    }
    held.set(id, { root, mixer, actions, muzzle: root.getObjectByName(`${id}_muzzle`) ?? null })
  }

  const flashMesh = new Mesh(
    new IcosahedronGeometry(0.07, 0),
    new MeshBasicMaterial({
      color: 0xffd25a,
      transparent: true,
      opacity: 0.95,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  )
  flashMesh.visible = false
  const tmp = new Vector3()
  let current: Held | null = null
  let flashTimer = 0

  return {
    equip(id) {
      const next = held.get(id) ?? null
      if (next === current) return
      if (current) {
        current.root.visible = false
        current.mixer.stopAllAction()
      }
      current = next
      if (!current) return
      current.root.visible = true
      // The flash rides on the muzzle so it follows the recoil.
      flashMesh.removeFromParent()
      ;(current.muzzle ?? current.root).add(flashMesh)
      tmp.set(0, 0, 0)
      flashMesh.position.copy(tmp)
    },
    play(name, timeScale) {
      if (!current) return
      // One clip per moving part at a time: a new one replaces the previous.
      for (const [clipName, a] of current.actions) {
        const part = clipName === name || clipName.startsWith(`${name}_`)
        if (!part) {
          a.stop()
          continue
        }
        a.reset()
        a.timeScale = timeScale
        a.play()
      }
    },
    flash() {
      flashTimer = FLASH_TIME
      flashMesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      flashMesh.scale.setScalar(0.8 + Math.random() * 0.6)
    },
    update(dt) {
      current?.mixer.update(dt)
      flashTimer = Math.max(0, flashTimer - dt)
      flashMesh.visible = flashTimer > 0
    },
    dispose() {
      for (const h of held.values()) {
        h.mixer.stopAllAction()
        h.mixer.uncacheRoot(h.root)
        h.root.removeFromParent()
      }
      held.clear()
      current = null
      flashMesh.removeFromParent()
      flashMesh.geometry.dispose()
      ;(flashMesh.material as Material).dispose()
    },
  }
}
