import { type AnimationAction, AnimationMixer, LoopOnce, type Object3D, type Scene } from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MAX_BOSS_ROCKS, type World } from '../core/world'
import { KIND_BRUTE } from '../data/enemies'
import { BOSS_ATTACK_NONE, BOSS_ATTACK_SLAM, BOSS_ATTACK_THROW } from '../systems/boss'
import {
  type CharacterTemplate,
  cloneCharacter,
  type DeathSmoke,
  prepareCharacter,
} from './characters'
import { bossBruteUrl, bruteRockUrl } from './bossUrls'
import { type FileProgress, onFile } from './loadProgress'
import { vibrant } from './mapAssets'

/** Files downloaded for the Zombie Brute and its thrown boulder (for the loading bar). */
export { BOSS_URLS } from './bossUrls'

export type BossAssets = {
  brute: CharacterTemplate
  rock: Object3D
}

export type BossView = {
  update(world: World, alpha: number, dt: number): void
  dispose(): void
}

/** Small dedicated pool for Zombie Brutes (5.85k tris each — never allocated per enemy slot). */
const BRUTE_POOL_SIZE = 2
/** Death clip is 48 frames at 24 fps (2.0 s) + brief hold on the ground before poofing into smoke. */
const BRUTE_CORPSE_DURATION = 3.2
const MOVE_SPEED_MIN = 0.2
const FADE = 0.16
const ROCK_FLIGHT_Y = 1.1
const ROCK_SPIN_X = 3.2
const ROCK_SPIN_Z = 2.1

type BruteInstance = {
  root: Object3D
  heldRock: Object3D | null
  mixer: AnimationMixer
  actions: Map<string, AnimationAction>
  current: AnimationAction | null
  currentName: string
  mode: 'free' | 'live' | 'corpse'
  slot: number
  spawnId: number
  hp: number
  x: number
  z: number
  yaw: number
  lastAttack: number
  corpseTimer: number
}

/** Loads the Zombie Brute game model and its thrown rock prop (vibrant Lambert materials). */
export async function loadBossAssets(progress?: FileProgress): Promise<BossAssets> {
  const loader = new GLTFLoader()
  const [bruteGltf, rockGltf] = await Promise.all([
    loader.loadAsync(bossBruteUrl, onFile(progress, bossBruteUrl)),
    loader.loadAsync(bruteRockUrl, onFile(progress, bruteRockUrl)),
  ])
  vibrant(rockGltf.scene)
  return {
    brute: prepareCharacter(bruteGltf),
    rock: rockGltf.scene,
  }
}

function makeBruteInstance(scene: Scene, assets: BossAssets): BruteInstance {
  const { root } = cloneCharacter(assets.brute)
  root.visible = false
  scene.add(root)

  const socket = root.getObjectByName('rock_socket')
  let heldRock: Object3D | null = null
  if (socket) {
    heldRock = assets.rock.clone(true)
    heldRock.rotation.x = Math.PI / 2
    heldRock.visible = false
    socket.add(heldRock)
  }

  const mixer = new AnimationMixer(root)
  const actions = new Map<string, AnimationAction>()
  for (const [name, clip] of assets.brute.clips) {
    const action = mixer.clipAction(clip)
    if (name === 'death' || name === 'slam' || name === 'throw' || name === 'hit') {
      action.setLoop(LoopOnce, 1)
      action.clampWhenFinished = name !== 'hit'
    }
    actions.set(name, action)
  }

  return {
    root,
    heldRock,
    mixer,
    actions,
    current: null,
    currentName: '',
    mode: 'free',
    slot: -1,
    spawnId: 0,
    hp: 0,
    x: 0,
    z: 0,
    yaw: 0,
    lastAttack: BOSS_ATTACK_NONE,
    corpseTimer: 0,
  }
}

/**
 * Renders active Zombie Brutes (small pool of 2) and their in-flight boulders (`world.bossRocks`,
 * pool of 8), reusing the shared death smoke on corpse cleanup.
 */
