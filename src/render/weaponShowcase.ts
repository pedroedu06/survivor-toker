import {
  Box3,
  type BufferGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  type Material,
  Mesh,
  NeutralToneMapping,
  type Object3D,
  PerspectiveCamera,
  Quaternion,
  Scene,
  SkinnedMesh,
  Vector3,
  WebGLRenderer,
} from 'three'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import type { WeaponId } from '../data/weapons'
import type { WeaponTemplate } from './weapons'

const MAX_DPR = 2
const CAMERA_FOV = 34
const TURN_SPEED = 0.45
const BASE_YAW = -0.28
const BASE_TILT = 0.05
const FILL_HORIZONTAL = 0.8
const FILL_VERTICAL = 0.72

const MELEE: ReadonlySet<WeaponId> = new Set<WeaponId>([
  'knife',
  'katana',
  'axe',
  'cutlass',
  'pickaxe',
])

export type WeaponShowcase = {
  /**
   * Clones, centers and displays the 3D model for `id` from `templates`.
   * Returns `false` if the template is missing (caller keeps its 2D fallback visible).
   */
  show(id: WeaponId, templates: Map<WeaponId, WeaponTemplate>): boolean
  /** Stops the loop, removes the canvas, and frees the WebGL context and cloned resources. */
  dispose(): void
}

type Bounds = {
  width: number
  height: number
  depth: number
  horizRadius: number
}

function hasSkinnedMesh(root: Object3D): boolean {
  let skinned = false
  root.traverse((o) => {
    if (o instanceof SkinnedMesh) skinned = true
  })
  return skinned
}

/**
 * Clones every mesh's geometry and material(s) on `root` so this showcase can dispose its own
 * GPU resources cleanly without ever touching the shared `WeaponTemplate`.
 */
function isolateResources(root: Object3D): Array<{ dispose(): void }> {
  const geoMap = new Map<BufferGeometry, BufferGeometry>()
  const matMap = new Map<Material, Material>()
  const owned: Array<{ dispose(): void }> = []

  const cloneGeo = (g: BufferGeometry): BufferGeometry => {
    const existing = geoMap.get(g)
    if (existing) return existing
    const copy = g.clone()
    geoMap.set(g, copy)
    owned.push(copy)
    return copy
  }

  const cloneMat = (m: Material): Material => {
    const existing = matMap.get(m)
    if (existing) return existing
    const copy = m.clone()
    matMap.set(m, copy)
    owned.push(copy)
    return copy
  }

  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.geometry = cloneGeo(o.geometry)
    o.material = Array.isArray(o.material) ? o.material.map(cloneMat) : cloneMat(o.material)
  })

  return owned
}

const tmpBox = new Box3()
const tmpSize = new Vector3()
const tmpCenter = new Vector3()
const tmpTurn = new Quaternion()
const axisX = new Vector3(1, 0, 0)
const axisY = new Vector3(0, 1, 0)

/**
 * Dedicated small 3D turntable for the Arsenal "MODIFICAR" screen.
 * Created only while the panel is open and fully disposed on close so it never keeps a second
 * WebGL context alive alongside the lobby scene.
 */
