import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  type KeyframeTrack,
  LoopOnce,
  type Material,
  MeshLambertMaterial,
  MeshStandardMaterial,
  Object3D,
  type Scene,
  SkinnedMesh,
} from 'three'
import { type GLTF, GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import cowboyUrl from '../../art/characters/cowboy_game.glb?url'
import minerUrl from '../../art/characters/miner_game.glb?url'
import mysticUrl from '../../art/characters/mystic_game.glb?url'
import ninjaUrl from '../../art/characters/ninja_game.glb?url'
import pirateUrl from '../../art/characters/pirate_game.glb?url'
import ramboUrl from '../../art/characters/rambo_game.glb?url'
import trooperUrl from '../../art/characters/trooper_base_game.glb?url'
import knightUrl from '../../art/characters/zombie_knight_game.glb?url'
import walkerUrl from '../../art/characters/zombie_walker_game.glb?url'
import bundleUrl from '../../art/props/dynamite_bundle.glb?url'
import { FIXED_DT } from '../core/loop'
import type { World } from '../core/world'
import { CHARACTERS, type CharacterId, type CharacterModel, getCharacter } from '../data/characters'
import { enemyKinds } from '../data/enemies'
import type { UltDef } from '../data/ults'
import { type WeaponDef, type WeaponId, weaponList } from '../data/weapons'
import { activeUlt } from '../systems/ult'
import { effectiveFireRate } from '../systems/weaponStats'
import { BOSS_URLS } from './bossUrls'
import { type BossAssets, loadBossAssets } from './bossView'
import { type FileProgress, onFile } from './loadProgress'
import { type BundleTemplate, prepareBundle } from './ultBombView'
import { createWeaponView, loadWeaponAssets, WEAPON_URLS, type WeaponTemplate } from './weapons'

/** A character ready to clone: one skinned mesh, one material, animation clips by short name. */
export type CharacterTemplate = {
  root: Object3D
  clips: Map<string, AnimationClip>
}

export type CharacterAssets = {
  /** The Trooper (Soldado): also the fallback when another model is missing. */
  player: CharacterTemplate
  /** Every playable model that loaded (the Trooper included). */
  players: Map<CharacterModel, CharacterTemplate>
  /** Indexed like `enemyKinds` (null for bosses, which use `bossView.ts`). */
  zombies: (CharacterTemplate | null)[]
  /** Weapon models for the player's hand (empty if they failed to load). */
  weapons: Map<WeaponId, WeaponTemplate>
  /** Boss models (null if they failed to load). */
  boss: BossAssets | null
  /** Bombernite's giant dynamite bundle (null if it failed to load). */
  bundle: BundleTemplate | null
}

/** [provisional] Same "vibrant" color push as the map. */
const SATURATION = 1.15

/** Files the character assets download (for a loading bar). */
export const CHARACTER_URLS: readonly string[] = [
  trooperUrl,
  ninjaUrl,
  cowboyUrl,
  pirateUrl,
  mysticUrl,
  minerUrl,
  ramboUrl,
  walkerUrl,
  knightUrl,
  bundleUrl,
  ...WEAPON_URLS,
  ...BOSS_URLS,
]

/** Loads the game (decimated) versions of the player, zombie, weapon and boss models. */
export async function loadCharacterAssets(progress?: FileProgress): Promise<CharacterAssets> {
  const loader = new GLTFLoader()
  /** A new playable model that fails only logs: its character falls back to the Trooper. */
  const optional = (url: string) =>
    loader.loadAsync(url, onFile(progress, url)).catch((e: unknown) => {
      console.error(`Character model failed to load: ${url}`, e)
      return null
    })
  const [
    trooper,
    walker,
    knight,
    weapons,
    boss,
    ninja,
    cowboy,
    pirate,
    mystic,
    miner,
    rambo,
    bundle,
  ] = await Promise.all([
    loader.loadAsync(trooperUrl, onFile(progress, trooperUrl)),
    loader.loadAsync(walkerUrl, onFile(progress, walkerUrl)),
    loader.loadAsync(knightUrl, onFile(progress, knightUrl)),
    loadWeaponAssets(progress).catch((e: unknown) => {
      console.error('Weapon models failed to load', e)
      return new Map<WeaponId, WeaponTemplate>()
    }),
    loadBossAssets(progress).catch((e: unknown) => {
      console.error('Boss models failed to load', e)
      return null
    }),
    optional(ninjaUrl),
    optional(cowboyUrl),
    optional(pirateUrl),
    optional(mysticUrl),
    optional(minerUrl),
    optional(ramboUrl),
    optional(bundleUrl),
  ])
  const player = prepareCharacter(trooper)
  const players = new Map<CharacterModel, CharacterTemplate>([['trooper', player]])
  for (const [model, gltf] of [
    ['ninja', ninja],
    ['cowboy', cowboy],
    ['pirate', pirate],
    ['mystic', mystic],
    ['miner', miner],
    ['rambo', rambo],
  ] as const) {
    if (gltf) players.set(model, shareWeaponClips(prepareCharacter(gltf), player))
  }
  const byKind: Record<string, GLTF> = { walker, knight }
  return {
    player,
    players,
    zombies: enemyKinds.map((k) => {
      if (k.boss) return null
      const gltf = byKind[k.id]
      if (!gltf) throw new Error(`no model for zombie kind ${k.id}`)
      return prepareCharacter(gltf)
    }),
    weapons,
    boss,
    bundle: bundle && prepareBundle(bundle),
  }
}

/** Model of a character id ('trooper' for unknown ids). */
export function characterModel(id: CharacterId | null | undefined): CharacterModel {
  return (id ? getCharacter(id)?.model : undefined) ?? 'trooper'
}

/** Template of a character (the Trooper if its model is missing). */
export function characterTemplate(
  assets: CharacterAssets,
  id: CharacterId | null | undefined,
): CharacterTemplate {
  return assets.players.get(characterModel(id)) ?? assets.player
}

const hsl = { h: 0, s: 0, l: 0 }

/** Bones of props built into a character's hand (scale 0 = hidden). */
const HAND_PROP = /^hand_(card|puff|bomb)/

/**
 * Flattens every skinned part (one per material in glTF) into ONE skinned mesh with vertex
 * colors and a single Lambert material: one draw call per character instead of ~10-13.
 */
export function prepareCharacter(gltf: GLTF): CharacterTemplate {
  const parts: SkinnedMesh[] = []
  gltf.scene.traverse((o) => {
    if (o instanceof SkinnedMesh) parts.push(o)
  })
  const first = parts[0]
  if (!first) throw new Error('character has no skinned mesh')
  const mesh = mergeSkinned(parts, new MeshLambertMaterial({ vertexColors: true }))
  mesh.name = 'character'
  for (const p of parts) p.removeFromParent()

  // Built-in hand props (the Mystic's card, the Miner's dynamite) rest hidden; only their own clips
  // (lobby and ults) show them.
  gltf.scene.traverse((o) => {
    if (HAND_PROP.test(o.name)) o.scale.setScalar(0)
  })

  const clips = new Map<string, AnimationClip>()
  for (const clip of gltf.animations) {
    // "Trooper_run" / "Zombie_idle_a" -> "run" / "idle_a"
    clips.set(clip.name.replace(/^[^_]+_/, ''), clip)
  }
  return { root: gltf.scene, clips }
}

/**
 * Weapon clips a character's file does not have (weapons made after it) are borrowed from the
 * Trooper: every playable character has the same skeleton and proportions (agents/MODELS.md).
 */
function shareWeaponClips(to: CharacterTemplate, from: CharacterTemplate): CharacterTemplate {
  for (const [name, clip] of from.clips) {
    if (/^(hold|fire|reload)_/.test(name) && !to.clips.has(name)) to.clips.set(name, clip)
  }
  return to
}

/** Skinned parts of one skeleton merged into a mesh with vertex colors, added next to them. */
export function mergeSkinned(parts: SkinnedMesh[], material: Material): SkinnedMesh {
  const first = parts[0]
  if (!first) throw new Error('no skinned parts to merge')
  const geos: BufferGeometry[] = parts.map((part) => {
    const g = part.geometry.clone()
    const mat = (Array.isArray(part.material) ? part.material[0] : part.material) as Material
    const color = new Color(1, 1, 1)
    if (mat instanceof MeshStandardMaterial) color.copy(mat.color)
    color.getHSL(hsl)
    color.setHSL(hsl.h, Math.min(1, hsl.s * SATURATION), hsl.l)
    const count = g.getAttribute('position').count
    const colors = new Float32Array(count * 3)
    for (let i = 0; i < count; i++) {
      colors[i * 3] = color.r
      colors[i * 3 + 1] = color.g
      colors[i * 3 + 2] = color.b
    }
    for (const name of Object.keys(g.attributes)) {
      if (!['position', 'normal', 'skinIndex', 'skinWeight'].includes(name)) g.deleteAttribute(name)
    }
    g.setAttribute('color', new Float32BufferAttribute(colors, 3))
    g.clearGroups()
    return g.index ? g.toNonIndexed() : g
  })
  const merged = mergeGeometries(geos)
  if (!merged) throw new Error('character parts could not be merged')

  const mesh = new SkinnedMesh(merged, material)
  mesh.position.copy(first.position)
  mesh.quaternion.copy(first.quaternion)
  mesh.scale.copy(first.scale)
  first.parent?.add(mesh)
  mesh.bind(first.skeleton, first.bindMatrix)
  return mesh
}

export function cloneCharacter(t: CharacterTemplate): { root: Object3D; mesh: SkinnedMesh } {
  const root = cloneSkinned(t.root)
  let mesh: SkinnedMesh | null = null
  root.traverse((o) => {
    if (o instanceof SkinnedMesh) mesh = o
  })
  if (!mesh) throw new Error('cloned character has no mesh')
  return { root, mesh }
}

/** Bones of the upper body (shoot/hit play only there, so legs keep running). */
const UPPER = /^(spine|head|upper_arm|forearm|hand|weapon)/

function split(clip: AnimationClip, upper: boolean): AnimationClip {
  const c = clip.clone()
  c.tracks = c.tracks.filter((t) => UPPER.test(t.name.split('.')[0] ?? '') === upper)
  c.name = `${clip.name}_${upper ? 'upper' : 'lower'}`
  return c
}

// ---------------------------------------------------------------- Death smoke

/** Death clip length (40 frames at 24 fps) + time lying on the ground before poofing into smoke. */
const DEATH_CLIP_DURATION = 1.67
const CORPSE_GROUND_WAIT = 1.0
const CORPSE_DURATION = DEATH_CLIP_DURATION + CORPSE_GROUND_WAIT
/** Cartoon smoke puff emitted when a fallen character disappears. */
const SMOKE_PUFFS_PER_DEATH = 7
const MAX_SMOKE_PUFFS = 280
const SMOKE_LIFE = 0.7

type SmokePuff = {
  life: number
  maxLife: number
  x: number
  y: number
  z: number
  vx: number
  vy: number
  vz: number
  rx: number
  ry: number
  rz: number
  spin: number
  baseScale: number
}

export type DeathSmoke = {
  spawn(x: number, z: number, yaw: number): void
  update(dt: number): void
  clear(): void
}

/** Pooled death smoke puffs shared by the player and zombies (1 draw call, zero loop allocs). */
export function createDeathSmoke(scene: Scene): DeathSmoke {
  const smokeMesh = new InstancedMesh(
    new IcosahedronGeometry(0.24, 1),
    new MeshLambertMaterial({
      color: 0xf0f4f0,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
    }),
    MAX_SMOKE_PUFFS,
  )
  smokeMesh.frustumCulled = false
  smokeMesh.count = 0
  scene.add(smokeMesh)

  const smokePool: SmokePuff[] = Array.from({ length: MAX_SMOKE_PUFFS }, () => ({
    life: 0,
    maxLife: SMOKE_LIFE,
    x: 0,
    y: 0,
    z: 0,
    vx: 0,
    vy: 0,
    vz: 0,
    rx: 0,
    ry: 0,
    rz: 0,
    spin: 0,
    baseScale: 1,
  }))
  const smokeDummy = new Object3D()
  let smokeCursor = 0

  return {
    spawn(x, z, yaw) {
      // The death animation falls backward along (-sin(yaw), -cos(yaw)).
      const bx = -Math.sin(yaw)
      const bz = -Math.cos(yaw)
      const rx = Math.cos(yaw)
      const rz = -Math.sin(yaw)
      const cx = x + bx * 0.42
      const cz = z + bz * 0.42

      for (let k = 0; k < SMOKE_PUFFS_PER_DEATH; k++) {
        let puff: SmokePuff | null = null
        for (let step = 0; step < MAX_SMOKE_PUFFS; step++) {
          const idx = (smokeCursor + step) % MAX_SMOKE_PUFFS
          const candidate = smokePool[idx] as SmokePuff
          if (candidate.life <= 0) {
            puff = candidate
            smokeCursor = (idx + 1) % MAX_SMOKE_PUFFS
            break
          }
        }
        if (!puff) {
          puff = smokePool[smokeCursor] as SmokePuff
          smokeCursor = (smokeCursor + 1) % MAX_SMOKE_PUFFS
        }

        const along = (k / (SMOKE_PUFFS_PER_DEATH - 1)) * 0.85 + (Math.random() - 0.5) * 0.14
        const side = (Math.random() - 0.5) * 0.55
        const px = x + bx * along + rx * side
        const pz = z + bz * along + rz * side
        const ox = px - cx
        const oz = pz - cz
        const dist = Math.hypot(ox, oz) || 1
        const spread = 0.4 + Math.random() * 0.6
        const life = SMOKE_LIFE * (0.85 + Math.random() * 0.3)

        puff.life = life
        puff.maxLife = life
        puff.x = px
        puff.y = 0.18 + Math.random() * 0.22
        puff.z = pz
        puff.vx = (ox / dist) * spread + (Math.random() - 0.5) * 0.25
        puff.vy = 0.75 + Math.random() * 0.65
        puff.vz = (oz / dist) * spread + (Math.random() - 0.5) * 0.25
        puff.rx = Math.random() * Math.PI * 2
        puff.ry = Math.random() * Math.PI * 2
        puff.rz = Math.random() * Math.PI * 2
        puff.spin = (Math.random() - 0.5) * 4
        // Slightly larger puffs over the torso/head area.
        puff.baseScale = 0.75 + Math.random() * 0.45 + (k === 3 ? 0.25 : 0)
      }
    },
    update(dt) {
      const drag = Math.exp(-2.8 * dt)
      let visible = 0
      for (let i = 0; i < MAX_SMOKE_PUFFS; i++) {
        const p = smokePool[i] as SmokePuff
        if (p.life <= 0) continue
        p.life -= dt
        if (p.life <= 0) {
          p.life = 0
          continue
        }
        p.vx *= drag
        p.vz *= drag
        p.vy *= Math.exp(-0.9 * dt)
        p.x += p.vx * dt
        p.y += p.vy * dt
        p.z += p.vz * dt
        p.rx += p.spin * dt
        p.ry += p.spin * 0.7 * dt

        const u = 1 - p.life / p.maxLife
        // Quick cartoon pop-in, then smooth shrink to nothing as it rises.
        const envelope =
          u < 0.2 ? 0.25 + 0.9 * (1 - (1 - u / 0.2) ** 2) : 1.15 * (1 - ((u - 0.2) / 0.8) ** 1.5)
        const scale = Math.max(0.001, p.baseScale * envelope)

        smokeDummy.position.set(p.x, p.y, p.z)
        smokeDummy.rotation.set(p.rx, p.ry, p.rz)
        smokeDummy.scale.setScalar(scale)
        smokeDummy.updateMatrix()
        smokeMesh.setMatrixAt(visible++, smokeDummy.matrix)
      }
      smokeMesh.count = visible
      if (visible > 0) smokeMesh.instanceMatrix.needsUpdate = true
    },
    clear() {
      for (let i = 0; i < MAX_SMOKE_PUFFS; i++) (smokePool[i] as SmokePuff).life = 0
      smokeMesh.count = 0
    },
  }
}

// ---------------------------------------------------------------- Player

/**
 * What drives the player's animations: the run fills it from the world (`poseFromWorld`), the
 * lobby scripts it (idle with a pistol, a shot or a reload now and then). A change in `shots`
 * plays a shot; `reloadTimer` > 0 plays the reload; `hurtTimer` going up plays the hit.
 */
export type PlayerPose = {
  weapon: WeaponDef
  shots: number
  reloadTimer: number
  /** How long the whole reload takes (0 = the weapon's own time). */
  reloadTime: number
  /** Shots per second now (speeds the fire clips up to fit the fire interval). */
  fireRate: number
  hurtTimer: number
  died: boolean
  /** Muzzle flash on each shot (off in the lobby). */
  muzzleFlash: boolean
  /** Sliding on a frozen lake: the legs stop and the body wobbles for balance. */
  sliding: boolean
  /** Ult running (null = none): its def, time on its clip (s) and shots already out. */
  ult: UltDef | null
  /** Clip of it on screen: Bombernite's ult has one to aim and one to throw. */
  ultClip: string
  ultClipTime: number
  ultShots: number
  /** The gunner's ult is boosting him: tinted red. */
  raging: boolean
}

export function createPlayerPose(weapon: WeaponDef): PlayerPose {
  return {
    weapon,
    shots: 0,
    reloadTimer: 0,
    reloadTime: 0,
    fireRate: weapon.fireRate,
    hurtTimer: 0,
    died: false,
    muzzleFlash: true,
    sliding: false,
    ult: null,
    ultClip: '',
    ultClipTime: 0,
    ultShots: 0,
    raging: false,
  }
}

/** Fills `out` from the run (no allocation). `alpha`: render interpolation. */
export function poseFromWorld(world: World, out: PlayerPose, alpha = 1): PlayerPose {
  const p = world.player
  out.weapon = world.weapon
  out.shots = p.shots
  out.reloadTimer = p.reloadTimer
  out.reloadTime = p.reloadTime
  // With what it climbs while firing (Frenzy, Spin-up).
  out.fireRate = effectiveFireRate(world) * (1 + p.frenzy) * (1 + p.spin)
  out.sliding = p.sliding
  out.hurtTimer = p.hurtTimer
  out.died = world.round.phase === 'failed' && world.round.failReason === 'died'
  out.muzzleFlash = true
  out.ult = activeUlt(world)
  // The clip follows the sim's clock, so the shots always leave on their frames.
  out.ultClipTime = out.ult ? Math.max(0, p.ultTime - (1 - alpha) * FIXED_DT) * out.ult.speed : 0
  out.ultClip = out.ult?.clip ?? ''
  out.ultShots = p.ultShotsFired
  out.raging = p.rageTimer > 0
  const def = world.character?.ult
  if (p.ultAiming && def?.kind === 'bomb') {
    // Aiming: his looping clip, on the run's clock.
    out.ult = def
    out.ultClip = def.aimClip
    out.ultClipTime = ((world.tick + alpha) * FIXED_DT) % (def.aimFrames / 24)
    out.ultShots = 0
  }
  return out
}

export type PlayerView = {
  /** Updates the player model and animations. Returns false once the body has poofed into smoke. */
  update(world: World, x: number, z: number, yaw: number, dt: number, alpha?: number): boolean
  /** Same, driven by a pose (lobby). */
  updatePose(pose: PlayerPose, x: number, z: number, yaw: number, dt: number): boolean
  /** Removes the model and frees what this view created (not the shared template). */
  dispose(): void
}

/** Move speed (m/s) at which the run animation is fully on. */
const RUN_FULL_SPEED = 3
const BLEND_SPEED = 8
/** How fast John turns to each target during his ult (1/s). */
const ULT_TURN_SPEED = 22
/** Upper-body cross-fade speed (1/s): ~0.1 s between hold, fire, pump/bolt and reload. */
const UPPER_FADE_SPEED = 14
/** Face "bones" (scaled to 0/1 to swap eyes and mouth). Driven by code, not by the clips. */
const FACE = /^head_/
/** Seconds between blinks (random in this range) and how long the eyes stay closed. */
const BLINK_MIN = 2
const BLINK_MAX = 5
const BLINK_TIME = 0.2
/** Bones the small `hit` knock back may move while holding a weapon (arms keep the grip). */
const HIT_BONES = /^(spine|head)$/

/** Cycle after each shot (pump / bolt): character clip + weapon clip, played together. */
const CYCLE: Partial<Record<WeaponId, { character: string; weapon: string }>> = {
  shotgun: { character: 'pump_shotgun', weapon: 'pump_action' },
  shotgun_tactical: { character: 'pump_shotgun_tactical', weapon: 'pump_action' },
  shotgun_short: { character: 'pump_shotgun_short', weapon: 'pump_action' },
  sniper: { character: 'bolt_sniper', weapon: 'bolt_cycle' },
  springfield: { character: 'bolt_springfield', weapon: 'bolt_cycle' },
}

/**
 * Time (s) in each melee swing clip when the blade crosses dead-center in front during the
 * strike (after the wind-up): the "impact" frame, lined up with the sim's hit (`hitDelay`).
 * Measured from the `<id>_tip` (`axe_head`) path in `fire_<id>`; the default is for the
 * generic `melee` clip (hand in front). Re-measure when the clips change (agents/MODELS.md).
 */
const MELEE_IMPACT_DEFAULT = 0.19
const MELEE_IMPACT: Partial<Record<WeaponId, number>> = {
  knife: 0.114,
  katana: 0.197,
  axe: 0.295,
  cutlass: 0.197, // plays the katana clips (CLIP_SOURCE)
  pickaxe: 0.417, // the point on the ground, frame 10
}

/**
 * Weapons without their own character clips that borrow another weapon's (`hold_`, `fire_`,
 * `reload_`). The cutlass swings like the katana until it gets dedicated clips.
 */
const CLIP_SOURCE: Partial<Record<WeaponId, WeaponId>> = { cutlass: 'katana' }

const boneOf = (t: KeyframeTrack) => t.name.split('.')[0] ?? ''

/**
 * Upper-body version of a weapon clip, without face tracks. Upper bones the clip does not move
 * (reload and bolt leave the spine/head alone) get the hold pose, so cross-fades never snap.
 */
function weaponClip(clip: AnimationClip, hold: AnimationClip): AnimationClip {
  const c = split(clip, true)
  c.tracks = c.tracks.filter((t) => !FACE.test(boneOf(t)))
  const have = new Set(c.tracks.map((t) => t.name))
  for (const t of hold.tracks) {
    const bone = boneOf(t)
    if (have.has(t.name) || FACE.test(bone) || !UPPER.test(bone)) continue
    const size = t.getValueSize()
    const Track = t.constructor as new (
      name: string,
      times: number[],
      values: number[],
    ) => KeyframeTrack
    c.tracks.push(new Track(t.name, [0], Array.from(t.values.slice(0, size))))
  }
  return c
}

type WeaponActions = {
  hold: AnimationAction
  fire: AnimationAction
  reload: AnimationAction
  cycle: AnimationAction | null
}

export function createPlayerView(
  /** Scene or a holder group (the lobby puts the player on a platform). */
  parent: Object3D,
  t: CharacterTemplate,
  smoke?: DeathSmoke,
  weaponTemplates?: Map<WeaponId, WeaponTemplate>,
): PlayerView {
  const { root, mesh } = cloneCharacter(t)
  const material = (mesh.material as MeshLambertMaterial).clone()
  mesh.material = material
  parent.add(root)
  const mixer = new AnimationMixer(root)
  const clip = (name: string) => {
    const c = t.clips.get(name)
    if (!c) throw new Error(`player has no "${name}" animation`)
    return c
  }
  const once = (c: AnimationClip) => {
    const a = mixer.clipAction(c)
    a.setLoop(LoopOnce, 1)
    // Hold the last frame while fading out (a finished LoopOnce action would snap to rest).
    a.clampWhenFinished = true
    return a
  }

  // Lower body: idle <-> run by speed.
  const idleLower = mixer.clipAction(split(clip('idle'), false))
  const runLower = mixer.clipAction(split(clip('run'), false))

  // Upper body: one set of actions per weapon; exactly one action is the target at a time.
  const byWeapon = new Map<WeaponId, WeaponActions>()
  const upperAll: AnimationAction[] = []
  for (const w of weaponList) {
    const id = w.id
    const src = CLIP_SOURCE[id] ?? id
    const holdClip = t.clips.get(`hold_${src}`)
    const fireClip = t.clips.get(`fire_${src}`)
    const reloadClip = t.clips.get(`reload_${src}`)
    if (!holdClip || !fireClip) continue
    if (w.kind !== 'melee' && !reloadClip) continue
    const cycleName = CYCLE[id]?.character
    const cycleClip = cycleName ? t.clips.get(cycleName) : undefined
    const holdAction = mixer.clipAction(weaponClip(holdClip, holdClip))
    const reloadAction = reloadClip ? once(weaponClip(reloadClip, holdClip)) : holdAction
    const set: WeaponActions = {
      hold: holdAction,
      fire: once(weaponClip(fireClip, holdClip)),
      reload: reloadAction,
      cycle: cycleClip ? once(weaponClip(cycleClip, holdClip)) : null,
    }
    byWeapon.set(id, set)
    upperAll.push(set.hold, set.fire)
    if (reloadClip) upperAll.push(set.reload)
    if (set.cycle) upperAll.push(set.cycle)
  }
  // No weapon clips (old model): plain idle arms.
  const fallbackUpper = mixer.clipAction(weaponClip(clip('idle'), clip('idle')))
  upperAll.push(fallbackUpper)
  // Fallback for any melee weapon without dedicated `hold_<id>` / `fire_<id>` clips.
  const meleeClip = t.clips.get('melee')
  if (meleeClip) {
    const swing = once(weaponClip(meleeClip, clip('idle')))
    let usedFallback = false
    for (const w of weaponList) {
      if (w.kind !== 'melee' || byWeapon.has(w.id)) continue
      byWeapon.set(w.id, { hold: fallbackUpper, fire: swing, reload: fallbackUpper, cycle: null })
      usedFallback = true
    }
    if (usedFallback) upperAll.push(swing)
  }
  // Ults: whole-body clips, driven by hand from the pose's clip time (always paused).
  const ultActions = new Map<string, { upper: AnimationAction; lower: AnimationAction }>()
  for (const { ult } of CHARACTERS) {
    if (!ult) continue
    for (const name of ult.kind === 'bomb' ? [ult.aimClip, ult.clip] : [ult.clip]) {
      const c = t.clips.get(name)
      if (!c || ultActions.has(name)) continue
      const upper = once(weaponClip(c, clip('idle')))
      ultActions.set(name, { upper, lower: once(split(c, false)) })
      upperAll.push(upper)
    }
  }
  /** Bombernite's bundle in the hands: hidden once the thrown one takes over. */
  const handBombs: Object3D[] = []
  root.traverse((o) => {
    if (o.name.startsWith('hand_bomb_bundle')) handBombs.push(o)
  })
  const upperWeight = new Map<AnimationAction, number>(upperAll.map((a) => [a, 0]))

  const hitClip = split(clip('hit'), true)
  hitClip.tracks = hitClip.tracks.filter((tr) => HIT_BONES.test(boneOf(tr)))
  const hit = once(hitClip)
  hit.clampWhenFinished = false
  // Death keeps its face tracks: the dead face appears with the fall.
  const death = once(faceScaleOnly(clip('death')))

  const socket = root.getObjectByName('weaponR') ?? root.getObjectByName('weapon.R')
  const weaponView = socket && weaponTemplates ? createWeaponView(socket, weaponTemplates) : null
  const face = createFace(root)
  const setFace = face.set

  let move = 0
  let lastX = Number.NaN
  let lastZ = 0
  let lastHurt = 0
  let dead = false
  let corpseTimer = 0
  let poofed = false
  let weaponId: WeaponId | null = null
  let set: WeaponActions | null = null
  let target: AnimationAction = fallbackUpper
  let lastShots = 0
  let reloading = false
  let pendingCycle = false
  let cycleScale = 1
  let needsReset = true

  const startUpper = (a: AnimationAction, timeScale = 1) => {
    a.reset()
    a.timeScale = timeScale
    a.setEffectiveWeight(upperWeight.get(a) ?? 0)
    a.play()
    target = a
  }
  const finished = (a: AnimationAction) => a.paused || a.time >= a.getClip().duration - 1e-4

  /** Ult clip on screen, and how much of the legs it drives (0-1). */
  let ult: { upper: AnimationAction; lower: AnimationAction } | null = null
  let ultLegs = 0
  let lastUltShots = 0
  let ultYaw = 0

  const resetAlive = (pose: PlayerPose) => {
    ult?.lower.stop()
    ult = null
    ultLegs = 0
    death.stop()
    idleLower.play()
    runLower.play()
    for (const a of upperAll) {
      a.stop()
      upperWeight.set(a, 0)
    }
    weaponId = null
    set = null
    target = fallbackUpper
    upperWeight.set(fallbackUpper, 1)
    fallbackUpper.setEffectiveWeight(1).play()
    lastShots = pose.shots
    reloading = false
    pendingCycle = false
    move = 0
    lastX = Number.NaN
    lastHurt = 0
    corpseTimer = 0
    poofed = false
    root.visible = true
    setFace(true)
  }

  let slide = 0
  let slideTime = 0
  const updatePose = (pose: PlayerPose, x: number, z: number, yaw: number, dt: number): boolean => {
    root.position.set(x, 0, z)
    root.rotation.y = yaw

    const died = pose.died
    if (needsReset) {
      needsReset = false
      dead = died
      resetAlive(pose)
    }
    if (died !== dead) {
      dead = died
      if (dead) {
        mixer.stopAllAction()
        death.reset()
        death.setEffectiveWeight(1)
        death.play()
        mixer.update(0)
        corpseTimer = CORPSE_DURATION
        poofed = false
        root.visible = true
      } else {
        resetAlive(pose)
      }
    }

    if (dead) {
      material.emissive.setScalar(0)
      if (!poofed) {
        corpseTimer = Math.max(0, corpseTimer - dt)
        if (corpseTimer > 0) {
          mixer.update(dt)
        } else {
          poofed = true
          root.visible = false
          smoke?.spawn(x, z, yaw)
        }
      }
      return root.visible
    }

    // Lower body.
    const speed = Number.isNaN(lastX) || dt <= 0 ? 0 : Math.hypot(x - lastX, z - lastZ) / dt
    const k = Math.min(1, dt * BLEND_SPEED)
    move += ((pose.sliding ? 0 : Math.min(1, speed / RUN_FULL_SPEED)) - move) * k
    slide += ((pose.sliding && speed > RUN_SPEED_MIN ? 1 : 0) - slide) * k
    slideTime = slide > 0.01 ? slideTime + dt : 0
    root.rotation.z = Math.sin(slideTime * SLIDE_WOBBLE_SPEED) * SLIDE_WOBBLE * slide
    const ultNow = pose.ult ? (ultActions.get(pose.ultClip) ?? null) : null
    // John, Ryan and Bombernite walk during their ults: the legs run then. The clip drives the others.
    const legsGoal = ultNow
      ? pose.ult?.kind === 'bullets' || pose.ult?.kind === 'burst' || pose.ult?.kind === 'bomb'
        ? 1 - move
        : 1
      : 0
    ultLegs += (legsGoal - ultLegs) * Math.min(1, dt * UPPER_FADE_SPEED)
    idleLower.setEffectiveWeight((1 - move) * (1 - ultLegs))
    runLower.setEffectiveWeight(move * (1 - ultLegs))
    lastX = x
    lastZ = z

    const w = pose.weapon
    if (ultNow && pose.ult) {
      if (ult !== ultNow) {
        ult?.lower.stop()
        ult = ultNow
        lastUltShots = 0
        ultYaw = yaw
        startUpper(ult.upper)
        ult.lower.reset().play()
        if (pose.ult.weapon) weaponView?.equip(pose.ult.weapon)
        // Back from the ult: equips the real weapon again and holds it.
        weaponId = null
        set = null
        reloading = false
        pendingCycle = false
      }
      const time = Math.min(pose.ultClipTime, ult.upper.getClip().duration)
      for (const a of [ult.upper, ult.lower]) {
        a.paused = true
        a.time = time
      }
      if (pose.ultShots !== lastUltShots) {
        lastUltShots = pose.ultShots
        if (pose.ult.kind === 'bullets' || pose.ult.kind === 'burst') {
          weaponView?.play('fire', 2)
          weaponView?.flash()
        }
      }
      lastShots = pose.shots
      // John snaps to each target in the sim: turn him fast but smoothly.
      const turn = Math.atan2(Math.sin(yaw - ultYaw), Math.cos(yaw - ultYaw))
      ultYaw += turn * Math.min(1, dt * ULT_TURN_SPEED)
      root.rotation.y = ultYaw
    } else if (ult && ultLegs < 0.01) {
      ult.lower.stop()
      ult = null
    }
    ult?.lower.setEffectiveWeight(ultLegs)

    // Weapon swap: new model in the hand, back to its hold pose.
    if (!ultNow && w.id !== weaponId) {
      weaponId = w.id
      set = byWeapon.get(w.id) ?? null
      weaponView?.equip(w.id)
      reloading = false
      pendingCycle = false
      lastShots = pose.shots
      startUpper(set?.hold ?? fallbackUpper)
    }

    if (set) {
      // Reload: character and weapon clips together, stretched to the reload time.
      if (pose.reloadTimer > 0 && !reloading) {
        reloading = true
        pendingCycle = false
        const scale = set.reload.getClip().duration / (pose.reloadTime || w.reloadTime)
        startUpper(set.reload, scale)
        weaponView?.play('reload', scale)
      } else if (pose.reloadTimer === 0 && reloading) {
        reloading = false
        if (target === set.reload) startUpper(set.hold)
      }

      // Shot: recoil (+ pump/bolt after it), sped up to fit the fire interval.
      if (pose.shots < lastShots) lastShots = pose.shots // run restarted
      if (pose.shots !== lastShots) {
        lastShots = pose.shots
        if (w.kind === 'melee') {
          // Line the swing's impact frame up with the moment the sim applies the hit.
          const rate = pose.fireRate
          const hitDelay = w.hitDelay * (w.fireRate / rate)
          const impact = MELEE_IMPACT[w.id] ?? MELEE_IMPACT_DEFAULT
          startUpper(set.fire, impact / Math.max(0.01, hitDelay))
          pendingCycle = false
        } else if (!reloading) {
          const cycle = CYCLE[w.id]
          const fireLen = set.fire.getClip().duration
          const cycleLen = set.cycle?.getClip().duration ?? 0
          const scale = Math.max(1, (fireLen + cycleLen) * pose.fireRate)
          startUpper(set.fire, scale)
          weaponView?.play('fire', scale)
          if (pose.muzzleFlash) weaponView?.flash()
          pendingCycle = !!(cycle && set.cycle)
          cycleScale = scale
        }
      }
      if (target === set.fire && finished(set.fire)) {
        if (pendingCycle && set.cycle) {
          pendingCycle = false
          startUpper(set.cycle, cycleScale)
          const name = CYCLE[w.id]?.weapon
          if (name) weaponView?.play(name, cycleScale)
        } else {
          startUpper(set.hold)
        }
      } else if (set.cycle && target === set.cycle && finished(set.cycle)) {
        startUpper(set.hold)
      }
    }

    // Upper-body cross-fade: the target goes to 1, everything else to 0 (then stops).
    const fk = Math.min(1, dt * UPPER_FADE_SPEED)
    for (const a of upperAll) {
      const cur = upperWeight.get(a) ?? 0
      const goal = a === target ? 1 : 0
      const next = cur + (goal - cur) * fk
      const wgt = goal === 0 && next < 0.01 ? 0 : next
      upperWeight.set(a, wgt)
      if (wgt === 0) {
        if (a.isRunning() || a.paused) a.stop()
      } else {
        if (!a.isRunning() && !a.paused) a.play()
        a.setEffectiveWeight(wgt)
      }
    }

    if (pose.hurtTimer > lastHurt) hit.reset().setEffectiveWeight(0.6).play()
    lastHurt = pose.hurtTimer

    // Invulnerability blink after a hit: white flash.
    const flash = pose.hurtTimer > 0 && Math.floor(pose.hurtTimer * 16) % 2 === 0
    if (flash) material.emissive.setScalar(0.6)
    else material.emissive.setRGB(pose.raging ? 0.3 : 0, 0, 0) // the gunner's ult: glowing red
    mixer.update(dt)
    if (pose.ult?.kind === 'bomb' && pose.ultShots > 0) {
      for (const b of handBombs) b.scale.setScalar(0)
    }
    weaponView?.update(dt)
    // Laser sight mod: a beam as long as the shot's range, off while reloading or swapping.
    const laserOn = !ultNow && w.special?.laser === true && pose.reloadTimer === 0
    weaponView?.laser(yaw, laserOn ? w.projectileSpeed * w.projectileLifetime : 0)

    // Blink now and then (after the mixer, which no longer touches the face bones).
    face.blink(dt)
    return true
  }

  const worldPose = createPlayerPose(weaponList[0] as WeaponDef)
  return {
    update(world, x, z, yaw, dt, alpha = 1) {
      return updatePose(poseFromWorld(world, worldPose, alpha), x, z, yaw, dt)
    },
    updatePose,
    dispose() {
      mixer.stopAllAction()
      mixer.uncacheRoot(root)
      root.removeFromParent()
      weaponView?.dispose()
      material.dispose()
    },
  }
}

/** Sets a character's face to eyes open, mouth alive and dead face hidden (e.g. for portraits). */
export function openFace(root: Object3D): void {
  createFace(root).set(true)
}

/**
 * The face "bones" (eyes open / closed, wink, mouth, dead face) driven by code, and the blink now
 * and then (every 2-5 s). Call `blink(dt)` after the mixer, which no longer touches them.
 */
function createFace(root: Object3D) {
  const f = {
    open: root.getObjectByName('head_eyes_open'),
    openL: root.getObjectByName('head_eye_open_L'),
    closed: root.getObjectByName('head_eyes_blink'),
    winkL: root.getObjectByName('head_eye_wink_L'),
    mouth: root.getObjectByName('head_mouth_alive'),
    dead: root.getObjectByName('head_face_dead'),
  }
  let blinkIn = BLINK_MIN
  let blinkLeft = 0
  const set = (eyesOpen: boolean) => {
    f.open?.scale.setScalar(eyesOpen ? 1 : 0)
    f.openL?.scale.setScalar(1)
    f.closed?.scale.setScalar(eyesOpen ? 0 : 1)
    f.winkL?.scale.setScalar(0)
    f.mouth?.scale.setScalar(1)
    f.dead?.scale.setScalar(0)
  }
  return {
    set,
    blink(dt: number) {
      blinkIn -= dt
      if (blinkIn <= 0) {
        blinkLeft = BLINK_TIME
        blinkIn = BLINK_MIN + Math.random() * (BLINK_MAX - BLINK_MIN)
      }
      blinkLeft = Math.max(0, blinkLeft - dt)
      set(blinkLeft === 0)
    },
  }
}

// ---------------------------------------------------------------- Lobby

/**
 * Copy of a whole-body clip where the face "bones" keep only their scale tracks (eyes open /
 * closed, wink). Some clips also key the face nodes' position with bad values (an eye flies off
 * the head); the run never plays face tracks, the lobby plays these clips whole.
 */
/** Copy of a clip without any face track (the code drives the face). */
function withoutFace(clip: AnimationClip): AnimationClip {
  const c = clip.clone()
  c.tracks = c.tracks.filter((tr) => !FACE.test(boneOf(tr)))
  return c
}

function faceScaleOnly(clip: AnimationClip): AnimationClip {
  const c = clip.clone()
  c.tracks = c.tracks.filter((tr) => !FACE.test(boneOf(tr)) || tr.name.endsWith('.scale'))
  return c
}

export type LobbyCharacterView = {
  update(dt: number): void
  /** Plays a one-shot clip (e.g. `lobby_scan`) and goes back to the base loop. False if missing. */
  playOneShot(name: string): boolean
  readonly playing: boolean
  dispose(): void
}

/** Cross-fade between the lobby loop and a one-shot (s). */
const LOBBY_FADE = 0.3

/**
 * The player in the lobby: the same model, weapon socket and face code as the run, playing the
 * lobby clips made for it in the template (`lobby_idle` loop with the rifle; `lobby_rifle_up`,
 * `lobby_scan` one-shots; see agents/MODELS.md). Whole-body clips: no upper/lower split. During
 * a one-shot its own face tracks play (the wink); in the loop the code blinks.
 */
export function createLobbyCharacterView(
  parent: Object3D,
  t: CharacterTemplate,
  weaponTemplates: Map<WeaponId, WeaponTemplate> | undefined,
  options: { weapon: WeaponId; loop: string; fallbackLoop: string },
): LobbyCharacterView {
  const { root, mesh } = cloneCharacter(t)
  const material = (mesh.material as MeshLambertMaterial).clone()
  mesh.material = material
  parent.add(root)
  const mixer = new AnimationMixer(root)
  const loopSource = t.clips.get(options.loop) ?? t.clips.get(options.fallbackLoop)
  const loopClip = loopSource ? withoutFace(loopSource) : undefined
  const oneShots = new Map<string, AnimationClip>()
  const loop = loopClip ? mixer.clipAction(loopClip) : null
  loop?.play()
  const socket = root.getObjectByName('weaponR') ?? root.getObjectByName('weapon.R')
  const weaponView = socket && weaponTemplates ? createWeaponView(socket, weaponTemplates) : null
  weaponView?.equip(options.weapon)
  const face = createFace(root)
  face.set(true)
  let current: AnimationAction | null = null

  return {
    get playing() {
      return current !== null
    },
    playOneShot(name) {
      const source = t.clips.get(name)
      if (!source || !loop || current) return false
      let clip = oneShots.get(name)
      if (!clip) {
        clip = faceScaleOnly(source)
        oneShots.set(name, clip)
      }
      const a = mixer.clipAction(clip)
      a.setLoop(LoopOnce, 1)
      a.clampWhenFinished = true
      a.reset().play()
      // The weapon's own part of it, if it has one (`m60_lobby_<x>`: the ammo belt in his hand).
      weaponView?.play(name, 1)
      loop.crossFadeTo(a, LOBBY_FADE, false)
      current = a
      return true
    },
    update(dt) {
      mixer.update(dt)
      weaponView?.update(dt)
      if (current && loop) {
        const left = current.getClip().duration - current.time
        if (left <= LOBBY_FADE && !loop.isRunning()) {
          loop.reset().play()
          current.crossFadeTo(loop, Math.max(0.01, left), false)
        }
        if (left <= 1e-3 || !current.isRunning()) {
          current.stop()
          current = null
          loop.setEffectiveWeight(1)
          face.set(true)
        }
      }
      if (!current) face.blink(dt)
    },
    dispose() {
      mixer.stopAllAction()
      for (const c of [loopClip, ...oneShots.values()]) if (c) mixer.uncacheClip(c)
      mixer.uncacheRoot(root)
      root.removeFromParent()
      weaponView?.dispose()
      material.dispose()
    },
  }
}

// ---------------------------------------------------------------- Zombies

export type ZombiesView = {
  update(world: World, alpha: number, dt: number, focusX: number, focusZ: number): void
}

type ZombieInstance = {
  root: Object3D
  mixer: AnimationMixer
  actions: Map<string, AnimationAction>
  current: AnimationAction | null
}

type SlotState = {
  wasActive: boolean
  spawnId: number
  kind: number
  hp: number
  yaw: number
  x: number
  z: number
}

type CorpseSlot = {
  inst: ZombieInstance
  timer: number
  x: number
  z: number
  yaw: number
}

/** Dedicated corpse pool per zombie kind, decoupled from live enemy slots. */
const CORPSE_POOL_PER_KIND = 40
/** Only live zombies near the camera update their animation (others keep their pose). */
const ANIM_RANGE_X = 24
const ANIM_RANGE_Z = 20
const RUN_SPEED_MIN = 0.4
/** Sliding on ice: how far (rad) and how fast (rad/s) the body rocks from side to side. */
const SLIDE_WOBBLE = 0.2
const SLIDE_WOBBLE_SPEED = 11
const FADE = 0.2

function makeZombieInstance(scene: Scene, t: CharacterTemplate): ZombieInstance {
  const { root } = cloneCharacter(t)
  root.visible = false
  scene.add(root)
  const mixer = new AnimationMixer(root)
  const actions = new Map<string, AnimationAction>()
  for (const [name, c] of t.clips) {
    const a = mixer.clipAction(c)
    if (name === 'death' || name === 'hit') {
      a.setLoop(LoopOnce, 1)
      a.clampWhenFinished = name === 'death'
    }
    actions.set(name, a)
  }
  return { root, mixer, actions, current: null }
}

export function createZombiesView(
  scene: Scene,
  world: World,
  kinds: readonly (CharacterTemplate | null)[],
  sharedSmoke?: DeathSmoke,
): ZombiesView {
  const count = world.enemies.length
  const pools: (ZombieInstance[] | null)[] = kinds.map((t) =>
    t ? Array.from({ length: count }, () => makeZombieInstance(scene, t)) : null,
  )
  const corpsePools: (CorpseSlot[] | null)[] = kinds.map((t) =>
    t
      ? Array.from({ length: CORPSE_POOL_PER_KIND }, () => ({
          inst: makeZombieInstance(scene, t),
          timer: 0,
          x: 0,
          z: 0,
          yaw: 0,
        }))
      : null,
  )
  const corpseCursors = kinds.map(() => 0)
  const slots: SlotState[] = Array.from({ length: count }, () => ({
    wasActive: false,
    spawnId: 0,
    kind: 0,
    hp: 0,
    yaw: 0,
    x: 0,
    z: 0,
  }))

  const ownsSmoke = !sharedSmoke
  const smoke = sharedSmoke ?? createDeathSmoke(scene)
  let lastTick = world.tick

  const spawnCorpse = (kind: number, x: number, z: number, yaw: number, fx: number, fz: number) => {
    const pool = corpsePools[kind]
    if (!pool || pool.length === 0) return
    let cursor = corpseCursors[kind] ?? 0
    let slot: CorpseSlot | null = null
    for (let step = 0; step < pool.length; step++) {
      const idx = (cursor + step) % pool.length
      const candidate = pool[idx] as CorpseSlot
      if (candidate.timer <= 0) {
        slot = candidate
        cursor = (idx + 1) % pool.length
        break
      }
    }
    if (!slot) {
      slot = pool[cursor] as CorpseSlot
      cursor = (cursor + 1) % pool.length
      if (
        slot.timer > 0 &&
        Math.abs(slot.x - fx) < ANIM_RANGE_X &&
        Math.abs(slot.z - fz) < ANIM_RANGE_Z
      ) {
        smoke.spawn(slot.x, slot.z, slot.yaw)
      }
    }
    corpseCursors[kind] = cursor

    slot.timer = CORPSE_DURATION
    slot.x = x
    slot.z = z
    slot.yaw = yaw
    const inst = slot.inst
    inst.root.visible = true
    inst.root.position.set(x, 0, z)
    inst.root.rotation.y = yaw
    inst.mixer.stopAllAction()
    inst.current = null
    const death = inst.actions.get('death')
    if (death) {
      death.reset()
      death.setEffectiveWeight(1)
      death.play()
      inst.current = death
      inst.mixer.update(0)
    }
  }

  const switchTo = (inst: ZombieInstance, name: string, offset = 0) => {
    const next = inst.actions.get(name)
    if (!next || next === inst.current) return
    next.reset()
    next.time = offset
    next.setEffectiveWeight(1)
    next.play()
    if (inst.current) inst.current.crossFadeTo(next, FADE, false)
    inst.current = next
  }

  return {
    update(world, alpha, dt, fx, fz) {
      // Run restarted: clear live slots, corpses and smoke instead of triggering death animations.
      if (world.tick < lastTick) {
        for (let i = 0; i < count; i++) {
          const s = slots[i] as SlotState
          const inst = pools[s.kind]?.[i]
          if (inst) inst.root.visible = false
          s.wasActive = false
          s.spawnId = 0
        }
        for (const pool of corpsePools) {
          if (!pool) continue
          for (const c of pool) {
            c.timer = 0
            c.inst.root.visible = false
          }
        }
        smoke.clear()
      }
      lastTick = world.tick

      const p = world.player
      for (let i = 0; i < count; i++) {
        const e = world.enemies[i]
        const s = slots[i] as SlotState
        if (!e) continue

        const replaced = s.wasActive && e.active && e.spawnId !== s.spawnId
        const died = (s.wasActive && !e.active) || replaced
        if (died) {
          // Spawn an independent corpse so reusing slot `i` never cancels the death animation.
          const old = pools[s.kind]?.[i]
          if (old) old.root.visible = false
          spawnCorpse(s.kind, s.x, s.z, s.yaw, fx, fz)
        }

        const spawned = (!s.wasActive && e.active) || replaced
        if (spawned) {
          s.spawnId = e.spawnId
          s.kind = e.kind
          s.hp = e.hp
          s.x = e.x
          s.z = e.z
          s.yaw = Math.atan2(p.x - e.x, p.z - e.z)
          const inst = pools[e.kind]?.[i]
          if (inst) {
            inst.mixer.stopAllAction()
            inst.current = null
            // Start in the movement pose right away and evaluate frame 0 even off-screen.
            switchTo(inst, p.hidden ? 'walk' : 'run', ((i * 0.37) % 1) * 0.8)
            inst.mixer.update(0)
          }
        }
        s.wasActive = e.active

        const inst = pools[s.kind]?.[i]
        if (!inst) continue

        if (e.active) {
          const x = e.prevX + (e.x - e.prevX) * alpha
          const z = e.prevZ + (e.z - e.prevZ) * alpha
          const vx = (e.x - e.prevX) * 60
          const vz = (e.z - e.prevZ) * 60
          const speed = Math.hypot(vx, vz)
          if (e.attacking) {
            // Faces who it attacks: the player, or a dev ally bot that is closer.
            let tx = p.x
            let tz = p.z
            let best = Math.hypot(p.x - x, p.z - z)
            for (const b of world.bots) {
              if (!b.active) continue
              const d = Math.hypot(b.x - x, b.z - z)
              if (d < best) {
                best = d
                tx = b.x
                tz = b.z
              }
            }
            s.yaw = Math.atan2(tx - x, tz - z)
          } else if (e.sliding && !p.hidden) {
            // Carried by the ice, still looking at who it wants to reach.
            s.yaw = Math.atan2(p.x - x, p.z - z)
          } else if (speed > RUN_SPEED_MIN) s.yaw = Math.atan2(vx, vz)
          s.x = x
          s.z = z
          inst.root.visible = true
          inst.root.position.set(x, 0, z)
          inst.root.rotation.y = s.yaw
          // Sliding on ice: rocks for balance, each zombie out of step with the others.
          inst.root.rotation.z =
            e.sliding && speed > RUN_SPEED_MIN
              ? Math.sin((world.tick / 60) * SLIDE_WOBBLE_SPEED + i * 1.7) * SLIDE_WOBBLE
              : 0

          if (e.attacking) switchTo(inst, 'attack')
          else if (speed > RUN_SPEED_MIN && !e.sliding) switchTo(inst, p.hidden ? 'walk' : 'run')
          else if (!spawned) switchTo(inst, i % 2 === 0 ? 'idle_a' : 'idle_b')
          // Fire ticks every step: only a real hit (more than a sliver of HP) plays the flinch.
          const minHit = e.burnTimer > 0 ? Math.max(e.maxHp, 1) * 0.02 : 1e-6
          if (!spawned && e.hp < s.hp - minHit) {
            const hit = inst.actions.get('hit')
            if (hit && !hit.isRunning()) hit.reset().setEffectiveWeight(0.8).play()
          }
          s.hp = e.hp

          if (Math.abs(s.x - fx) < ANIM_RANGE_X && Math.abs(s.z - fz) < ANIM_RANGE_Z) {
            inst.mixer.update(dt)
          }
        } else {
          inst.root.visible = false
        }
      }

      // Independent corpses: always finish falling, stay on the ground, then poof into smoke.
      for (const pool of corpsePools) {
        if (!pool) continue
        for (let i = 0; i < pool.length; i++) {
          const c = pool[i] as CorpseSlot
          if (c.timer <= 0) continue
          c.timer = Math.max(0, c.timer - dt)
          if (c.timer > 0) {
            c.inst.root.visible = true
            c.inst.mixer.update(dt)
          } else {
            c.inst.root.visible = false
            if (Math.abs(c.x - fx) < ANIM_RANGE_X && Math.abs(c.z - fz) < ANIM_RANGE_Z) {
              smoke.spawn(c.x, c.z, c.yaw)
            }
          }
        }
      }

      if (ownsSmoke) smoke.update(dt)
    },
  }
}
