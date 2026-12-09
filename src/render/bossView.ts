import {
  type AnimationAction,
  AnimationMixer,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  ConeGeometry,
  DoubleSide,
  Line,
  LineBasicMaterial,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  PlaneGeometry,
  RingGeometry,
  type Scene,
  Sprite,
  SpriteMaterial,
  Vector3,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { MAX_BOSS_ROCKS, type World } from '../core/world'
import { KIND_BRUTE, KIND_MAGE, KIND_WEREWOLF, type WerewolfDef } from '../data/enemies'
import {
  BOSS_ATTACK_BEAM,
  BOSS_ATTACK_BLOW,
  BOSS_ATTACK_CLAW,
  BOSS_ATTACK_HOWL,
  BOSS_ATTACK_NONE,
  BOSS_ATTACK_ORB,
  BOSS_ATTACK_SLAM,
  BOSS_ATTACK_THROW,
  PROJECTILE_ORB,
} from '../systems/boss'
import { bossBruteUrl, bossMageUrl, bossWerewolfUrl, bruteRockUrl, mageOrbUrl } from './bossUrls'
import {
  type CharacterTemplate,
  cloneCharacter,
  type DeathSmoke,
  prepareCharacter,
} from './characters'
import { type FileProgress, onFile } from './loadProgress'
import { vibrant } from './mapAssets'

/** Files downloaded for the bosses and the brute's thrown boulder (for the loading bar). */
export { BOSS_URLS } from './bossUrls'

export type BossAssets = {
  brute: CharacterTemplate
  werewolf: CharacterTemplate
  mage: CharacterTemplate
  rock: Object3D
  orb: Object3D
}

export type BossView = {
  update(world: World, alpha: number, dt: number): void
  /** Camera shake offset (m) for this frame from the brute's slam tremor (0 when calm). */
  shake(out: { x: number; z: number }): void
  dispose(): void
}

/** Small dedicated pool per boss kind (~6k tris each — never allocated per enemy slot). */
const BOSS_POOL_SIZE = 2
/** Death clip is ~2 s at 24 fps + brief hold on the ground before poofing into smoke. */
const BOSS_CORPSE_DURATION = 3.2
/** Clips that play once (the rest loop). */
const ONCE_CLIPS = new Set(['death', 'slam', 'throw', 'hit', 'howl', 'claw', 'blow', 'beam', 'orb'])
/** [provisional] Lightning bolt flash per zap: duration (s), jagged points, jitter (m), target height. */
/** Beam clip active window start (frame 10) and how often the beam re-jags (s). */
const BEAM_ACTIVE_START = 0.417
const BOLT_CRACKLE = 0.035
const BOLT_POINTS = 10
const BOLT_JITTER = 0.35
const BOLT_TARGET_Y = 0.8
const ORB_FLIGHT_Y = 1.2
const ORB_SPIN = 4
/** [provisional] Breath gale placeholder: snout height/offset, opacity, fade in/out (s). */
const BREATH_Y = 1.35
const BREATH_FORWARD = 0.6
const BREATH_OPACITY = 0.32
const BREATH_FADE = 0.15
/** Flattens the gale cone into a wide sheet of wind. */
const BREATH_FLATTEN = 0.4
/** [provisional] Ground warning of ranged attacks (brute throw lane, werewolf breath cone). */
const WARN_Y = 0.04
const WARN_COLOR = 0xff3322
const WARN_OPACITY = 0.18
const WARN_FILL_OPACITY = 0.32
const WARN_PULSE_HZ = 6
/** Throw lane width (m): a bit wider than the boulder. */
const THROW_LANE_WIDTH = 1.0
/** [provisional] Slam tremor: shock ring on the ground + camera shake that fades with distance. */
const SHOCK_DURATION = 0.55
const SHOCK_RADIUS = 4.5
const SHOCK_COLOR = 0xc9a26b
const SHAKE_DURATION = 0.5
const SHAKE_AMPLITUDE = 0.35
const SHAKE_FALLOFF_NEAR = 6
const SHAKE_FALLOFF_FAR = 22
const SHAKE_HZ = 26
/**
 * [provisional] Werewolf claw marks: white slashes floating between the werewolf and the player on
 * each claw hit that reaches the player (visual only). Position along wolf -> player, height, size.
 */
const CLAW_ALONG = 0.6
const CLAW_Y = 0.9
const CLAW_SIZE = 1.5
const CLAW_DURATION = 0.45
const MOVE_SPEED_MIN = 0.2
const FADE = 0.16
const ROCK_FLIGHT_Y = 1.1
const ROCK_SPIN_X = 3.2
const ROCK_SPIN_Z = 2.1

type BossInstance = {
  kind: number
  root: Object3D
  heldRock: Object3D | null
  /** Mage lightning: two jagged lines (core + glow), flash timer, last zap shown, staff tip. */
  bolts: Line[]
  boltTimer: number
  boltZap: number
  staffTip: Object3D | null
  breath: Mesh | null
  /** Ground warning (outline + filling part) of the ranged attack, child of the root. */
  warn: Mesh | null
  warnFill: Mesh | null
  /** Slam shock ring (in the scene, placed at the impact). */
  shock: Mesh | null
  shockTimer: number
  lastDone: boolean
  /** Claw marks sprite (werewolf only, in the scene) and the combo hit already shown. */
  claw: Sprite | null
  clawTimer: number
  clawStage: number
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

/** Loads the boss game models and the brute's rock prop (vibrant Lambert materials). */
export async function loadBossAssets(progress?: FileProgress): Promise<BossAssets> {
  const loader = new GLTFLoader()
  const [bruteGltf, werewolfGltf, mageGltf, rockGltf, orbGltf] = await Promise.all([
    loader.loadAsync(bossBruteUrl, onFile(progress, bossBruteUrl)),
    loader.loadAsync(bossWerewolfUrl, onFile(progress, bossWerewolfUrl)),
    loader.loadAsync(bossMageUrl, onFile(progress, bossMageUrl)),
    loader.loadAsync(bruteRockUrl, onFile(progress, bruteRockUrl)),
    loader.loadAsync(mageOrbUrl, onFile(progress, mageOrbUrl)),
  ])
  vibrant(rockGltf.scene)
  vibrant(orbGltf.scene)
  return {
    brute: prepareCharacter(bruteGltf),
    werewolf: prepareCharacter(werewolfGltf),
    mage: prepareCharacter(mageGltf),
    rock: rockGltf.scene,
    orb: orbGltf.scene,
  }
}

/**
 * [provisional] Big Bad Wolf breath placeholder: a flat translucent cone from the snout that
 * matches the gameplay cone (`blowRange`, `blowHalfAngle`). Child of the boss root, so it follows
 * the locked aim yaw.
 */
function makeBreath(def: WerewolfDef): Mesh {
  const length = def.blowRange
  const radius = Math.tan(def.blowHalfAngle) * length
  const geometry = new ConeGeometry(radius, length, 20, 1, true)
  // Apex at the origin, opening along +Z (the model's forward).
  geometry.rotateX(-Math.PI / 2)
  geometry.translate(0, 0, length / 2)
  const material = new MeshBasicMaterial({
    color: 0xdff1ff,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    side: DoubleSide,
  })
  const mesh = new Mesh(geometry, material)
  mesh.position.set(0, BREATH_Y, BREATH_FORWARD)
  mesh.scale.set(1, BREATH_FLATTEN, 1)
  mesh.visible = false
  return mesh
}

function warnMaterial(opacity: number): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: WARN_COLOR,
    transparent: true,
    opacity,
    depthWrite: false,
    side: DoubleSide,
  })
}

