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
  type FaceBlinker,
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

/** Weapon paired with the dedicated Trooper lobby animations (`lobby_idle`, `lobby_scan`, `lobby_rifle_up`). */
export const LOBBY_WEAPON_ID: WeaponId = 'assault_rifle'

const MAX_DPR = 2
const FALLBACK_BG = '#8fd3ff'
/** Seconds between dedicated lobby one-shot showcases (`lobby_scan` / `lobby_rifle_up`). */
const ACTION_MIN_S = 6
const ACTION_MAX_S = 10
/** Cross-fade duration (s) between `lobby_idle` and one-shot lobby clips. */
const FADE_SECONDS = 0.22
/** Subtle 3/4 yaw so `lobby_idle`, `lobby_rifle_up` and `lobby_scan` all read cleanly toward camera. */
const TROOPER_YAW = 0.22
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
 * - Reuses the game's Trooper (`trooper_base_game.glb`) and `assault_rifle.glb` templates.
 * - Measures the posed Trooper bounding box to size the flat circular grey platform.
 * - Plays the dedicated full-body lobby animations (`lobby_idle` loop, plus `lobby_scan` and
 *   `lobby_rifle_up` one-shots every 6–10 s), preserving their authored blinks and left-eye wink.
 * - General lighting only (hemisphere + one directional) + blob shadow, DPR <= 2.
 */
export function createLobbyScene(
  renderer: WebGLRenderer,
  canvas: HTMLCanvasElement,
  playerTemplate: CharacterTemplate,
  weaponTemplate: WeaponTemplate | null,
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

  const lobbyIdleClip = playerTemplate.clips.get('lobby_idle')
  const lobbyScanClip = playerTemplate.clips.get('lobby_scan')
  const lobbyRifleUpClip = playerTemplate.clips.get('lobby_rifle_up')
  const baseClip = lobbyIdleClip ?? playerTemplate.clips.get('idle')
  if (!baseClip) {
    throw new Error('Trooper template is missing both "lobby_idle" and "idle" clips')
  }

  const makeOnce = (action: AnimationAction) => {
    action.setLoop(LoopOnce, 1)
    action.clampWhenFinished = true
    return action
  }

  let usedIdleFallback = false
  let blinker: FaceBlinker | null = null
  const baseAction = mixer.clipAction(baseClip)
  const oneShots: Array<{ name: string; action: AnimationAction }> = []

  if (lobbyIdleClip) {
    // Dedicated lobby clips drive all 6 face bones cleanly (including natural blinks & scan wink).
    if (lobbyScanClip)
      oneShots.push({ name: 'lobby_scan', action: makeOnce(mixer.clipAction(lobbyScanClip)) })
    if (lobbyRifleUpClip) {
      oneShots.push({
        name: 'lobby_rifle_up',
        action: makeOnce(mixer.clipAction(lobbyRifleUpClip)),
      })
    }
  } else {
    usedIdleFallback = true
    console.warn('Lobby Trooper: missing lobby_idle clip, falling back to generic idle')
    blinker = createFaceBlinker(root)
    blinker.reset()
  }

  baseAction.play()
  let activeAction: AnimationAction = baseAction
  let activeOneShot: AnimationAction | null = null

  // Evaluate pose at t = 0 BEFORE attaching the weapon so we measure the character itself.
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

  // Attach the rifle to `weaponR` using the shared game `WeaponView`.
  let weaponView: WeaponView | null = null
  const socket = root.getObjectByName('weaponR') ?? root.getObjectByName('weapon.R')
  if (socket && weaponTemplate) {
    const weaponMap = new Map<WeaponId, WeaponTemplate>([[LOBBY_WEAPON_ID, weaponTemplate]])
    weaponView = createWeaponView(socket, weaponMap)
    weaponView.equip(LOBBY_WEAPON_ID)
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

  // Periodic lobby one-shots (`lobby_scan` or `lobby_rifle_up` every 6–10 s).
  const nextActionDelay = () => ACTION_MIN_S + Math.random() * (ACTION_MAX_S - ACTION_MIN_S)
  let nextActionIn = nextActionDelay()
  let lastOneShotName: string | null = null

  const finished = (a: AnimationAction) => a.paused || a.time >= a.getClip().duration - 1e-4

  const triggerShowcaseAction = () => {
    if (oneShots.length === 0) return
    let pick = oneShots[Math.floor(Math.random() * oneShots.length)] as (typeof oneShots)[number]
    if (oneShots.length > 1 && pick.name === lastOneShotName && Math.random() < 0.7) {
      pick = oneShots.find((c) => c.name !== lastOneShotName) ?? pick
    }
    lastOneShotName = pick.name
    pick.action.reset()
    pick.action.setEffectiveWeight(1)
    pick.action.play()
    activeAction.crossFadeTo(pick.action, FADE_SECONDS, false)
    activeAction = pick.action
    activeOneShot = pick.action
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

      if (activeOneShot) {
        if (finished(activeOneShot)) {
          baseAction.reset()
          baseAction.setEffectiveWeight(1)
          baseAction.play()
          activeOneShot.crossFadeTo(baseAction, FADE_SECONDS, false)
          activeAction = baseAction
          activeOneShot = null
          nextActionIn = nextActionDelay()
        }
      } else if (oneShots.length > 0) {
        nextActionIn -= stepDt
        if (nextActionIn <= 0) {
          triggerShowcaseAction()
        }
      }

      mixer.update(stepDt)
      weaponView?.update(stepDt)
      blinker?.update(stepDt)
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
    },
  }
}