export function createWeaponShowcase(container: HTMLElement): WeaponShowcase {
  const canvas = document.createElement('canvas')
  canvas.className = 'wmod-showcase-canvas'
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
  renderer.toneMappingExposure = 1.3
  renderer.setClearColor(0x000000, 0)

  const scene = new Scene()
  const camera = new PerspectiveCamera(CAMERA_FOV, 1, 0.05, 50)
  // Studio lighting: the guns are mostly near-black, so a key, a front fill and a cool rim from
  // behind keep their silhouette readable against the dark showcase backdrop.
  scene.add(new HemisphereLight(0xf2f7ff, 0x6a7896, 2.2))
  const key = new DirectionalLight(0xffffff, 2.2)
  key.position.set(2.2, 3.4, 3.2)
  scene.add(key)
  const fill = new DirectionalLight(0xdfe8ff, 1.2)
  fill.position.set(-2.5, 0.8, 3)
  scene.add(fill)
  const rim = new DirectionalLight(0x8fc4ff, 2.4)
  rim.position.set(-1, 2.5, -3.5)
  scene.add(rim)

  const turntable = new Group()
  turntable.rotation.set(0, BASE_YAW, BASE_TILT)
  scene.add(turntable)

  let currentRoot: Object3D | null = null
  let currentOwned: Array<{ dispose(): void }> = []
  let bounds: Bounds | null = null
  let width = 0
  let height = 0
  let disposed = false
  let raf = 0
  let lastNow = 0

  const motionQuery =
    typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null
  let reducedMotion = motionQuery?.matches ?? false

  function disposeCurrent() {
    if (currentRoot) {
      currentRoot.removeFromParent()
      currentRoot = null
    }
    for (const item of currentOwned) item.dispose()
    currentOwned = []
    bounds = null
  }

  function frame() {
    if (!bounds || width <= 0 || height <= 0) return
    const aspect = width / height
    camera.aspect = aspect
    const vFovRad = (CAMERA_FOV * Math.PI) / 180
    const tanHalfV = Math.tan(vFovRad / 2)
    const tanHalfH = tanHalfV * aspect
    const distH = bounds.horizRadius / (tanHalfH * FILL_HORIZONTAL) + bounds.depth * 0.35
    const distV = bounds.height / 2 / (tanHalfV * FILL_VERTICAL) + bounds.horizRadius * 0.35
    const dist = Math.max(distH, distV, 0.5)
    camera.position.set(0, dist * 0.16, dist)
    camera.lookAt(0, 0, 0)
    camera.updateProjectionMatrix()
  }

  function renderOnce() {
    if (disposed || width <= 0 || height <= 0) return
    renderer.render(scene, camera)
  }

  function stopLoop() {
    if (raf) {
      cancelAnimationFrame(raf)
      raf = 0
    }
  }

  function tick(now: number) {
    if (disposed) return
    const dt = lastNow > 0 ? Math.min(0.1, (now - lastNow) / 1000) : 0
    lastNow = now
    if (!reducedMotion && currentRoot) {
      turntable.rotation.y += TURN_SPEED * dt
    }
    renderOnce()
    if (!reducedMotion && currentRoot) {
      raf = requestAnimationFrame(tick)
    } else {
      raf = 0
    }
  }

  function syncLoop() {
    if (disposed) return
    if (reducedMotion || !currentRoot) {
      stopLoop()
      if (reducedMotion) turntable.rotation.y = BASE_YAW
      renderOnce()
      return
    }
    if (!raf) {
      lastNow = 0
      raf = requestAnimationFrame(tick)
    }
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
    renderOnce()
  }

  const onMotionChange = (e: MediaQueryListEvent) => {
    reducedMotion = e.matches
    syncLoop()
  }
  motionQuery?.addEventListener('change', onMotionChange)

  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
  observer?.observe(container)
  resize()

  return {
    show(id, templates) {
      if (disposed) return false
      disposeCurrent()
      const template = templates.get(id)
      if (!template) {
        stopLoop()
        return false
      }

      const model = hasSkinnedMesh(template.root)
        ? cloneSkinned(template.root)
        : template.root.clone(true)
      const owned = isolateResources(model)

      // Weapon glTFs are +Y up with barrel/tip toward +Z; turn into side view (+X barrel, flat to +Z).
      model.position.set(0, 0, 0)
      model.scale.setScalar(1)
      model.quaternion.setFromAxisAngle(axisY, Math.PI / 2)
      if (MELEE.has(id)) {
        model.quaternion.premultiply(tmpTurn.setFromAxisAngle(axisX, Math.PI / 2))
      }
      model.updateMatrixWorld(true)
      tmpBox.setFromObject(model)
      if (tmpBox.isEmpty()) {
        tmpSize.set(1, 0.4, 0.2)
        tmpCenter.set(0, 0, 0)
      } else {
        tmpBox.getSize(tmpSize)
        tmpBox.getCenter(tmpCenter)
      }

      const maxDim = Math.max(tmpSize.x, tmpSize.y, tmpSize.z, 1e-4)
      const scale = 1 / maxDim
      model.scale.setScalar(scale)
      model.position.copy(tmpCenter).multiplyScalar(-scale)

      const normW = tmpSize.x * scale
      const normH = tmpSize.y * scale
      const normD = tmpSize.z * scale
      bounds = {
        width: normW,
        height: normH,
        depth: normD,
        horizRadius: Math.hypot(normW, normD) / 2,
      }

      turntable.rotation.set(0, BASE_YAW, BASE_TILT)
      turntable.add(model)
      currentRoot = model
      currentOwned = owned

      resize()
      frame()
      syncLoop()
      return true
    },
    dispose() {
      if (disposed) return
      disposed = true
      stopLoop()
      observer?.disconnect()
      motionQuery?.removeEventListener('change', onMotionChange)
      disposeCurrent()
      scene.clear()
      renderer.renderLists.dispose()
      renderer.dispose()
      renderer.forceContextLoss()
      canvas.remove()
    },
  }
}
