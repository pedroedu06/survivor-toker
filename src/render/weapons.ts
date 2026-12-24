import {
  AdditiveBlending,
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  BoxGeometry,
  IcosahedronGeometry,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  SkinnedMesh,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import ak47Url from '../../art/weapons/ak47.glb?url'
import rifleUrl from '../../art/weapons/assault_rifle.glb?url'
import axeUrl from '../../art/weapons/axe.glb?url'
import cutlassUrl from '../../art/weapons/cutlass.glb?url'
import katanaUrl from '../../art/weapons/katana.glb?url'
import knifeUrl from '../../art/weapons/knife.glb?url'
import m60Url from '../../art/weapons/m60.glb?url'
import m1911Url from '../../art/weapons/m1911.glb?url'
import pickaxeUrl from '../../art/weapons/pickaxe.glb?url'
import pistolUrl from '../../art/weapons/pistol.glb?url'
import revolverUrl from '../../art/weapons/revolver.glb?url'
import scarUrl from '../../art/weapons/scar.glb?url'
import shotgunUrl from '../../art/weapons/shotgun.glb?url'
import shotgunShortUrl from '../../art/weapons/shotgun_short.glb?url'
import shotgunTacticalUrl from '../../art/weapons/shotgun_tactical.glb?url'
import smgUrl from '../../art/weapons/smg.glb?url'
import sniperUrl from '../../art/weapons/sniper.glb?url'
import springfieldUrl from '../../art/weapons/springfield.glb?url'
import uziUrl from '../../art/weapons/uzi.glb?url'
import type { WeaponId } from '../data/weapons'
import { type FileProgress, onFile } from './loadProgress'
import { vibrant } from './mapAssets'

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
  m1911: m1911Url,
  revolver: revolverUrl,
  ak47: ak47Url,
  scar: scarUrl,
  uzi: uziUrl,
  shotgun_tactical: shotgunTacticalUrl,
  shotgun_short: shotgunShortUrl,
  springfield: springfieldUrl,
  cutlass: cutlassUrl,
  m60: m60Url,
  pickaxe: pickaxeUrl,
}

/** Files the weapon models download (for a loading bar). */
export const WEAPON_URLS: readonly string[] = Object.values(URLS)

/** Loads all weapon models (Lambert materials, like the map). */
export async function loadWeaponAssets(
  progress?: FileProgress,
): Promise<Map<WeaponId, WeaponTemplate>> {
  const loader = new GLTFLoader()
  const ids = Object.keys(URLS) as WeaponId[]
  const gltfs = await Promise.all(
    ids.map((id) => {
      const url = URLS[id] ?? ''
      return loader.loadAsync(url, onFile(progress, url))
    }),
  )
  const out = new Map<WeaponId, WeaponTemplate>()
  ids.forEach((id, i) => {
    const gltf = gltfs[i]
    if (!gltf) return
    vibrant(gltf.scene)
    const clips = new Map<string, AnimationClip>()
    // "assault_rifle_fire" -> "fire", "shotgun_pump_action" -> "pump_action"
    for (const c of gltf.animations) clips.set(c.name.slice(id.length + 1), c)
    out.set(id, { root: gltf.scene, clips })
  })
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
  /**
   * Laser sight (weapon mod): a red beam from the muzzle along the aim (yaw, as the player's),
   * `length` m long. Off when `length` <= 0. Call after `update`, so it follows the recoil.
   */
  laser(yaw: number, length: number): void
  update(dt: number): void
  /** Frees what this view created (flash mesh, mixers); the weapon clones go with the socket. */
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
    // Not `clone(true)`: the M60's ammo belt has bones, and each copy needs its own.
    const root = cloneSkinned(t.root)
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
  // Laser sight: one thin additive box, stretched along +Z, laid in the world (not on the bone,
  // whose axes swing with the animation) and placed from the muzzle every frame.
  const laserGeometry = new BoxGeometry(0.035, 0.035, 1)
  laserGeometry.translate(0, 0, 0.5)
  const laserMesh = new Mesh(
    laserGeometry,
    new MeshBasicMaterial({
      color: 0xff2a2a,
      transparent: true,
      opacity: 0.75,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  )
  laserMesh.visible = false
  laserMesh.frustumCulled = false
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
    laser(yaw, length) {
      if (!current || length <= 0 || !current.root.visible) {
        laserMesh.visible = false
        return
      }
      if (!laserMesh.parent) {
        let top: Object3D = socket
        while (top.parent) top = top.parent
        top.add(laserMesh)
      }
      const from = current.muzzle ?? current.root
      from.updateWorldMatrix(true, false)
      from.getWorldPosition(tmp)
      laserMesh.position.copy(tmp)
      laserMesh.rotation.set(0, yaw, 0)
      laserMesh.scale.set(1, 1, length)
      laserMesh.visible = true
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
        h.root.traverse((o) => {
          if (o instanceof SkinnedMesh) o.skeleton.dispose() // its bone texture
        })
        h.root.removeFromParent()
      }
      flashMesh.removeFromParent()
      laserMesh.removeFromParent()
      laserGeometry.dispose()
      ;(laserMesh.material as MeshBasicMaterial).dispose()
      flashMesh.geometry.dispose()
      ;(flashMesh.material as MeshBasicMaterial).dispose()
    },
  }
}
