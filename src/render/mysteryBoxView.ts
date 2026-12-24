import {
  AdditiveBlending,
  type AnimationAction,
  AnimationClip,
  AnimationMixer,
  Box3,
  Group,
  LoopOnce,
  LoopRepeat,
  type Material,
  Mesh,
  type Object3D,
  PointLight,
  Quaternion,
  type Scene,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import crateUrl from '../../art/props/ammo_crate.glb?url'
import type { World } from '../core/world'
import { BOX_ROLL_TIME } from '../data/box'
import type { WeaponId } from '../data/weapons'
import { boxBlock } from '../systems/box'
import { vibrant } from './mapAssets'
import type { WeaponTemplate } from './weapons'

export type MysteryBoxView = { update(world: World, dt: number): void }

const MELEE = new Set<WeaponId>(['knife', 'katana', 'axe', 'cutlass', 'pickaxe'])

/** [provisional] Prize length under the item anchor (its own scale grows it during the roulette). */
const PRIZE_LENGTH = 0.6
const PRIZE_MAX_UPSCALE = 3

/** [provisional] Warm light inside the crate: full when open, a slow pulse when it can be opened. */
const LIGHT_COLOR = 0xffc46b
const LIGHT_OPEN = 4
const LIGHT_IDLE = 0.9
const LIGHT_RANGE = 4.5
/** Prize floats this long (s) after it went to the player's hand, then the crate closes. */
const HOVER_AFTER = 0.6

/** Parts with their own light look (keep the glTF material: transparency / glow). */
const isLightPart = (o: Object3D) =>
  o.name.startsWith('ammo_crate_beam') || o.name.startsWith('ammo_crate_glow')

/**
 * Each clip split per track (node + property). A clip only animates some of them
 * (`crate_item_hover` moves the prize but not its scale, the lid or the light), so starting it
 * must leave the rest where the last clip put them instead of snapping back to the rest pose.
 */
type SplitClip = { duration: number; parts: Map<string, AnimationAction> }

type Phase = 'closed' | 'rolling' | 'hover' | 'retract'

/**
 * Mystery Box (ammo crate model) on `world.map.box`, driven by the simulated roll (`world.box`):
 * - closed at rest;
 * - `crate_roulette` follows the roll timer (pauses with the game) while the weapons swap on the
 *   `roulette_swap_frames` and the real prize shows on `roulette_prize_frame`;
 * - when the weapon goes to the player's hand the prize floats a moment and `crate_retract`
 *   closes the crate.
 * A warm point light (always in the scene, only its intensity changes, so no shader recompile
 * on phones) lights the box. Loads in the background; nothing shows until the .glb is in.
 */
export function createMysteryBoxView(
  scene: Scene,
  world: World,
  weapons: Map<WeaponId, WeaponTemplate>,
): MysteryBoxView {
  const spot = world.map.box
  let ready: {
    mixer: AnimationMixer
    clips: Map<string, SplitClip>
    glow: Object3D | null
    swapFrames: number[]
    prizeFrame: number
    fps: number
  } | null = null
  const models = new Map<WeaponId, Object3D>()
  let shown: Object3D | null = null
  /** Action currently driving each track. */
  const playing = new Map<string, AnimationAction>()

  const light = new PointLight(LIGHT_COLOR, 0, LIGHT_RANGE, 2)
  if (spot) {
    light.position.set(spot.x, 0.55, spot.z)
    scene.add(light)
  }

  const show = (id: WeaponId | null) => {
    const next = id ? (models.get(id) ?? null) : null
    if (next === shown) return
    if (shown) shown.visible = false
    if (next) next.visible = true
    shown = next
  }

  const play = (name: string, loop: boolean): number => {
    const clip = ready?.clips.get(name)
    if (!clip) return 0
    for (const [track, action] of clip.parts) {
      const prev = playing.get(track)
      if (prev && prev !== action) prev.stop()
      action.reset()
      action.setLoop(loop ? LoopRepeat : LoopOnce, loop ? Number.POSITIVE_INFINITY : 1)
      action.play()
      playing.set(track, action)
    }
    return clip.duration
  }

  /** Sets every track of a playing clip to time `t` (the roulette follows the sim timer). */
  const seek = (name: string, t: number) => {
    const clip = ready?.clips.get(name)
    if (!clip) return
    for (const action of clip.parts.values()) action.time = Math.min(t, clip.duration)
  }

  let phase: Phase = 'closed'
  let phaseTime = 0
  let phaseLength = 0
  let shownOpened = -1
  let prize: WeaponId | null = null
  let swapIndex = 0
  let pulse = 0

  /** Closed crate: end of `crate_retract` (lid shut, prize sunk, light off). */
  const close = () => {
    const d = play('crate_retract', false)
    seek('crate_retract', d)
    ready?.mixer.update(0)
    show(null)
    phase = 'closed'
  }

  if (spot) {
    new GLTFLoader()
      .loadAsync(crateUrl)
      .then((gltf) => {
        const root = gltf.scene
        const cache = new Map<Material, Material>()
        root.traverse((o) => {
          if (!(o instanceof Mesh)) return
          if (isLightPart(o) || (o.parent && isLightPart(o.parent))) {
            // Light column / inner glow: additive, never hides what is behind it.
            const mats = Array.isArray(o.material) ? o.material : [o.material]
            for (const m of mats) {
              m.transparent = true
              m.depthWrite = false
              m.blending = AdditiveBlending
            }
            return
          }
          vibrant(o, cache)
          o.castShadow = true
          o.receiveShadow = true
        })
        root.position.set(spot.x, 0, spot.z)
        root.rotation.y = spot.yaw
        scene.add(root)

        const body = root.getObjectByName('ammo_crate')
        const item = root.getObjectByName('ammo_crate_item')
        if (!body || !item) throw new Error('ammo_crate.glb: missing ammo_crate / ammo_crate_item')
        const extras = body.userData as {
          roulette_swap_frames?: number[]
          roulette_prize_frame?: number
          fps?: number
        }
        for (const [id, t] of weapons) {
          const m = prizeModel(id, t)
          item.add(m)
          models.set(id, m)
        }
        const mixer = new AnimationMixer(root)
        const clips = new Map<string, SplitClip>()
        for (const clip of gltf.animations) {
          const parts = new Map<string, AnimationAction>()
          for (const track of clip.tracks) {
            const action = mixer.clipAction(
              new AnimationClip(`${clip.name}:${track.name}`, clip.duration, [track]),
            )
            action.clampWhenFinished = true
            parts.set(track.name, action)
          }
          clips.set(clip.name, { duration: clip.duration, parts })
        }
        ready = {
          mixer,
          clips,
          glow: root.getObjectByName('ammo_crate_glow') ?? null,
          swapFrames: extras.roulette_swap_frames ?? [],
          prizeFrame: extras.roulette_prize_frame ?? 93,
          fps: extras.fps ?? 24,
        }
        // The .glb rest pose is the open crate: start closed.
        close()
      })
      .catch((e: unknown) => console.error('Mystery box model failed to load', e))
  }

  return {
    update(world, dt) {
      if (!ready) return
      const box = world.box
      // First frame / new run (play again): closed, no roll shown.
      if (shownOpened < 0 || box.opened < shownOpened) {
        if (phase !== 'closed') close()
        shownOpened = box.timer > 0 ? box.opened - 1 : box.opened
      }
      if (box.opened !== shownOpened && box.timer > 0 && box.prize) {
        shownOpened = box.opened
        prize = box.prize.weapon
        swapIndex = 0
        show(null)
        play('crate_roulette', false)
        phase = 'rolling'
      }

      if (phase === 'rolling') {
        const elapsed = BOX_ROLL_TIME - box.timer
        seek('crate_roulette', elapsed)
        const frame = elapsed * ready.fps
        const frames = ready.swapFrames
        while (swapIndex < frames.length && frame >= (frames[swapIndex] ?? 0)) {
          const f = frames[swapIndex] ?? 0
          show(f >= ready.prizeFrame ? prize : randomWeapon(world, shown))
          swapIndex++
        }
        ready.mixer.update(0)
        if (box.timer <= 0) {
          show(prize)
          play('crate_item_hover', true)
          phase = 'hover'
          phaseTime = 0
        }
      } else {
        ready.mixer.update(dt)
        phaseTime += dt
        if (phase === 'hover' && phaseTime >= HOVER_AFTER) {
          phaseLength = play('crate_retract', false)
          phase = 'retract'
          phaseTime = 0
        } else if (phase === 'retract' && phaseTime >= phaseLength) {
          show(null)
          phase = 'closed'
        }
      }

      // Light: follows the inner glow when open; a slow pulse while it can be opened.
      const glow = ready.glow ? Math.min(1, ready.glow.scale.x) : 0
      let intensity = glow * LIGHT_OPEN
      if (phase === 'closed') {
        const block = boxBlock(world)
        if (block === null || block === 'far') {
          pulse += dt
          intensity = Math.max(intensity, LIGHT_IDLE * (0.6 + 0.4 * Math.sin(pulse * 3)))
        }
      }
      light.intensity = intensity
    },
  }
}

/** A weapon of today's pool for a roulette swap (not the one shown now). Render only. */
function randomWeapon(world: World, current: Object3D | null): WeaponId | null {
  const pool = world.boxPool
  const now = current?.userData.weapon as WeaponId | undefined
  for (let i = 0; i < 4; i++) {
    const e = pool[Math.floor(Math.random() * pool.length)]
    if (e && e.weapon !== now) return e.weapon
  }
  return pool[0]?.weapon ?? null
}

const box = new Box3()
const size = new Vector3()
const center = new Vector3()
const turn = new Quaternion()
const axisX = new Vector3(1, 0, 0)
const axisY = new Vector3(0, 1, 0)

/**
 * A weapon lying on its side for the box: barrel/tip toward +X, flat side to the camera (+Z),
 * centered on the anchor and scaled to a readable length (a pistol or knife alone is tiny).
 * Weapon files are +Y up with the barrel toward +Z; guns are thin along X, knife/axe along Y.
 */
function prizeModel(id: WeaponId, t: WeaponTemplate): Object3D {
  const model = cloneSkinned(t.root)
  model.quaternion.setFromAxisAngle(axisY, Math.PI / 2)
  if (MELEE.has(id)) model.quaternion.premultiply(turn.setFromAxisAngle(axisX, Math.PI / 2))
  model.updateMatrixWorld(true)
  box.setFromObject(model)
  box.getSize(size)
  box.getCenter(center)
  const scale = Math.min(PRIZE_MAX_UPSCALE, Math.max(1, PRIZE_LENGTH / Math.max(size.x, 1e-3)))
  model.scale.setScalar(scale)
  model.position.copy(center).multiplyScalar(-scale)
  const holder = new Group()
  holder.userData.weapon = id
  holder.add(model)
  holder.visible = false
  return holder
}
