import {
  type AnimationAction,
  AnimationMixer,
  Box3,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DirectionalLight,
  HemisphereLight,
  LoopOnce,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  Scene,
  type WebGLRenderer,
} from 'three'
import type { WeaponId } from '../data/weapons'
import {
  type CharacterTemplate,
  cloneCharacter,
  createFaceBlinker,
  prepareWeaponClip,
  splitClip,
} from './characters'
import { createWeaponView, type WeaponTemplate, type WeaponView } from './weapons'

/**
 * [provisional] Circular platform proportions derived dynamically from the measured Trooper
 * bounding box (never hardcoded world dimensions). Strictly flat grey tones: no glow, no
 * emissive material, no light beam, no platform lights.
 */
export const LOBBY_PLATFORM = {
  /** Platform outer diameter = measured character max width * diameterFactor. */
  diameterFactor: 1.5,
  /** Platform height = measured character height * heightFactor. */
  heightFactor: 0.1,
  /** Outer dark rim takes ~20% of the total radius. */
  rimRadiusFraction: 0.2,
  /** Subtle bevel taper on the outer wall (bottomRadius = topRadius * bottomTaper). */
  bottomTaper: 1.06,
  /** Flat Lambert grey palette matching the clean cartoon lobby theme. */
  outerColor: 0x56606b,
  innerColor: 0x808b97,
  segments: 48,
} as const

const MAX_DPR = 2
const FALLBACK_BG = '#8fd3ff'
/** Seconds between random idle showcase one-shots (fire_pistol or reload_pistol). */
const ACTION_MIN_S = 6
const ACTION_MAX_S = 10
/** Upper-body cross-fade speed (1/s), matching `render/characters.ts`. */
const UPPER_FADE_SPEED = 14
/** 3/4 hero yaw turning the Trooper toward the camera so face and pistol silhouette read clearly. */
const TROOPER_YAW = 0.5
/** Vertical FOV (degrees) for low-distortion character framing. */
const CAMERA_FOV_DEG = 35

export type LobbyMetrics = {
  characterHeight: number
  characterWidth: number
  platformDiameter: number
  platformHeight: number
  usedIdleFallback: boolean
}

export type LobbyScene = {
  readonly metrics: LobbyMetrics
  render(dt: number): void
  resize(): void
  /** Disposes every geometry, material, skeleton boneTexture and mixer owned by the lobby scene. */
  dispose(): void
}

function readLobbyBackgroundColor(): Color {
  const raw = getComputedStyle(document.documentElement).getPropertyValue('--lobby-bg').trim()
  const color = new Color()
  try {
    color.set(raw || FALLBACK_BG)
  } catch {
    color.set(FALLBACK_BG)
  }
  return color
}

/**
 * Lightweight 3D scene for Lobby 1.0:
 * - Reuses the game's Trooper (`trooper_base_game.glb`) and pistol (`pistol.glb`) templates.
 * - Measures the posed Trooper bounding box to size the flat circular grey platform.
 * - Plays `idle` (lower) + `hold_pistol` (upper), code blink (2–5 s), and periodic
 *   `fire_pistol` / `reload_pistol` one-shots (6–10 s) synced with the pistol clips.
 * - General lighting only (hemisphere + one directional) + blob shadow, DPR <= 2.
 */
