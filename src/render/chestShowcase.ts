import {
  type AnimationAction,
  AnimationMixer,
  Box3,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  LoopOnce,
  LoopRepeat,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  type Object3D,
  PerspectiveCamera,
  PlaneGeometry,
  PointLight,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { SKIN_RARITIES, type SkinRarity } from '../data/store'
import { CHEST_URLS, disposeTree } from './storeThumbs'

const MAX_DPR = 2
const FOV = 30
/** Clips authored in `art/props/reward_chest.blend` (see MODELS.md). */
const DROP_CLIP = 'chest_drop'
const SHAKE_CLIP = 'chest_shake'
const OPEN_CLIP = 'chest_open'
/** Clips are authored at 24 fps; `drop_impact_frame` (root extras) is in those frames. */
const CLIP_FPS = 24
const DEFAULT_IMPACT_FRAME = 8
const DROP_TO_SHAKE_FADE = 0.15
const SHAKE_TO_OPEN_FADE = 0.1
const DEFAULT_LIGHT_INTENSITY = 4
const DEFAULT_LIGHT_DISTANCE = 3
const LIGHT_RAMP_SECONDS = 0.4
/**
 * Facing: the front (lock, local +Z) toward the camera, turned a little to the viewer's left
 * (user request: "para a frente inclinado um pouco para a esquerda").
 */
const YAW = -0.35
/** How much of the stage the resting chest fills (the drop falls in from above the frame). */
const FILL = 0.62

/** A chest or crate with the clips above. Its nodes are named `<node>_body`, `_pivot`, `_light`. */
export type ChestModel = { url: string; node: string; color: string }

/** The store's chest of a rarity. */
export function chestModel(rarity: SkinRarity): ChestModel {
  return {
    url: CHEST_URLS[rarity],
    node: `reward_chest_${rarity}`,
    color: SKIN_RARITIES[rarity].color,
  }
}

export type ChestShowcase = {
  /** Plays the drop again from the top. */
  replay(): void
  /** Opening mode: transitions to `chest_open` with the interior rarity light. */
  open(): void
  dispose(): void
}

export type ChestShowcaseOptions = {
  /** `'detail'` plays drop once; `'opening'` loops shake after drop and supports `open()`. */
  mode?: 'detail' | 'opening'
  /** Horizontal rotation in radians (defaults to -0.35). */
  yaw?: number
  /** The chest hits the ground (frame `drop_impact_frame` of the drop). */
  onImpact?: () => void
  /** Opening mode: called once `chest_open` finishes (or immediately if the clip is missing). */
  onOpened?: () => void
  /** The model or WebGL failed: the caller shows the still picture instead. */
  onFail?: (e: unknown) => void
  /** Skip the fall and show the chest already resting (reduced motion). */
  still?: boolean
}

/**
 * 3D stage of the store's chest detail: a chest (or the run's crate) plays `chest_drop` (falls
 * from above, hits the ground, settles) facing forward and turned a little left. Modeled on
 * `render/characterShowcase.ts`: its own WebGL context, created when the detail opens and fully
 * disposed when it closes. It only renders while the clip plays (then one last frame), so an idle
 * detail screen costs nothing.
 */
export function createChestShowcase(
  container: HTMLElement,
  chest: ChestModel,
  options: ChestShowcaseOptions = {},
): ChestShowcase {
  const canvas = document.createElement('canvas')
  canvas.className = 'store-showcase-canvas'
  canvas.setAttribute('aria-hidden', 'true')
  container.appendChild(canvas)

  let renderer: WebGLRenderer
  try {
    renderer = new WebGLRenderer({ canvas, alpha: true, antialias: true })
  } catch (err) {
    canvas.remove()
    throw err
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR))
  renderer.toneMapping = NeutralToneMapping
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(FOV, 1, 0.05, 60)
  scene.add(new HemisphereLight(0xeef6ff, 0x8a96a3, 1.7))
  const sun = new DirectionalLight(0xffffff, 1.8)
  sun.position.set(2.5, 5, 4)
  scene.add(sun)

  const shadowTex = blobShadowTexture()
  const shadowGeo = new PlaneGeometry(1, 1)
  shadowGeo.rotateX(-Math.PI / 2)
  const shadowMat = new MeshBasicMaterial({
    color: 0x000000,
    map: shadowTex,
    transparent: true,
    opacity: 0.45,
    depthWrite: false,
  })
  const shadow = new Mesh(shadowGeo, shadowMat)
  shadow.position.y = 0.002
  shadow.visible = false
  scene.add(shadow)

  const mode = options.mode ?? 'detail'
  const yaw = options.yaw ?? YAW

  let model: Object3D | null = null
  /** Node whose height drives the shadow (the body follows the fall). */
  let tracked: Object3D | null = null
  let lightAnchor: Object3D | null = null
  let pointLight: PointLight | null = null
  let lightColor: string | number = chest.color
  let lightTarget = DEFAULT_LIGHT_INTENSITY
  let lightDistance = DEFAULT_LIGHT_DISTANCE
  let lightElapsed = 0
  let restY = 0
  let shadowSize = 1
  let mixer: AnimationMixer | null = null
  let dropAction: AnimationAction | null = null
  let shakeAction: AnimationAction | null = null
  let openAction: AnimationAction | null = null
  let impactAt = DEFAULT_IMPACT_FRAME / CLIP_FPS
  let impactDone = false
  let stage: 'drop' | 'shake' | 'idle' | 'open' | 'opened' = 'drop'
  let loaded = false
  let openPending = false
  let openedNotified = false
  const center = new Vector3()
  const dims = new Vector3()
  const tmp = new Vector3()

  let width = 0
  let height = 0
  let disposed = false
  let raf = 0
  let lastNow = 0

  function fireOpened() {
    if (openedNotified || disposed) return
    openedNotified = true
    options.onOpened?.()
  }

  function ensureLight(): PointLight {
    if (pointLight) return pointLight
    pointLight = new PointLight(lightColor, 0, lightDistance)
    ;(lightAnchor ?? model ?? scene).add(pointLight)
    return pointLight
  }

  function frame() {
    if (width <= 0 || height <= 0) return
    camera.aspect = width / height
    const tanV = Math.tan((FOV * Math.PI) / 360)
    const tanH = tanV * camera.aspect
    const fitH = dims.y / FILL / (2 * tanV)
    const fitW = Math.max(dims.x, dims.z) / FILL / (2 * tanH)
    const dist = Math.max(fitH, fitW, 0.5) + Math.max(dims.x, dims.z) / 2
    camera.position.set(center.x, center.y + dims.y * 0.55, center.z + dist)
    camera.lookAt(center.x, center.y, center.z)
    camera.updateProjectionMatrix()
  }

  function draw() {
    if (width > 0 && height > 0) renderer.render(scene, camera)
  }

  function syncShadow() {
    if (!tracked) return
    tracked.getWorldPosition(tmp)
    const lift = Math.max(0, tmp.y - restY)
    const k = 1 / (1 + lift * 0.8)
    shadow.scale.setScalar(shadowSize * (0.4 + 0.6 * k))
    shadowMat.opacity = 0.45 * k
  }

  function enterShake() {
    if (!shakeAction) return
    stage = 'shake'
    shakeAction.reset()
    shakeAction.play()
    if (dropAction) dropAction.crossFadeTo(shakeAction, DROP_TO_SHAKE_FADE, false)
  }

  function tick(now: number) {
    raf = 0
    if (disposed) return
    const dt = lastNow > 0 ? Math.min(0.1, (now - lastNow) / 1000) : 0
    lastNow = now
    if (mixer) {
      mixer.update(dt)
      if (stage === 'drop' && dropAction) {
        if (!impactDone && dropAction.time >= impactAt) {
          impactDone = true
          options.onImpact?.()
        }
        if (!dropAction.isRunning()) {
          if (mode === 'opening' && shakeAction) {
            enterShake()
          } else {
            stage = 'idle'
          }
        }
      } else if (stage === 'open') {
        if (pointLight) {
          lightElapsed += dt
          const k = Math.min(1, lightElapsed / LIGHT_RAMP_SECONDS)
          pointLight.intensity = lightTarget * k
        }
        if (openAction && !openAction.isRunning()) {
          if (pointLight) pointLight.intensity = lightTarget
          stage = 'opened'
          fireOpened()
        }
      }
    }
    syncShadow()
    draw()
    // Keep going only while an active clip or light ramp runs; the last frame stays on the canvas.
    const keepGoing =
      (stage === 'drop' && Boolean(dropAction?.isRunning())) ||
      (stage === 'shake' && Boolean(shakeAction?.isRunning())) ||
      (stage === 'open' &&
        (Boolean(openAction?.isRunning()) ||
          (pointLight !== null && lightElapsed < LIGHT_RAMP_SECONDS)))
    if (keepGoing) raf = requestAnimationFrame(tick)
  }

  function start() {
    if (disposed || raf) return
    lastNow = 0
    raf = requestAnimationFrame(tick)
  }

  function resize() {
    if (disposed) return
    const w = Math.round(container.clientWidth)
    const h = Math.round(container.clientHeight)
    if (w <= 0 || h <= 0) return
    width = w
    height = h
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, MAX_DPR))
    renderer.setSize(width, height, false)
    frame()
    syncShadow()
    draw()
  }

  function replay() {
    if (disposed || !dropAction) return
    stage = 'drop'
    impactDone = false
    mixer?.stopAllAction()
    dropAction.reset()
    dropAction.play()
    start()
  }

  function startOpen() {
    if (disposed || stage === 'open' || stage === 'opened') return
    if (!openAction || !mixer) {
      console.warn(`Chest showcase: "${OPEN_CLIP}" clip missing for "${chest.node}"`)
      stage = 'opened'
      fireOpened()
      return
    }
    const light = ensureLight()
    if (options.still) {
      mixer.stopAllAction()
      openAction.reset()
      openAction.play()
      openAction.time = openAction.getClip().duration
      mixer.update(0)
      light.intensity = lightTarget
      syncShadow()
      draw()
      stage = 'opened'
      requestAnimationFrame(() => fireOpened())
      return
    }

    const fromShake = stage === 'shake' && shakeAction?.isRunning()
    stage = 'open'
    lightElapsed = 0
    light.intensity = 0
    if (fromShake && shakeAction) {
      openAction.reset()
      openAction.play()
      shakeAction.crossFadeTo(openAction, SHAKE_TO_OPEN_FADE, false)
    } else {
      // Skip straight from drop (or idle) to open with the chest seated on the ground.
      if (dropAction) {
        dropAction.time = dropAction.getClip().duration
        mixer.update(0)
        dropAction.stop()
      }
      shakeAction?.stop()
      openAction.reset()
      openAction.play()
    }
    start()
  }

  function open() {
    if (disposed) return
    if (!loaded) {
      openPending = true
      return
    }
    startOpen()
  }

  new GLTFLoader()
    .loadAsync(chest.url)
    .then((gltf) => {
      if (disposed) {
        disposeTree(gltf.scene)
        return
      }
      const root = gltf.scene
      root.rotation.y = yaw
      scene.add(root)
      model = root
      // Frame the resting (closed) chest: the exported rest pose.
      root.updateMatrixWorld(true)
      const box = new Box3().setFromObject(root)
      box.getCenter(center)
      box.getSize(dims)
      shadowSize = Math.max(dims.x, dims.z) * 1.35
      shadow.position.x = center.x
      shadow.position.z = center.z
      shadow.visible = true
      tracked =
        root.getObjectByName(`${chest.node}_body`) ??
        root.getObjectByName(`${chest.node}_pivot`) ??
        null
      if (tracked) restY = tracked.getWorldPosition(tmp).y
      lightAnchor = root.getObjectByName(`${chest.node}_light`) ?? root
      const chestNode = root.getObjectByName(chest.node)
      const frameExtra = chestNode?.userData?.drop_impact_frame
      if (typeof frameExtra === 'number') impactAt = frameExtra / CLIP_FPS
      const lightExtra = chestNode?.userData?.light as
        | { color?: unknown; suggested_intensity?: unknown; suggested_distance?: unknown }
        | undefined
      if (typeof lightExtra?.color === 'string' || typeof lightExtra?.color === 'number') {
        lightColor = lightExtra.color
      }
      if (typeof lightExtra?.suggested_intensity === 'number') {
        lightTarget = lightExtra.suggested_intensity
      }
      if (typeof lightExtra?.suggested_distance === 'number') {
        lightDistance = lightExtra.suggested_distance
      }

      mixer = new AnimationMixer(root)
      const dropClip = gltf.animations.find((c) => c.name === DROP_CLIP)
      if (dropClip) {
        dropAction = mixer.clipAction(dropClip)
        dropAction.setLoop(LoopOnce, 1)
        dropAction.clampWhenFinished = true
      } else {
        console.warn(`Chest showcase: "${DROP_CLIP}" clip missing for "${chest.node}"`)
      }

      if (mode === 'opening') {
        const shakeClip = gltf.animations.find((c) => c.name === SHAKE_CLIP)
        if (shakeClip) {
          shakeAction = mixer.clipAction(shakeClip)
          shakeAction.setLoop(LoopRepeat, Number.POSITIVE_INFINITY)
        } else {
          console.warn(`Chest showcase: "${SHAKE_CLIP}" clip missing for "${chest.node}"`)
        }
        const openClip = gltf.animations.find((c) => c.name === OPEN_CLIP)
        if (openClip) {
          openAction = mixer.clipAction(openClip)
          openAction.setLoop(LoopOnce, 1)
          openAction.clampWhenFinished = true
        }
      }

      loaded = true
      if (openPending) {
        openPending = false
        resize()
        startOpen()
        return
      }

      if (options.still) {
        if (dropAction && dropClip) {
          // Rest at the clip's last frame, no fall.
          dropAction.play()
          mixer.setTime(dropClip.duration)
          impactDone = true
        }
        stage = 'idle'
      } else if (dropAction) {
        stage = 'drop'
        dropAction.play()
      } else if (mode === 'opening' && shakeAction) {
        enterShake()
      }
      resize()
      if (!options.still && (dropAction || (mode === 'opening' && shakeAction))) start()
    })
    .catch((e: unknown) => {
      if (disposed) return
      console.warn(`Chest showcase: reward chest "${chest.node}" did not load`, e)
      options.onFail?.(e)
    })

  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
  observer?.observe(container)
  resize()

  return {
    replay,
    open,
    dispose() {
      if (disposed) return
      disposed = true
      if (raf) cancelAnimationFrame(raf)
      raf = 0
      observer?.disconnect()
      mixer?.stopAllAction()
      if (pointLight) {
        pointLight.removeFromParent()
        pointLight = null
      }
      if (model) {
        mixer?.uncacheRoot(model)
        disposeTree(model)
      }
      shadowGeo.dispose()
      shadowMat.dispose()
      shadowTex.dispose()
      scene.clear()
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}

function blobShadowTexture(): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const r = size / 2
    const g = ctx.createRadialGradient(r, r, 0, r, r, r)
    g.addColorStop(0, 'rgba(255,255,255,0.9)')
    g.addColorStop(0.55, 'rgba(255,255,255,0.45)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  }
  return new CanvasTexture(canvas)
}