/**
 * Flat ground warning pointing along +Z from the boss (lane for the throw, sector for the breath).
 * Returns the outline and the part that fills up as the attack charges (scaled on Z).
 */
function makeWarning(kind: number, world: World): [Mesh, Mesh] {
  const wolfDef = world.werewolfDef
  const laneLength = kind === KIND_MAGE ? world.mageDef.orbMaxRange : world.bruteDef.throwMaxRange
  const make = (opacity: number) => {
    let geometry: PlaneGeometry | CircleGeometry
    if (kind === KIND_WEREWOLF) {
      const a = wolfDef.blowHalfAngle
      // Sector centered on +Z once laid flat (circle angles start at +X, counter-clockwise).
      geometry = new CircleGeometry(wolfDef.blowRange, 24, Math.PI / 2 - a, a * 2)
    } else {
      geometry = new PlaneGeometry(THROW_LANE_WIDTH, laneLength)
      geometry.translate(0, laneLength / 2, 0)
    }
    // Lay flat: local +Y becomes +Z (forward).
    geometry.rotateX(Math.PI / 2)
    const mesh = new Mesh(geometry, warnMaterial(opacity))
    mesh.position.y = WARN_Y
    mesh.visible = false
    mesh.renderOrder = 1
    return mesh
  }
  return [make(WARN_OPACITY), make(WARN_FILL_OPACITY)]
}