export function createLobbyScene(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  playerTemplate: CharacterTemplate,
  pistolTemplate: WeaponTemplate | null,
): LobbyScene {
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR))
  renderer.toneMapping = NeutralToneMapping
  renderer.toneMappingExposure = 1.0
  // Lobby uses a lightweight blob shadow, never shadow maps.
  renderer.shadowMap.enabled = false

  const scene = new Scene()
  const bgColor = readLobbyBackgroundColor()
  scene.background = bgColor

  // General ambient + key light (no spot/point light on the platform).
  const hemi = new HemisphereLight(0xf2f9ff, 0x7b8996, 1.35)
  const keyLight = new DirectionalLight(0xfff7ea, 1.6)
  keyLight.position.set(-2.4, 4.4, 4.2)
  scene.add(hemi, keyLight)

  // Clone Trooper from the shared template (reusing geometry & material; own skeleton & mixer).
  const { root, mesh } = cloneCharacter(playerTemplate)
  scene.add(root)
  const mixer = new AnimationMixer(root)
  const blinker = createFaceBlinker(root)
  blinker.reset()

  const idleClip = playerTemplate.clips.get('idle')
  if (!idleClip) throw new Error('Trooper template is missing "idle" clip')

  const holdClip = playerTemplate.clips.get('hold_pistol')
  const fireClip = playerTemplate.clips.get('fire_pistol')
  const reloadClip = playerTemplate.clips.get('reload_pistol')

  let usedIdleFallback = false
  let upperAll: AnimationAction[] = []
  let upperWeight = new Map<AnimationAction, number>()
  let holdAction: AnimationAction | null = null
  let fireAction: AnimationAction | null = null
  let reloadAction: AnimationAction | null = null
  let targetUpper: AnimationAction | null = null
  let idleLower: AnimationAction | null = null
  let fullIdle: AnimationAction | null = null

  const makeOnce = (action: AnimationAction) => {
    action.setLoop(LoopOnce, 1)
    action.clampWhenFinished = true
    return action
  }

  if (holdClip) {
    idleLower = mixer.clipAction(splitClip(idleClip, false))
    idleLower.play()

    holdAction = mixer.clipAction(prepareWeaponClip(holdClip, holdClip))
    upperAll.push(holdAction)
    if (fireClip) {
      fireAction = makeOnce(mixer.clipAction(prepareWeaponClip(fireClip, holdClip)))
      upperAll.push(fireAction)
    }
    if (reloadClip) {
      reloadAction = makeOnce(mixer.clipAction(prepareWeaponClip(reloadClip, holdClip)))
      upperAll.push(reloadAction)
    }
    upperWeight = new Map(upperAll.map((a) => [a, a === holdAction ? 1 : 0]))
    targetUpper = holdAction
    holdAction.setEffectiveWeight(1).play()
  } else {
    usedIdleFallback = true
    console.warn('Lobby Trooper: missing hold_pistol clip, falling back to full idle')
    fullIdle = mixer.clipAction(idleClip)
    fullIdle.play()
  }

  // Evaluate pose at t = 0 BEFORE attaching the pistol so we measure the character itself.
  mixer.update(0)
  root.updateMatrixWorld(true)
  mesh.computeBoundingBox()
  const measuredBox = mesh.boundingBox
    ? mesh.boundingBox.clone().applyMatrix4(mesh.matrixWorld)
    : new Box3().setFromObject(root)
  const characterHeight = Math.max(0.01, measuredBox.max.y - measuredBox.min.y)
  const characterWidth = Math.max(
    0.01,
    measuredBox.max.x - measuredBox.min.x,
    measuredBox.max.z - measuredBox.min.z,
  )

  const platformDiameter = characterWidth * LOBBY_PLATFORM.diameterFactor
  const platformHeight = characterHeight * LOBBY_PLATFORM.heightFactor
  const outerRadius = platformDiameter / 2
  const innerRadius = outerRadius * (1 - LOBBY_PLATFORM.rimRadiusFraction)
  /** Top face of the inner disc (2 mm above the outer cylinder to prevent Z-fighting). */
  const PLATFORM_TOP_Y = 0.002

  // Flat circular platform (Fortnite middle-podium silhouette, strictly zero glow/emissive/light).
  const outerGeo = new CylinderGeometry(
    outerRadius,
    outerRadius * LOBBY_PLATFORM.bottomTaper,
    platformHeight,
    LOBBY_PLATFORM.segments,
  )
  const outerMat = new MeshLambertMaterial({ color: LOBBY_PLATFORM.outerColor })
  const outerMesh = new Mesh(outerGeo, outerMat)
  outerMesh.position.set(0, -platformHeight / 2, 0)
  scene.add(outerMesh)

  const innerGeo = new CircleGeometry(innerRadius, LOBBY_PLATFORM.segments)
  innerGeo.rotateX(-Math.PI / 2)
  const innerMat = new MeshLambertMaterial({ color: LOBBY_PLATFORM.innerColor })
  const innerMesh = new Mesh(innerGeo, innerMat)
  innerMesh.position.set(0, PLATFORM_TOP_Y, 0)
  scene.add(innerMesh)

  // Lightweight blob shadow on top of the inner disc, tight under the Trooper's boots.
  const shadowGeo = new CircleGeometry(characterWidth * 0.3, 32)
  shadowGeo.rotateX(-Math.PI / 2)
  const shadowMat = new MeshBasicMaterial({
    color: 0x161d26,
    transparent: true,
    opacity: 0.24,
    depthWrite: false,
  })
  const shadowMesh = new Mesh(shadowGeo, shadowMat)
  shadowMesh.position.set(0, PLATFORM_TOP_Y + 0.002, 0)
  scene.add(shadowMesh)

  // Center the Trooper's feet (model origin) on the top face of the platform, facing 3/4.
  root.position.set(0, PLATFORM_TOP_Y, 0)
  root.rotation.y = TROOPER_YAW

  // Attach the starting pistol to `weaponR` using the shared game `WeaponView`.
  let weaponView: WeaponView | null = null
  const socket = root.getObjectByName('weaponR') ?? root.getObjectByName('weapon.R')
  if (socket && pistolTemplate) {
    const pistolMap = new Map<WeaponId, WeaponTemplate>([['pistol', pistolTemplate]])
    weaponView = createWeaponView(socket, pistolMap)
    weaponView.equip('pistol')
  }

  // Dedicated lobby camera: perspective, slightly above character mid-height, framed proportionally.
  const camera = new PerspectiveCamera(CAMERA_FOV_DEG, 1, 0.1, 50)
  const lookY = characterHeight * 0.42
  const totalHeight = characterHeight + platformHeight
  const halfFovRad = ((CAMERA_FOV_DEG / 2) * Math.PI) / 180
  const baseDistance = (totalHeight / 2 / Math.tan(halfFovRad)) * 1.56

  const updateCamera = () => {
    const w = Math.max(1, canvas.clientWidth)
    const h = Math.max(1, canvas.clientHeight)
    const aspect = w / h
    renderer.setSize(w, h, false)
    camera.aspect = aspect
    // Keep the Trooper + platform comfortably clear of left/right columns on narrower viewports.
    const minHorizontalSpan = platformDiameter * 2.6
    const hHalfFov = Math.atan(Math.tan(halfFovRad) * aspect)
    const horizontalDist = minHorizontalSpan / 2 / Math.max(0.25, Math.tan(hHalfFov))
    const dist = Math.max(baseDistance, horizontalDist)
    camera.position.set(0, lookY + dist * 0.2, dist)
    camera.lookAt(0, lookY, 0)
    camera.updateProjectionMatrix()
  }
  updateCamera()

  // Periodic showcase one-shot (fire_pistol or reload_pistol every 6–10 s, no shot/flash/sound).
  const nextActionDelay = () => ACTION_MIN_S + Math.random() * (ACTION_MAX_S - ACTION_MIN_S)
  let nextActionIn = nextActionDelay()
  let lastActionKind: 'fire' | 'reload' | null = null

  const startUpper = (action: AnimationAction) => {
    action.reset()
    action.timeScale = 1
    action.setEffectiveWeight(upperWeight.get(action) ?? 0)
    action.play()
    targetUpper = action
  }
  const finished = (a: AnimationAction) => a.paused || a.time >= a.getClip().duration - 1e-4

  const triggerShowcaseAction = () => {
    if (!holdAction || usedIdleFallback) return
    const choices: Array<{ kind: 'fire' | 'reload'; action: AnimationAction }> = []
    if (fireAction) choices.push({ kind: 'fire', action: fireAction })
    if (reloadAction) choices.push({ kind: 'reload', action: reloadAction })
    if (choices.length === 0) return
    // Pick randomly, with slight preference to vary when both exist.
    let pick = choices[Math.floor(Math.random() * choices.length)] as (typeof choices)[number]
    if (choices.length > 1 && pick.kind === lastActionKind && Math.random() < 0.65) {
      pick = choices.find((c) => c.kind !== lastActionKind) ?? pick
    }
    lastActionKind = pick.kind
    startUpper(pick.action)
    // Sync weapon moving parts (pistol slide / mag) without calling weaponView.flash().
    weaponView?.play(pick.kind, 1)
  }

  let disposed = false

  const metrics: LobbyMetrics = {
    characterHeight,
    characterWidth,
    platformDiameter,
    platformHeight,
    usedIdleFallback,
  }

  return {
    metrics,
    render(dt) {
      if (disposed) return
      const stepDt = Math.min(0.1, Math.max(0, dt))

      if (holdAction && targetUpper) {
        if (targetUpper === holdAction) {
          nextActionIn -= stepDt
          if (nextActionIn <= 0) {
            triggerShowcaseAction()
            nextActionIn = nextActionDelay()
          }
        } else if (finished(targetUpper)) {
          startUpper(holdAction)
        }

        const fk = Math.min(1, stepDt * UPPER_FADE_SPEED)
        for (const a of upperAll) {
          const cur = upperWeight.get(a) ?? 0
          const goal = a === targetUpper ? 1 : 0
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
      }

      mixer.update(stepDt)
      weaponView?.update(stepDt)
      blinker.update(stepDt)
      renderer.render(scene, camera)
    },
    resize() {
      if (disposed) return
      bgColor.copy(readLobbyBackgroundColor())
      updateCamera()
    },
    dispose() {
      if (disposed) return
      disposed = true
      idleLower?.stop()
      fullIdle?.stop()
      mixer.stopAllAction()
      mixer.uncacheRoot(root)
      weaponView?.dispose()
      weaponView = null
      // Release the cloned SkinnedMesh's GPU boneTexture so renderer.info.memory.textures stays flat.
      mesh.skeleton?.dispose()
      root.removeFromParent()
      outerGeo.dispose()
      outerMat.dispose()
      innerGeo.dispose()
      innerMat.dispose()
      shadowGeo.dispose()
      shadowMat.dispose()
      scene.clear()
      upperAll = []
      upperWeight.clear()
    },
  }
}
