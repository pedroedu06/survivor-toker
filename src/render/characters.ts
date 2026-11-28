import {
  type AnimationAction,
  type AnimationClip,
  AnimationMixer,
  type BufferGeometry,
  Color,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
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
import trooperUrl from '../../art/characters/trooper_base_game.glb?url'
import knightUrl from '../../art/characters/zombie_knight_game.glb?url'
import walkerUrl from '../../art/characters/zombie_walker_game.glb?url'
import type { World } from '../core/world'
import { enemyKinds } from '../data/enemies'

/** A character ready to clone: one skinned mesh, one material, animation clips by short name. */
export type CharacterTemplate = {
  root: Object3D
  clips: Map<string, AnimationClip>
}

export type CharacterAssets = {
  player: CharacterTemplate
  /** Indexed like `enemyKinds` (walker, knight). */
  zombies: CharacterTemplate[]
}

/** [provisional] Same "vibrant" color push as the map. */
const SATURATION = 1.15

/** Loads the game (decimated) versions of the player and zombie models. */
export async function loadCharacterAssets(): Promise<CharacterAssets> {
  const loader = new GLTFLoader()
  const [trooper, walker, knight] = await Promise.all([
    loader.loadAsync(trooperUrl),
    loader.loadAsync(walkerUrl),
    loader.loadAsync(knightUrl),
  ])
  const byKind: Record<string, GLTF> = { walker, knight }
  return {
    player: prepare(trooper),
    zombies: enemyKinds.map((k) => {
      const gltf = byKind[k.id]
      if (!gltf) throw new Error(`no model for zombie kind ${k.id}`)
      return prepare(gltf)
    }),
  }
}

const hsl = { h: 0, s: 0, l: 0 }

/**
 * Flattens every skinned part (one per material in glTF) into ONE skinned mesh with vertex
 * colors and a single Lambert material: one draw call per character instead of ~10-13.
 */
function prepare(gltf: GLTF): CharacterTemplate {
  const parts: SkinnedMesh[] = []
  gltf.scene.traverse((o) => {
    if (o instanceof SkinnedMesh) parts.push(o)
  })
  const first = parts[0]
  if (!first) throw new Error('character has no skinned mesh')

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

  const mesh = new SkinnedMesh(merged, new MeshLambertMaterial({ vertexColors: true }))
  mesh.name = 'character'
  mesh.position.copy(first.position)
  mesh.quaternion.copy(first.quaternion)
  mesh.scale.copy(first.scale)
  first.parent?.add(mesh)
  mesh.bind(first.skeleton, first.bindMatrix)
  for (const p of parts) p.removeFromParent()

  const clips = new Map<string, AnimationClip>()
  for (const clip of gltf.animations) {
    // "Trooper_run" / "Zombie_idle_a" -> "run" / "idle_a"
    clips.set(clip.name.replace(/^[^_]+_/, ''), clip)
  }
  return { root: gltf.scene, clips }
}

function cloneCharacter(t: CharacterTemplate): { root: Object3D; mesh: SkinnedMesh } {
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

export type PlayerView = {
  /** Updates the player model and animations. Returns false once the body has poofed into smoke. */
  update(world: World, x: number, z: number, yaw: number, dt: number): boolean
}

/** Move speed (m/s) at which the run animation is fully on. */
const RUN_FULL_SPEED = 3
const BLEND_SPEED = 8

export function createPlayerView(
  scene: Scene,
  t: CharacterTemplate,
  smoke?: DeathSmoke,
): PlayerView {
  const { root, mesh } = cloneCharacter(t)
  const material = (mesh.material as MeshLambertMaterial).clone()
  mesh.material = material
  scene.add(root)
  const mixer = new AnimationMixer(root)
  const clip = (name: string) => {
    const c = t.clips.get(name)
    if (!c) throw new Error(`player has no "${name}" animation`)
    return c
  }
  const play = (c: AnimationClip, weight: number) => {
    const a = mixer.clipAction(c)
    a.setEffectiveWeight(weight)
    a.play()
    return a
  }
  const idleLower = play(split(clip('idle'), false), 1)
  const idleUpper = play(split(clip('idle'), true), 1)
  const runLower = play(split(clip('run'), false), 0)
  const runUpper = play(split(clip('run'), true), 0)
  const shootUpper = play(split(clip('shoot'), true), 0)
  const hit = mixer.clipAction(split(clip('hit'), true))
  hit.setLoop(LoopOnce, 1)
  const death = mixer.clipAction(clip('death'))
  death.setLoop(LoopOnce, 1)
  death.clampWhenFinished = true
  const loops: AnimationAction[] = [idleLower, idleUpper, runLower, runUpper, shootUpper]

  let move = 0
  let shoot = 0
  let lastX = Number.NaN
  let lastZ = 0
  let lastHurt = 0
  let dead = false
  let corpseTimer = 0
  let poofed = false

  return {
    update(world, x, z, yaw, dt) {
      const p = world.player
      root.position.set(x, 0, z)
      root.rotation.y = yaw

      const died = world.round.phase === 'failed' && world.round.failReason === 'died'
      if (died !== dead) {
        dead = died
        if (dead) {
          for (const a of loops) a.stop()
          hit.stop()
          death.reset()
          death.setEffectiveWeight(1)
          death.play()
          mixer.update(0)
          corpseTimer = CORPSE_DURATION
          poofed = false
          root.visible = true
        } else {
          death.stop()
          for (const a of loops) a.play()
          corpseTimer = 0
          poofed = false
          root.visible = true
          move = 0
          shoot = 0
          lastX = Number.NaN
          lastHurt = 0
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

      const speed = Number.isNaN(lastX) || dt <= 0 ? 0 : Math.hypot(x - lastX, z - lastZ) / dt
      const k = Math.min(1, dt * BLEND_SPEED)
      move += (Math.min(1, speed / RUN_FULL_SPEED) - move) * k
      const firing = world.round.phase === 'active' && !p.hidden
      shoot += ((firing ? 1 : 0) - shoot) * k
      idleLower.setEffectiveWeight(1 - move)
      runLower.setEffectiveWeight(move)
      idleUpper.setEffectiveWeight((1 - move) * (1 - shoot))
      runUpper.setEffectiveWeight(move * (1 - shoot))
      shootUpper.setEffectiveWeight(shoot)
      if (p.hurtTimer > lastHurt) hit.reset().play()
      lastHurt = p.hurtTimer
      lastX = x
      lastZ = z

      // Invulnerability blink after a hit: white flash.
      const flash = p.hurtTimer > 0 && Math.floor(p.hurtTimer * 16) % 2 === 0
      material.emissive.setScalar(flash ? 0.6 : 0)
      mixer.update(dt)
      return true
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
  kinds: CharacterTemplate[],
  sharedSmoke?: DeathSmoke,
): ZombiesView {
  const count = world.enemies.length
  const pools: ZombieInstance[][] = kinds.map((t) =>
    Array.from({ length: count }, () => makeZombieInstance(scene, t)),
  )
  const corpsePools: CorpseSlot[][] = kinds.map((t) =>
    Array.from({ length: CORPSE_POOL_PER_KIND }, () => ({
      inst: makeZombieInstance(scene, t),
      timer: 0,
      x: 0,
      z: 0,
      yaw: 0,
    })),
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
          if (e.attacking) s.yaw = Math.atan2(p.x - x, p.z - z)
          else if (speed > RUN_SPEED_MIN) s.yaw = Math.atan2(vx, vz)
          s.x = x
          s.z = z
          inst.root.visible = true
          inst.root.position.set(x, 0, z)
          inst.root.rotation.y = s.yaw

          if (e.attacking) switchTo(inst, 'attack')
          else if (speed > RUN_SPEED_MIN) switchTo(inst, p.hidden ? 'walk' : 'run')
          else if (!spawned) switchTo(inst, i % 2 === 0 ? 'idle_a' : 'idle_b')
          if (!spawned && e.hp < s.hp - 1e-6) {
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