/** Three white curved slashes drawn once on a canvas (shared texture for every claw sprite). */
let clawTexture: CanvasTexture | null = null
function getClawTexture(): CanvasTexture {
  if (clawTexture) return clawTexture
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.lineCap = 'round'
    ctx.strokeStyle = '#ffffff'
    ctx.shadowColor = 'rgba(255,255,255,0.8)'
    ctx.shadowBlur = 6
    for (let i = 0; i < 3; i++) {
      const o = (i - 1) * 26
      ctx.lineWidth = i === 1 ? 9 : 7
      ctx.beginPath()
      ctx.moveTo(30 + o, 14)
      ctx.quadraticCurveTo(52 + o, 64, 98 + o, 114)
      ctx.stroke()
    }
  }
  clawTexture = new CanvasTexture(canvas)
  return clawTexture
}

function makeClaw(): Sprite {
  const sprite = new Sprite(
    new SpriteMaterial({ map: getClawTexture(), transparent: true, depthWrite: false }),
  )
  sprite.visible = false
  sprite.renderOrder = 2
  return sprite
}

function makeShock(): Mesh {
  const geometry = new RingGeometry(0.8, 1, 32)
  geometry.rotateX(-Math.PI / 2)
  const mesh = new Mesh(
    geometry,
    new MeshBasicMaterial({
      color: SHOCK_COLOR,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      side: DoubleSide,
    }),
  )
  mesh.position.y = WARN_Y
  mesh.visible = false
  return mesh
}

