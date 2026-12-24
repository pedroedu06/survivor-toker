import {
  AmbientLight,
  BoxGeometry,
  CapsuleGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  Fog,
  GridHelper,
  Group,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  Object3D,
  PCFSoftShadowMap,
  PerspectiveCamera,
  Plane,
  PlaneGeometry,
  Raycaster,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { World } from '../core/world'
import { isChristmas } from '../data/christmas'
import { enemyKinds } from '../data/enemies'
import { type WeaponClass, weaponList } from '../data/weapons'
import { type BossView, createBossView } from './bossView'
import { type BotsView, createBotsView } from './botsView'
import { createBurnView } from './burnView'
import {
  type CharacterAssets,
  characterModel,
  characterTemplate,
  createDeathSmoke,
  createPlayerView,
  createZombiesView,
  type DeathSmoke,
  type PlayerView,
  type ZombiesView,
} from './characters'
import { type Christmas, createChristmas } from './christmas'
import { createDayNight, type DayNight } from './dayNight'
import { createGhostsView, type GhostsView } from './ghostsView'
import type { MapAssets } from './mapAssets'
import { createMapView, type MapView } from './mapView'
import { createMeleeTrail } from './meleeTrail'
import { createMysteryBoxView } from './mysteryBoxView'
import { createPropsView, type PropsView } from './propsView'
import { createRageView } from './rageView'
import { createScenery } from './scenery'
import { createShockView } from './shockView'
import { createSpawnIndicators } from './spawnIndicators'
import { createStructuresView, type StructuresView } from './structuresView'
import { createTrailView } from './trailView'
import { createTurretsView, type TurretPlacement, type TurretsView } from './turretsView'
import { createUltAimView } from './ultAimView'
import { createUltBombView } from './ultBombView'
import { createUltView } from './ultView'

/** Camera tilt from the ground plane, in degrees. [provisional] ~55-60 in DESIGN.md. */
const CAMERA_TILT_DEG = 55
/**
 * [provisional] Camera distance by the screen's short side (CSS px): closer on phones so the
 * ~1 m characters read well, farther on tablets/PC where the screen is big.
 */
const CAMERA_DISTANCE_PHONE = 10
const CAMERA_DISTANCE_TABLET = 11.5
const CAMERA_DISTANCE_PC = 13

function cameraDistance(width: number, height: number): number {
  const short = Math.min(width, height)
  if (short < 500) return CAMERA_DISTANCE_PHONE
  if (short < 820) return CAMERA_DISTANCE_TABLET
  return CAMERA_DISTANCE_PC
}
const MAX_DPR = 2
/** Chest height of a ~1.1-tall character. */
const PROJECTILE_HEIGHT = 0.6
const SHADOW_OPACITY = 0.35
const PLAYER_COLOR = 0x4fa3ff
const HURT_COLOR = 0xffffff
/** Color toggles per second while the player is invulnerable after a hit. */
const HURT_BLINK_HZ = 16
/** [provisional] Lighting: bright sky + warm sun with one shadow map that follows the player. */
const SKY_COLOR = 0x8fd6ff
const FOG_NEAR = 34
const FOG_FAR = 80
const SHADOW_HALF = 16
const SHADOW_MAP_SIZE = 1024
const SUN_OFFSET = { x: -9, y: 18, z: 7 }
/** How a shot looks, by weapon class (turret: its own). [provisional] */
type ShotLook = { color: number; width: number; length: number }
const TURRET_LOOK: ShotLook = { color: 0xffd23a, width: 0.26, length: 0.26 }
const CLASS_LOOKS: Partial<Record<WeaponClass, ShotLook>> = {
  pistol: { color: 0xffe9a0, width: 0.08, length: 0.35 },
  rifle: { color: 0xffe066, width: 0.09, length: 0.55 },
  smg: { color: 0xfff3a0, width: 0.07, length: 0.4 },
  lmg: { color: 0xffc94a, width: 0.1, length: 0.6 },
  shotgun: { color: 0xff8a2a, width: 0.22, length: 0.3 },
  sniper: { color: 0xe8f6ff, width: 0.08, length: 1.1 },
}
/** Tracer rounds (LMG mod): long and red-hot. */
const TRACER_LOOK: ShotLook = { color: 0xff5a1a, width: 0.13, length: 1.1 }
/** Look by projectile weapon index (`weaponList` index, -1 = turret). */
const SHOT_LOOKS: readonly ShotLook[] = weaponList.map(
  (w) => CLASS_LOOKS[w.weaponClass] ?? TURRET_LOOK,
)
const shotColor = new Color()
/** Seconds an explosion effect lasts. */
const BLAST_FX_TIME = 0.28

export type GameRenderer = {
  /** Draws the world, interpolating between the last two sim steps with `alpha`. `timeScale`: slow motion. */
  render(world: World, alpha: number, timeScale?: number): void
  /** Projects a screen point (CSS px) onto the plane where projectiles fly. */
  screenToGround(clientX: number, clientY: number, out: { x: number; z: number }): boolean
  /** Projects a world point to the screen (CSS px, relative to the canvas). */
  worldToScreen(x: number, y: number, z: number, out: { x: number; y: number }): void
  resize(): void
  /** Draw calls and triangles of the last rendered frame. */
  stats(out: { drawCalls: number; triangles: number }): void
  /** GPU memory held by this renderer (debug: lobby ↔ run must not leak). */
  info(): { geometries: number; textures: number }
  /** Turret placement preview (ghosts on the free turret blocks). */
  setTurretPlacement(placement: TurretPlacement): void
  /** Where a thrown ult is being aimed, from the player (m). Kept by reference, read every frame. */
  setUltAim(aim: { readonly x: number; readonly z: number }): void
  /** Debug: force night (true) / day (false), or follow the rounds (null). Visual only. */
  setNightOverride(night: boolean | null): void
  setRainOverride(rain: boolean | null): void
  dispose(): void
}

/** Capsule with its base at y = 0 (origin at the feet, like the future Blender models). */
function footCapsule(radius: number, height: number): CapsuleGeometry {
  const geo = new CapsuleGeometry(radius, Math.max(0, height - radius * 2), 4, 12)
  geo.translate(0, height / 2, 0)
  return geo
}

function shadowDisc(radius: number): CircleGeometry {
  const geo = new CircleGeometry(radius, 20)
  geo.rotateX(-Math.PI / 2)
  geo.translate(0, 0.02, 0)
  return geo
}

export type RendererOptions = {
  /** Debug only: draw the spawn point markers on the ground (not in the final game). */
  showSpawnMarkers?: boolean
  /** The map's Blender models (null = placeholder ground and grid). */
  assets?: MapAssets | null
  /** Player and zombie models (null = capsule placeholders). */
  characters?: CharacterAssets | null
  /** Real-time shadows (sun). Turn off if a phone cannot keep 60 fps. */
  shadows?: boolean
}

export function createGameRenderer(
  canvas: HTMLCanvasElement,
  world: World,
  options: RendererOptions = {},
): GameRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    powerPreference: 'high-performance',
  })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR))
  // Neutral tone mapping keeps the flat colors saturated (ACES washes them out).
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  const shadows = options.shadows ?? true
  renderer.shadowMap.enabled = shadows
  renderer.shadowMap.type = PCFSoftShadowMap

  const assets = options.assets ?? null
  const scene = new Scene()
  const background = new Color(assets ? SKY_COLOR : 0x1b1f2a)
  scene.background = background
  const fog = new Fog(SKY_COLOR, FOG_NEAR, FOG_FAR)
  if (assets) scene.fog = fog

  const camera = new PerspectiveCamera(50, 1, 0.1, 200)
  const tilt = (CAMERA_TILT_DEG * Math.PI) / 180
  let camOffsetY = Math.sin(tilt) * CAMERA_DISTANCE_PC
  let camOffsetZ = Math.cos(tilt) * CAMERA_DISTANCE_PC

  let mapView: MapView | null = null
  let christmas: Christmas | null = null
  let structuresView: StructuresView | null = null
  let turretsView: TurretsView | null = null
  let dayNight: DayNight | null = null
  let propsView: PropsView | null = null
  let placement: TurretPlacement = { active: false, selected: null }
  const sun = new DirectionalLight(0xfff1d6, assets ? 2.1 : 1.2)
  sun.position.set(5, 10, 4)
  scene.add(sun, sun.target)
  if (assets) {
    // Sky-blue from above, grass-green bounce from below: colorful even in the shade.
    const hemi = new HemisphereLight(0xd6f0ff, 0x6f9a3c, 1.25)
    scene.add(hemi)
    // Day/night: eases these lights + sky between the palettes (data/dayNight.ts).
    dayNight = createDayNight(scene, world, { sun, hemi, fog, background })
    sun.castShadow = shadows
    const cam = sun.shadow.camera
    cam.left = -SHADOW_HALF
    cam.right = SHADOW_HALF
    cam.top = SHADOW_HALF
    cam.bottom = -SHADOW_HALF
    cam.near = 1
    cam.far = 60
    sun.shadow.mapSize.set(SHADOW_MAP_SIZE, SHADOW_MAP_SIZE)
    sun.shadow.bias = -0.0005
    sun.shadow.normalBias = 0.03
    mapView = createMapView(scene, assets)
    const forestPines = createScenery(scene, world.map.theme)
    if (isChristmas(new Date())) christmas = createChristmas(scene, forestPines, mapView.hole)
    structuresView = createStructuresView(scene, world, assets)
    turretsView = createTurretsView(scene, world, assets)
    propsView = createPropsView(scene, world)
  } else {
    scene.add(new AmbientLight(0xffffff, 0.6))
    // Ground on the (x, z) plane — game logic is 2D on this plane.
    const arenaSize = world.arena.halfSize * 2
    const ground = new Mesh(
      new PlaneGeometry(arenaSize, arenaSize),
      new MeshLambertMaterial({ color: 0x3a4a3a }),
    )
    ground.rotation.x = -Math.PI / 2
    scene.add(ground)
    const grid = new GridHelper(arenaSize, arenaSize / 2, 0x556655, 0x445544)
    grid.position.y = 0.01
    scene.add(grid)
  }
  let lastRenderMs = performance.now()
  /** What the camera looks at: the player, or the base while placing a turret. */
  const focus = { x: world.player.x, z: world.player.z }
  /** Camera easing toward a new focus (per second). */
  const FOCUS_SPEED = 6
  /** While placing a turret: zoom out and look a bit south so the whole base clears the bar. */
  const PLACEMENT_ZOOM = 1.4
  const PLACEMENT_SHIFT_Z = 3.5
  /** Seconds the camera takes to come back to the player after placing. */
  const RETURN_TIME = 0.5
  let returnTime = 0
  let zoom = 1

  const shadowMat = new MeshBasicMaterial({
    color: 0x000000,
    transparent: true,
    opacity: SHADOW_OPACITY,
    depthWrite: false,
  })

  // Placeholder player: capsule + "nose" showing the facing + blob shadow (no shadow maps).
  const pDef = world.playerDef
  const player = new Group()
  const bodyMat = new MeshLambertMaterial({ color: PLAYER_COLOR })
  const body = new Mesh(footCapsule(pDef.radius, pDef.height), bodyMat)
  const nose = new Mesh(
    new BoxGeometry(0.22, 0.22, 0.3),
    new MeshLambertMaterial({ color: 0xffd24f }),
  )
  nose.position.set(0, pDef.height * 0.7, pDef.radius + 0.05)
  const playerShadow = new Mesh(shadowDisc(pDef.radius * 1.2), shadowMat)
  player.add(body, nose, playerShadow)
  scene.add(player)
  const characters = options.characters ?? null
  let deathSmoke: DeathSmoke | null = null
  let playerView: PlayerView | null = null
  /** Model the player view was built from: swapped when a run starts with another character. */
  let playerModel = characterModel(world.character?.id)
  let zombiesView: ZombiesView | null = null
  let bossView: BossView | null = null
  let botsView: BotsView | null = null
  let ghostsView: GhostsView | null = null
  const shake = { x: 0, z: 0 }
  if (characters) {
    // Real models: keep only the blob shadows of the placeholders.
    body.visible = false
    nose.visible = false
    deathSmoke = createDeathSmoke(scene)
    playerView = createPlayerView(
      scene,
      characterTemplate(characters, world.character?.id),
      deathSmoke,
      characters.weapons,
    )
    zombiesView = createZombiesView(scene, world, characters.zombies, deathSmoke)
    ghostsView = createGhostsView(scene, characters, deathSmoke)
    botsView = createBotsView(
      scene,
      characters,
      deathSmoke,
      () => new Mesh(shadowDisc(pDef.radius * 1.2), shadowMat),
    )
    if (characters.boss) {
      bossView = createBossView(scene, world, characters.boss, deathSmoke)
    }
  }
  // Mystery Box crate on `map.box`, driven by the simulated roll (`world.box`).
  const mysteryBox =
    assets && world.map.box
      ? createMysteryBoxView(scene, world, characters?.weapons ?? new Map())
      : null

  // Melee slash crescents (knife / katana / axe).
  const meleeTrail = createMeleeTrail(scene, world)

  // Arc arrows toward the active spawn points (+ ground markers in debug).
  const spawnIndicators = createSpawnIndicators(scene, world, options.showSpawnMarkers ?? false)
  // Fire on burning zombies (shotgun mods).
  const burnView = createBurnView(scene)
  // Shock round arcs (SMG mods).
  const shockView = createShockView(scene, world.arcs.length)
  // Railgun burning trails (sniper mods).
  const trailView = createTrailView(scene, world.trails.length)
  // Ult bullets, cards and dash streak.
  const ultView = createUltView(scene)
  const rageView = createRageView(scene)
  // Bombernite's ult: where it will land, and the bundle.
  const ultAimView = createUltAimView(scene)
  const ultBombView = characters?.bundle ? createUltBombView(scene, characters.bundle) : null
  let ultAim: { x: number; z: number } = { x: 0, z: 0 }

  // Zombies: one instanced draw call for bodies, one for shadows.
  const eDef = world.enemyDef
  const maxEnemies = world.enemies.length
  const zombies = new InstancedMesh(
    footCapsule(eDef.radius, eDef.height),
    new MeshLambertMaterial({ color: 0xd9534f }),
    maxEnemies,
  )
  const zombieShadows = new InstancedMesh(shadowDisc(eDef.radius * 1.2), shadowMat, maxEnemies)
  for (const mesh of [zombies, zombieShadows]) {
    mesh.frustumCulled = false
    mesh.count = 0
    scene.add(mesh)
  }
  zombies.visible = !characters

  // Projectiles: one instanced draw call for the whole pool; size and color per weapon
  // (stretched along the velocity, like a tracer).
  const projectiles = new InstancedMesh(
    new BoxGeometry(1, 1, 1),
    new MeshBasicMaterial({ color: 0xffffff }),
    world.projectiles.length,
  )
  projectiles.frustumCulled = false
  projectiles.count = 0
  projectiles.setColorAt(0, shotColor) // creates the instance color buffer
  scene.add(projectiles)

  // Shotgun pellet explosions: quick orange balls that grow and vanish (one draw call).
  const blastFx = new InstancedMesh(
    new IcosahedronGeometry(1, 1),
    new MeshBasicMaterial({ color: 0xffa23a, transparent: true, opacity: 0.6, depthWrite: false }),
    world.blasts.length,
  )
  blastFx.frustumCulled = false
  blastFx.count = 0
  scene.add(blastFx)
  const blastSeen = world.blasts.map(() => -1)
  const blastLife = world.blasts.map(() => 0)

  // Reused for instance matrices (no allocation per frame).
  const dummy = new Object3D()

  // Reused for mouse aim picking.
  const raycaster = new Raycaster()
  const ndc = new Vector2()
  const aimPlane = new Plane(new Vector3(0, 1, 0), -PROJECTILE_HEIGHT)
  const hit = new Vector3()

  const resize = () => {
    const w = canvas.clientWidth
    const h = canvas.clientHeight
    renderer.setSize(w, h, false)
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    const d = cameraDistance(w, h)
    camOffsetY = Math.sin(tilt) * d
    camOffsetZ = Math.cos(tilt) * d
  }
  const projected = new Vector3()
  resize()

  return {
    render(world, alpha, timeScale = 1) {
      const nowMs = performance.now()
      const dt = Math.min(0.1, (nowMs - lastRenderMs) / 1000) * timeScale
      lastRenderMs = nowMs
      const p = world.player
      const px = p.prevX + (p.x - p.prevX) * alpha
      const pz = p.prevZ + (p.z - p.prevZ) * alpha

      player.position.set(px, 0, pz)
      player.rotation.y = Math.atan2(p.facingX, p.facingZ)

      // Blink while invulnerable after a hit.
      const hurtFlash = p.hurtTimer > 0 && Math.floor(p.hurtTimer * HURT_BLINK_HZ) % 2 === 0
      bodyMat.color.setHex(hurtFlash ? HURT_COLOR : PLAYER_COLOR)

      const fx = placement.active ? (world.map.playerStart?.x ?? 0) : px
      const fz = placement.active ? (world.map.playerStart?.z ?? 0) + PLACEMENT_SHIFT_Z : pz
      zoom += ((placement.active ? PLACEMENT_ZOOM : 1) - zoom) * Math.min(1, dt * FOCUS_SPEED)
      if (Math.abs(zoom - 1) < 0.002) zoom = 1
      if (placement.active) returnTime = RETURN_TIME
      if (placement.active || returnTime > 0) {
        // Ease toward the base, then back to the player for a moment; exact follow otherwise.
        if (!placement.active) returnTime -= dt
        const k = Math.min(1, dt * FOCUS_SPEED)
        focus.x += (fx - focus.x) * k
        focus.z += (fz - focus.z) * k
        if (!placement.active && returnTime <= 0) {
          focus.x = fx
          focus.z = fz
          zoom = 1
        }
      } else {
        focus.x = fx
        focus.z = fz
      }
      // Brute slam tremor: shake the whole view (offset only, the focus itself stays exact).
      bossView?.shake(shake)
      camera.position.set(
        focus.x + shake.x,
        camOffsetY * zoom,
        focus.z + camOffsetZ * zoom + shake.z,
      )
      camera.lookAt(focus.x + shake.x, 0, focus.z + shake.z)
      spawnIndicators.update(world, px, pz, nowMs)
      burnView.update(world, alpha, nowMs / 1000)
      shockView.update(world)
      trailView.update(world, nowMs / 1000)
      ultView.update(world, alpha, px, pz, dt)
      rageView.update(world, px, pz, dt)
      ultAimView.update(world, alpha, px, pz, ultAim)
      ultBombView?.update(world, alpha, dt)
      dayNight?.update(world, dt, px, pz)
      propsView?.update(dt, dayNight?.night() ?? 0)
      christmas?.update(dt, dayNight?.night() ?? 0)
      if (mapView) {
        mapView.update(dt, px, pz)
        // The shadow box follows the player (snapped to texels to avoid shimmering).
        const texel = (SHADOW_HALF * 2) / SHADOW_MAP_SIZE
        const sx = Math.round(focus.x / texel) * texel
        const sz = Math.round(focus.z / texel) * texel
        sun.target.position.set(sx, 0, sz)
        sun.position.set(sx + SUN_OFFSET.x, SUN_OFFSET.y, sz + SUN_OFFSET.z)
      }
      const model = characterModel(world.character?.id)
      if (characters && deathSmoke && playerView && model !== playerModel) {
        playerModel = model
        playerView.dispose()
        playerView = createPlayerView(
          scene,
          characterTemplate(characters, world.character?.id),
          deathSmoke,
          characters.weapons,
        )
      }
      playerShadow.visible = playerView
        ? playerView.update(world, px, pz, Math.atan2(p.facingX, p.facingZ), dt, alpha)
        : true
      zombiesView?.update(world, alpha, dt, focus.x, focus.z)
      botsView?.update(world, alpha, dt)
      ghostsView?.update(world, alpha, dt)
      bossView?.update(world, alpha, dt)
      meleeTrail.update(world, dt)
      deathSmoke?.update(dt)
      structuresView?.update(world, dt, nowMs)
      turretsView?.update(world, alpha, nowMs, placement)
      mysteryBox?.update(world, dt)

      // Zombies (facing the player).
      let n = 0
      const enemies = world.enemies
      dummy.rotation.set(0, 0, 0)
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]
        if (!e?.active) continue
        const ex = e.prevX + (e.x - e.prevX) * alpha
        const ez = e.prevZ + (e.z - e.prevZ) * alpha
        const scale = (enemyKinds[e.kind]?.radius ?? eDef.radius) / eDef.radius
        dummy.position.set(ex, 0, ez)
        dummy.rotation.y = Math.atan2(px - ex, pz - ez)
        dummy.scale.setScalar(scale)
        dummy.updateMatrix()
        zombies.setMatrixAt(n, dummy.matrix)
        zombieShadows.setMatrixAt(n, dummy.matrix)
        n++
      }
      dummy.scale.set(1, 1, 1)
      zombies.count = n
      zombieShadows.count = n
      zombies.instanceMatrix.needsUpdate = true
      zombieShadows.instanceMatrix.needsUpdate = true

      // Projectiles.
      n = 0
      const pool = world.projectiles
      dummy.rotation.set(0, 0, 0)
      for (let i = 0; i < pool.length; i++) {
        const pr = pool[i]
        if (!pr?.active) continue
        const look = pr.tracer ? TRACER_LOOK : (SHOT_LOOKS[pr.weapon] ?? TURRET_LOOK)
        dummy.position.set(
          pr.prevX + (pr.x - pr.prevX) * alpha,
          PROJECTILE_HEIGHT,
          pr.prevZ + (pr.z - pr.prevZ) * alpha,
        )
        dummy.rotation.y = Math.atan2(pr.vx, pr.vz)
        dummy.scale.set(look.width, look.width, look.length)
        dummy.updateMatrix()
        projectiles.setColorAt(n, shotColor.setHex(look.color))
        projectiles.setMatrixAt(n++, dummy.matrix)
      }
      dummy.scale.set(1, 1, 1)
      projectiles.count = n
      projectiles.instanceMatrix.needsUpdate = true
      if (projectiles.instanceColor) projectiles.instanceColor.needsUpdate = true

      // Explosions (new entries in the world's ring start an effect).
      n = 0
      for (let i = 0; i < world.blasts.length; i++) {
        const b = world.blasts[i]
        if (!b) continue
        if (b.tick !== blastSeen[i]) {
          blastSeen[i] = b.tick
          blastLife[i] = b.tick >= 0 ? BLAST_FX_TIME : 0
        }
        const life = blastLife[i] ?? 0
        if (life <= 0) continue
        blastLife[i] = life - dt
        const u = 1 - life / BLAST_FX_TIME
        dummy.position.set(b.x, PROJECTILE_HEIGHT * 0.7, b.z)
        dummy.scale.setScalar(b.radius * (0.35 + 0.75 * u) * (1 - u * u * 0.6))
        dummy.updateMatrix()
        blastFx.setMatrixAt(n++, dummy.matrix)
      }
      dummy.scale.set(1, 1, 1)
      blastFx.count = n
      if (n > 0) blastFx.instanceMatrix.needsUpdate = true

      renderer.render(scene, camera)
    },
    worldToScreen(x, y, z, out) {
      projected.set(x, y, z).project(camera)
      out.x = (projected.x * 0.5 + 0.5) * canvas.clientWidth
      out.y = (-projected.y * 0.5 + 0.5) * canvas.clientHeight
    },
    screenToGround(clientX, clientY, out) {
      const rect = canvas.getBoundingClientRect()
      ndc.set(
        ((clientX - rect.left) / rect.width) * 2 - 1,
        -((clientY - rect.top) / rect.height) * 2 + 1,
      )
      raycaster.setFromCamera(ndc, camera)
      if (!raycaster.ray.intersectPlane(aimPlane, hit)) return false
      out.x = hit.x
      out.z = hit.z
      return true
    },
    resize,
    setNightOverride(night) {
      dayNight?.setOverride(night)
    },
    setRainOverride(rain) {
      dayNight?.setRainOverride(rain)
    },
    setUltAim(aim) {
      ultAim = aim
    },
    setTurretPlacement(next) {
      placement = next
    },
    stats(out) {
      out.drawCalls = renderer.info.render.calls
      out.triangles = renderer.info.render.triangles
    },
    info() {
      return {
        geometries: renderer.info.memory.geometries,
        textures: renderer.info.memory.textures,
      }
    },
    dispose() {
      botsView?.dispose()
      ghostsView?.dispose()
      bossView?.dispose()
      burnView.dispose()
      shockView.dispose()
      trailView.dispose()
      ultView.dispose()
      rageView.dispose()
      ultAimView.dispose()
      ultBombView?.dispose()
      renderer.dispose()
      // The game is disposed only when another map is picked: its canvas is replaced, so free
      // this WebGL context now (browsers allow only a few).
      renderer.forceContextLoss()
    },
  }
}