export function createBossView(
  scene: Scene,
  world: World,
  assets: BossAssets,
  smoke?: DeathSmoke | null,
): BossView {
  const pool: BruteInstance[] = Array.from({ length: BRUTE_POOL_SIZE }, () =>
    makeBruteInstance(scene, assets),
  )
  const rockCount = Math.max(MAX_BOSS_ROCKS, world.bossRocks.length)
  const rockMeshes: Object3D[] = Array.from({ length: rockCount }, () => {
    const mesh = assets.rock.clone(true)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })

  let lastTick = world.tick

  const switchTo = (inst: BruteInstance, name: string, time = 0, forceRestart = false) => {
    const next = inst.actions.get(name)
    if (!next) return
    if (!forceRestart && next === inst.current) return
    next.reset()
    next.time = Math.min(time, Math.max(0, next.getClip().duration - 1e-4))
    next.setEffectiveWeight(1)
    next.play()
    if (inst.current && inst.current !== next) inst.current.crossFadeTo(next, FADE, false)
    inst.current = next
    inst.currentName = name
  }

  const startCorpse = (inst: BruteInstance) => {
    inst.mode = 'corpse'
    inst.slot = -1
    inst.spawnId = 0
    inst.lastAttack = BOSS_ATTACK_NONE
    inst.corpseTimer = BRUTE_CORPSE_DURATION
    if (inst.heldRock) inst.heldRock.visible = false
    inst.root.visible = true
    inst.root.position.set(inst.x, 0, inst.z)
    inst.root.rotation.y = inst.yaw
    inst.mixer.stopAllAction()
    inst.current = null
    inst.currentName = ''
    const death = inst.actions.get('death')
    if (death) {
      death.reset()
      death.setEffectiveWeight(1)
      death.play()
      inst.current = death
      inst.currentName = 'death'
      inst.mixer.update(0)
    }
  }

  const resetAll = () => {
    for (const inst of pool) {
      inst.mode = 'free'
      inst.slot = -1
      inst.spawnId = 0
      inst.lastAttack = BOSS_ATTACK_NONE
      inst.corpseTimer = 0
      inst.current = null
      inst.currentName = ''
      inst.mixer.stopAllAction()
      inst.root.visible = false
      if (inst.heldRock) inst.heldRock.visible = false
    }
    for (const rock of rockMeshes) rock.visible = false
  }

  const acquireInstance = (): BruteInstance | null => {
    for (const inst of pool) {
      if (inst.mode === 'free') return inst
    }
    // Reuse the oldest corpse if another brute spawns while one is still lying on the ground.
    let oldest: BruteInstance | null = null
    for (const inst of pool) {
      if (inst.mode !== 'corpse') continue
      if (!oldest || inst.corpseTimer < oldest.corpseTimer) oldest = inst
    }
    return oldest
  }

  return {
    update(world, alpha, dt) {
      // Run restarted: clear live brutes, corpses and boulders without triggering death clips.
      if (world.tick < lastTick) resetAll()
      lastTick = world.tick

      const p = world.player

      // 1. Check whether any currently tracked live brute died or had its slot reused.
      for (const inst of pool) {
        if (inst.mode !== 'live') continue
        const e = world.enemies[inst.slot]
        if (!e?.active || e.spawnId !== inst.spawnId || e.kind !== KIND_BRUTE) {
          startCorpse(inst)
        }
      }

      // 2. Assign any newly spawned brute enemy to a pool instance.
      for (let i = 0; i < world.enemies.length; i++) {
        const e = world.enemies[i]
        if (!e?.active || e.kind !== KIND_BRUTE) continue
        let tracked = false
        for (const inst of pool) {
          if (inst.mode === 'live' && inst.slot === i && inst.spawnId === e.spawnId) {
            tracked = true
            break
          }
        }
        if (tracked) continue
        const inst = acquireInstance()
        if (!inst) break
        inst.mode = 'live'
        inst.slot = i
        inst.spawnId = e.spawnId
        inst.hp = e.hp
        inst.x = e.x
        inst.z = e.z
        inst.yaw = Math.atan2(p.x - e.x, p.z - e.z)
        inst.lastAttack = BOSS_ATTACK_NONE
        inst.corpseTimer = 0
        inst.mixer.stopAllAction()
        inst.current = null
        inst.currentName = ''
        switchTo(inst, 'walk', 0, true)
        inst.mixer.update(0)
      }

      // 3. Update live brutes and corpses.
      for (const inst of pool) {
        if (inst.mode === 'live') {
          const e = world.enemies[inst.slot]
          if (!e?.active) continue
          const x = e.prevX + (e.x - e.prevX) * alpha
          const z = e.prevZ + (e.z - e.prevZ) * alpha
          const vx = (e.x - e.prevX) * 60
          const vz = (e.z - e.prevZ) * 60
          const speed = Math.hypot(vx, vz)

          if (e.attack !== BOSS_ATTACK_NONE) {
            if (e.aimX !== 0 || e.aimZ !== 0) inst.yaw = Math.atan2(e.aimX, e.aimZ)
            else inst.yaw = Math.atan2(p.x - x, p.z - z)
          } else if (speed > MOVE_SPEED_MIN) {
            inst.yaw = Math.atan2(vx, vz)
          }

          inst.x = x
          inst.z = z
          inst.root.visible = true
          inst.root.position.set(x, 0, z)
          inst.root.rotation.y = inst.yaw

          if (inst.heldRock) {
            inst.heldRock.visible = e.attack === BOSS_ATTACK_THROW && !e.attackDone
          }

          if (e.attack === BOSS_ATTACK_SLAM || e.attack === BOSS_ATTACK_THROW) {
            const clipName = e.attack === BOSS_ATTACK_SLAM ? 'slam' : 'throw'
            const restarted = inst.lastAttack !== e.attack || inst.currentName !== clipName
            if (restarted) {
              switchTo(inst, clipName, e.attackTimer, true)
            } else if (inst.current && Math.abs(inst.current.time - e.attackTimer) > 0.05) {
              // Keep impact/release frames locked to simulation time (even at 0.5x/2x/5x speed).
              inst.current.time = Math.min(
                e.attackTimer,
                Math.max(0, inst.current.getClip().duration - 1e-4),
              )
            }
          } else if (speed > MOVE_SPEED_MIN) {
            switchTo(inst, 'walk')
          } else {
            switchTo(inst, 'idle')
          }
          inst.lastAttack = e.attack

          if (e.hp < inst.hp - 1e-6) {
            const hit = inst.actions.get('hit')
            if (hit && !hit.isRunning()) hit.reset().setEffectiveWeight(0.6).play()
          }
          inst.hp = e.hp

          inst.mixer.update(dt)
        } else if (inst.mode === 'corpse') {
          inst.corpseTimer = Math.max(0, inst.corpseTimer - dt)
          if (inst.corpseTimer > 0) {
            inst.root.visible = true
            inst.mixer.update(dt)
          } else {
            inst.root.visible = false
            inst.mode = 'free'
            smoke?.spawn(inst.x, inst.z, inst.yaw)
          }
        }
      }

      // 4. Update in-flight boulders.
      for (let i = 0; i < world.bossRocks.length; i++) {
        const r = world.bossRocks[i]
        const mesh = rockMeshes[i]
        if (!mesh) continue
        if (r?.active) {
          mesh.visible = true
          mesh.position.set(
            r.prevX + (r.x - r.prevX) * alpha,
            ROCK_FLIGHT_Y,
            r.prevZ + (r.z - r.prevZ) * alpha,
          )
          mesh.rotation.x += dt * ROCK_SPIN_X
          mesh.rotation.z += dt * ROCK_SPIN_Z
        } else {
          mesh.visible = false
        }
      }
    },
    dispose() {
      for (const inst of pool) {
        inst.mixer.stopAllAction()
        inst.mixer.uncacheRoot(inst.root)
        inst.root.removeFromParent()
      }
      for (const rock of rockMeshes) rock.removeFromParent()
    },
  }
}