function makeBossInstance(
  scene: Scene,
  assets: BossAssets,
  kind: number,
  world: World,
): BossInstance {
  const template =
    kind === KIND_WEREWOLF ? assets.werewolf : kind === KIND_MAGE ? assets.mage : assets.brute
  const { root } = cloneCharacter(template)
  root.visible = false
  scene.add(root)

  let breath: Mesh | null = null
  if (kind === KIND_WEREWOLF) {
    breath = makeBreath(world.werewolfDef)
    root.add(breath)
  }
  const [warn, warnFill] = makeWarning(kind, world)
  root.add(warn, warnFill)
  let shock: Mesh | null = null
  if (kind === KIND_BRUTE) {
    shock = makeShock()
    scene.add(shock)
  }
  let claw: Sprite | null = null
  if (kind === KIND_WEREWOLF) {
    claw = makeClaw()
    scene.add(claw)
  }

  // The held projectile follows its socket (the clip scales it in/out): brute rock, mage orb.
  const socketName = kind === KIND_BRUTE ? 'rock_socket' : kind === KIND_MAGE ? 'orb_socket' : ''
  const socket = socketName ? root.getObjectByName(socketName) : undefined
  let heldRock: Object3D | null = null
  if (socket) {
    heldRock = (kind === KIND_MAGE ? assets.orb : assets.rock).clone(true)
    if (kind === KIND_BRUTE) heldRock.rotation.x = Math.PI / 2
    heldRock.visible = false
    socket.add(heldRock)
  }

  const mixer = new AnimationMixer(root)
  const actions = new Map<string, AnimationAction>()
  for (const [name, clip] of template.clips) {
    const action = mixer.clipAction(clip)
    // The sim plays the werewolf claw faster than authored (attack timer = clip time).
    if (name === 'claw') action.timeScale = world.werewolfDef.clawSpeed
    if (ONCE_CLIPS.has(name)) {
      action.setLoop(LoopOnce, 1)
      action.clampWhenFinished = name !== 'hit'
    }
    actions.set(name, action)
  }

  return {
    kind,
    root,
    heldRock,
    bolts: kind === KIND_MAGE ? makeBolts(scene) : [],
    boltTimer: 0,
    boltZap: 0,
    staffTip: kind === KIND_MAGE ? (root.getObjectByName('staff_tip') ?? null) : null,
    breath,
    warn,
    warnFill,
    shock,
    shockTimer: 0,
    lastDone: false,
    claw,
    clawTimer: 0,
    clawStage: 0,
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

/** Center distance under which a boss faces the player instead of its movement. */
function faceRange(world: World, kind: number): number {
  if (kind === KIND_WEREWOLF) return world.werewolfDef.faceRange
  if (kind === KIND_MAGE) return world.mageDef.beamRange + 3
  return world.bruteDef.slamRange + 1
}

/** Two jagged white lightning lines (core + softer glow), hidden until the beam is on. */
function makeBolts(scene: Scene): Line[] {
  return [0xffffff, 0xffffff].map((color, i) => {
    const geometry = new BufferGeometry()
    geometry.setAttribute('position', new BufferAttribute(new Float32Array(BOLT_POINTS * 3), 3))
    const line = new Line(
      geometry,
      new LineBasicMaterial({
        color,
        transparent: true,
        opacity: i === 0 ? 1 : 0.6,
        depthWrite: false,
      }),
    )
    line.frustumCulled = false
    line.visible = false
    line.renderOrder = 3
    scene.add(line)
    return line
  })
}

const boltFrom = new Vector3()

/** Clip for a boss attack (empty when none). */
function attackClip(attack: number): string {
  switch (attack) {
    case BOSS_ATTACK_SLAM:
      return 'slam'
    case BOSS_ATTACK_THROW:
      return 'throw'
    case BOSS_ATTACK_HOWL:
      return 'howl'
    case BOSS_ATTACK_CLAW:
      return 'claw'
    case BOSS_ATTACK_BLOW:
      return 'blow'
    case BOSS_ATTACK_BEAM:
      return 'beam'
    case BOSS_ATTACK_ORB:
      return 'orb'
    default:
      return ''
  }
}

/** Breath gale opacity for a blow at `t` seconds (fades in/out around the gale window). */
function breathOpacity(def: WerewolfDef, t: number): number {
  if (t < def.blowStart || t > def.blowEnd + BREATH_FADE) return 0
  const fadeIn = Math.min(1, (t - def.blowStart) / BREATH_FADE)
  const fadeOut = t > def.blowEnd ? 1 - (t - def.blowEnd) / BREATH_FADE : 1
  return BREATH_OPACITY * Math.max(0, Math.min(fadeIn, fadeOut))
}

/**
 * Renders active bosses (a small pool of 2 per kind: Zombie Brute, Werewolf), the werewolf's breath
 * and the brute's in-flight boulders (`world.bossRocks`, pool of 8), reusing the shared death smoke
 * on corpse cleanup.
 */
export function createBossView(
  scene: Scene,
  world: World,
  assets: BossAssets,
  smoke?: DeathSmoke | null,
): BossView {
  const pool: BossInstance[] = []
  for (const kind of [KIND_BRUTE, KIND_WEREWOLF, KIND_MAGE]) {
    for (let i = 0; i < BOSS_POOL_SIZE; i++) {
      pool.push(makeBossInstance(scene, assets, kind, world))
    }
  }
  const rockCount = Math.max(MAX_BOSS_ROCKS, world.bossRocks.length)
  const rockMeshes: Object3D[] = Array.from({ length: rockCount }, () => {
    const mesh = assets.rock.clone(true)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })
  const orbMeshes: Object3D[] = Array.from({ length: rockCount }, () => {
    const mesh = assets.orb.clone(true)
    mesh.visible = false
    scene.add(mesh)
    return mesh
  })

  /**
   * Mage lightning: one continuous white beam ("ziiiip") from the staff tip to the player during
   * the clip's active window, re-jagged a few dozen times a second so it crackles (toward the
   * player up to the beam's reach when out of range). Damage still lands per zap in the sim.
   */
  const updateBolts = (inst: BossInstance, world: World, attack: number, t: number, dt: number) => {
    if (inst.bolts.length === 0) return
    const def = world.mageDef
    const lastZap = def.beamFirstZap + (def.beamZaps - 1) * def.beamInterval
    const active = attack === BOSS_ATTACK_BEAM && t >= BEAM_ACTIVE_START && t <= lastZap + 0.05
    for (const line of inst.bolts) line.visible = active
    if (!active) {
      inst.boltTimer = 0
      return
    }
    inst.boltTimer -= dt
    if (inst.boltTimer <= 0) {
      inst.boltTimer = BOLT_CRACKLE
      const p = world.player
      if (inst.staffTip) inst.staffTip.getWorldPosition(boltFrom)
      else boltFrom.set(inst.x, 1.4, inst.z)
      let tx = p.x
      let tz = p.z
      const dx = tx - inst.x
      const dz = tz - inst.z
      const d = Math.hypot(dx, dz)
      if (d > def.beamHitRange && d > 1e-6) {
        tx = inst.x + (dx / d) * def.beamHitRange
        tz = inst.z + (dz / d) * def.beamHitRange
      }
      for (const line of inst.bolts) {
        const pos = line.geometry.getAttribute('position') as BufferAttribute
        for (let k = 0; k < BOLT_POINTS; k++) {
          const f = k / (BOLT_POINTS - 1)
          const j = k === 0 || k === BOLT_POINTS - 1 ? 0 : BOLT_JITTER
          pos.setXYZ(
            k,
            boltFrom.x + (tx - boltFrom.x) * f + (Math.random() * 2 - 1) * j,
            boltFrom.y + (BOLT_TARGET_Y - boltFrom.y) * f + (Math.random() * 2 - 1) * j * 0.5,
            boltFrom.z + (tz - boltFrom.z) * f + (Math.random() * 2 - 1) * j,
          )
        }
        pos.needsUpdate = true
      }
    }
  }

  let lastTick = world.tick
  let shakeTimer = 0
  let shakeStrength = 0
  let shakeTime = 0

  const hideWarning = (inst: BossInstance) => {
    if (inst.warn) inst.warn.visible = false
    if (inst.warnFill) inst.warnFill.visible = false
  }

  /**
   * Ground warning while a ranged attack charges: shown from the attack start until the rock leaves
   * the hands / the gale starts; the inner part fills up and pulses faster near the end.
   */
  const updateWarning = (
    inst: BossInstance,
    world: World,
    attack: number,
    t: number,
    done: boolean,
  ) => {
    let progress = -1
    if (attack === BOSS_ATTACK_THROW && !done) progress = t / world.bruteDef.throwRelease
    else if (attack === BOSS_ATTACK_ORB && !done) progress = t / world.mageDef.orbRelease
    else if (attack === BOSS_ATTACK_BLOW && t < world.werewolfDef.blowStart) {
      progress = t / world.werewolfDef.blowStart
    }
    if (progress < 0 || !inst.warn || !inst.warnFill) {
      hideWarning(inst)
      return
    }
    const p = Math.max(0.02, Math.min(1, progress))
    const pulse = 0.75 + 0.25 * Math.sin(t * WARN_PULSE_HZ * Math.PI * 2 * (0.5 + p))
    inst.warn.visible = true
    inst.warnFill.visible = true
    inst.warnFill.scale.set(1, 1, p)
    ;(inst.warn.material as MeshBasicMaterial).opacity = WARN_OPACITY * pulse
    ;(inst.warnFill.material as MeshBasicMaterial).opacity = WARN_FILL_OPACITY * pulse
  }

  /** Slam impact: shock ring at the boss and a camera shake that fades with distance to the player. */
  const startTremor = (inst: BossInstance, world: World) => {
    if (inst.shock) {
      inst.shockTimer = SHOCK_DURATION
      inst.shock.position.x = inst.x + Math.sin(inst.yaw) * 0.9
      inst.shock.position.z = inst.z + Math.cos(inst.yaw) * 0.9
    }
    const p = world.player
    const d = Math.hypot(p.x - inst.x, p.z - inst.z)
    const k =
      d <= SHAKE_FALLOFF_NEAR
        ? 1
        : Math.max(0, 1 - (d - SHAKE_FALLOFF_NEAR) / (SHAKE_FALLOFF_FAR - SHAKE_FALLOFF_NEAR))
    if (k > 0 && k >= shakeStrength * (shakeTimer / SHAKE_DURATION)) {
      shakeStrength = k
      shakeTimer = SHAKE_DURATION
    }
  }

  /**
   * Claw combo: when a hit moment passes (and reaches the player, as in the sim) show white slash
   * marks between the werewolf and the player; the second hit is mirrored (other paw).
   */
  const updateClawHits = (inst: BossInstance, world: World, attack: number, t: number) => {
    if (!inst.claw) return
    if (attack !== BOSS_ATTACK_CLAW) {
      inst.clawStage = 0
      return
    }
    const def = world.werewolfDef
    const stage = t >= def.clawHit2 ? 2 : t >= def.clawHit1 ? 1 : 0
    if (stage > inst.clawStage) {
      const p = world.player
      if (!p.hidden && Math.hypot(p.x - inst.x, p.z - inst.z) <= def.clawHitRange) {
        inst.claw.position.set(
          inst.x + (p.x - inst.x) * CLAW_ALONG,
          CLAW_Y,
          inst.z + (p.z - inst.z) * CLAW_ALONG,
        )
        inst.claw.material.rotation = stage === 2 ? Math.PI / 2 : 0
        inst.clawTimer = CLAW_DURATION
      }
    }
    inst.clawStage = stage
  }

  const updateClawMarks = (inst: BossInstance, dt: number) => {
    if (!inst.claw) return
    if (inst.clawTimer <= 0) {
      inst.claw.visible = false
      return
    }
    inst.clawTimer = Math.max(0, inst.clawTimer - dt)
    const k = 1 - inst.clawTimer / CLAW_DURATION
    // Pops in fast, then fades.
    const s = CLAW_SIZE * (0.7 + 0.3 * Math.min(1, k * 5))
    inst.claw.visible = true
    inst.claw.scale.set(s, s, 1)
    inst.claw.material.opacity = 1 - k * k
  }

  const updateShock = (inst: BossInstance, dt: number) => {
    if (!inst.shock) return
    if (inst.shockTimer <= 0) {
      inst.shock.visible = false
      return
    }
    inst.shockTimer = Math.max(0, inst.shockTimer - dt)
    const k = 1 - inst.shockTimer / SHOCK_DURATION
    const r = 0.6 + k * SHOCK_RADIUS
    inst.shock.visible = inst.shockTimer > 0
    inst.shock.scale.set(r, 1, r)
    ;(inst.shock.material as MeshBasicMaterial).opacity = 0.7 * (1 - k)
  }

  const switchTo = (inst: BossInstance, name: string, time = 0, forceRestart = false) => {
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

  const startCorpse = (inst: BossInstance) => {
    inst.mode = 'corpse'
    inst.slot = -1
    inst.spawnId = 0
    inst.lastAttack = BOSS_ATTACK_NONE
    inst.corpseTimer = BOSS_CORPSE_DURATION
    if (inst.heldRock) inst.heldRock.visible = false
    if (inst.breath) inst.breath.visible = false
    for (const line of inst.bolts) line.visible = false
    inst.boltTimer = 0
    inst.boltZap = 0
    hideWarning(inst)
    inst.lastDone = false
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
      if (inst.breath) inst.breath.visible = false
      for (const line of inst.bolts) line.visible = false
      inst.boltTimer = 0
      inst.boltZap = 0
      hideWarning(inst)
      inst.lastDone = false
      inst.shockTimer = 0
      if (inst.shock) inst.shock.visible = false
      inst.clawTimer = 0
      inst.clawStage = 0
      if (inst.claw) inst.claw.visible = false
    }
    for (const rock of rockMeshes) rock.visible = false
    for (const orb of orbMeshes) orb.visible = false
    shakeTimer = 0
    shakeStrength = 0
  }

  const acquireInstance = (kind: number): BossInstance | null => {
    for (const inst of pool) {
      if (inst.kind === kind && inst.mode === 'free') return inst
    }
    // Reuse the oldest corpse if another boss spawns while one is still lying on the ground.
    let oldest: BossInstance | null = null
    for (const inst of pool) {
      if (inst.kind !== kind || inst.mode !== 'corpse') continue
      if (!oldest || inst.corpseTimer < oldest.corpseTimer) oldest = inst
    }
    return oldest
  }

  return {
    update(world, alpha, dt) {
      // Run restarted: clear live bosses, corpses and boulders without triggering death clips.
      if (world.tick < lastTick) resetAll()
      lastTick = world.tick

      const p = world.player

      // 1. Check whether any currently tracked live boss died or had its slot reused.
      for (const inst of pool) {
        if (inst.mode !== 'live') continue
        const e = world.enemies[inst.slot]
        if (!e?.active || e.spawnId !== inst.spawnId || e.kind !== inst.kind) {
          startCorpse(inst)
        }
      }

      // 2. Assign any newly spawned boss to a pool instance of its kind.
      for (let i = 0; i < world.enemies.length; i++) {
        const e = world.enemies[i]
        if (
          !e?.active ||
          (e.kind !== KIND_BRUTE && e.kind !== KIND_WEREWOLF && e.kind !== KIND_MAGE)
        ) {
          continue
        }
        let tracked = false
        for (const inst of pool) {
          if (inst.mode === 'live' && inst.slot === i && inst.spawnId === e.spawnId) {
            tracked = true
            break
          }
        }
        if (tracked) continue
        const inst = acquireInstance(e.kind)
        if (!inst) continue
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
        const entry = attackClip(e.attack)
        switchTo(inst, entry || 'walk', e.attackTimer, true)
        inst.mixer.update(0)
      }

      // 3. Update live bosses and corpses.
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
          } else if (Math.hypot(p.x - x, p.z - z) <= faceRange(world, inst.kind)) {
            // Close to the player: face them, never the direction collisions push it to.
            inst.yaw = Math.atan2(p.x - x, p.z - z)
          } else if (speed > MOVE_SPEED_MIN) {
            inst.yaw = Math.atan2(vx, vz)
          }

          inst.x = x
          inst.z = z
          inst.root.visible = true
          inst.root.position.set(x, 0, z)
          inst.root.rotation.y = inst.yaw

          if (inst.heldRock) {
            inst.heldRock.visible =
              (e.attack === BOSS_ATTACK_THROW || e.attack === BOSS_ATTACK_ORB) && !e.attackDone
          }

          if (inst.breath) {
            const opacity =
              e.attack === BOSS_ATTACK_BLOW ? breathOpacity(world.werewolfDef, e.attackTimer) : 0
            inst.breath.visible = opacity > 0
            ;(inst.breath.material as MeshBasicMaterial).opacity = opacity
          }

          updateWarning(inst, world, e.attack, e.attackTimer, e.attackDone)
          if (e.attack === BOSS_ATTACK_SLAM && e.attackDone && !inst.lastDone)
            startTremor(inst, world)
          inst.lastDone = e.attackDone
          updateClawHits(inst, world, e.attack, e.attackTimer)
          updateBolts(inst, world, e.attack, e.attackTimer, dt)

          const clipName = attackClip(e.attack)
          if (clipName) {
            const restarted = inst.lastAttack !== e.attack || inst.currentName !== clipName
            const ct = e.attackTimer
            if (restarted) {
              switchTo(inst, clipName, ct, true)
            } else if (inst.current && Math.abs(inst.current.time - ct) > 0.05) {
              // Keep impact/release frames locked to simulation time (even at 0.5x/2x/5x speed).
              inst.current.time = Math.min(ct, Math.max(0, inst.current.getClip().duration - 1e-4))
            }
          } else if (speed > MOVE_SPEED_MIN) {
            switchTo(inst, inst.kind === KIND_WEREWOLF ? 'run' : 'walk')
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
        updateShock(inst, dt)
        updateClawMarks(inst, dt)
      }
      if (shakeTimer > 0) {
        shakeTimer = Math.max(0, shakeTimer - dt)
        shakeTime += dt
      }

      // 4. Update in-flight boulders.
      for (let i = 0; i < world.bossRocks.length; i++) {
        const r = world.bossRocks[i]
        const rockMesh = rockMeshes[i]
        const orbMesh = orbMeshes[i]
        if (!rockMesh || !orbMesh) continue
        const isOrb = r?.type === PROJECTILE_ORB
        const mesh = isOrb ? orbMesh : rockMesh
        ;(isOrb ? rockMesh : orbMesh).visible = false
        if (r?.active) {
          mesh.visible = true
          mesh.position.set(
            r.prevX + (r.x - r.prevX) * alpha,
            isOrb ? ORB_FLIGHT_Y : ROCK_FLIGHT_Y,
            r.prevZ + (r.z - r.prevZ) * alpha,
          )
          if (isOrb) mesh.rotation.y += dt * ORB_SPIN
          else {
            mesh.rotation.x += dt * ROCK_SPIN_X
            mesh.rotation.z += dt * ROCK_SPIN_Z
          }
        } else {
          mesh.visible = false
        }
      }
    },
    shake(out) {
      if (shakeTimer <= 0) {
        out.x = out.z = 0
        return
      }
      const a = SHAKE_AMPLITUDE * shakeStrength * (shakeTimer / SHAKE_DURATION)
      const w = shakeTime * SHAKE_HZ * Math.PI * 2
      out.x = a * Math.sin(w)
      out.z = a * Math.sin(w * 1.37 + 1.1)
    },
    dispose() {
      for (const inst of pool) {
        for (const m of [inst.warn, inst.warnFill, inst.shock]) {
          if (!m) continue
          m.removeFromParent()
          m.geometry.dispose()
          ;(m.material as MeshBasicMaterial).dispose()
        }
        for (const line of inst.bolts) {
          line.removeFromParent()
          line.geometry.dispose()
          ;(line.material as LineBasicMaterial).dispose()
        }
        if (inst.claw) {
          inst.claw.removeFromParent()
          inst.claw.material.dispose()
        }
        inst.mixer.stopAllAction()
        inst.mixer.uncacheRoot(inst.root)
        inst.root.removeFromParent()
      }
      for (const rock of rockMeshes) rock.removeFromParent()
      for (const orb of orbMeshes) orb.removeFromParent()
      clawTexture?.dispose()
      clawTexture = null
      for (const inst of pool) {
        if (!inst.breath) continue
        inst.breath.geometry.dispose()
        ;(inst.breath.material as MeshBasicMaterial).dispose()
      }
    },
  }
}
