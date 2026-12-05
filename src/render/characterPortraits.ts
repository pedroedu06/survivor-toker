import {
  Box3,
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  NeutralToneMapping,
  type Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import silhouetteUrl from '../../art/characters/trooper_silhouette.glb?url'
import { CHARACTER_PORTRAIT } from '../data/characters'
import { type CharacterTemplate, openFace } from './characters'

export type CharacterPortraits = {
  /** Head portrait of the soldier, or null if the template was missing or failed to render. */
  soldier: string | null
  /** Head portrait of the locked silhouette, or null if it failed to load. */
  locked: string | null
}

/**
 * Renders the character card portraits once as square PNG data URLs using a single short-lived
 * WebGL context that is disposed (and its context lost) before resolving.
 */
export async function renderCharacterPortraits(
  player: CharacterTemplate | null,
): Promise<CharacterPortraits> {
  const { size, headHeight, yaw, fill } = CHARACTER_PORTRAIT
  const canvas = document.createElement('canvas')
  const renderer = new WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    preserveDrawingBuffer: true,
  })
  renderer.toneMapping = NeutralToneMapping
  renderer.setClearColor(0x000000, 0)
  renderer.setPixelRatio(1)
  renderer.setSize(size, size, false)

  const scene = new Scene()
  scene.add(new HemisphereLight(0xeef6ff, 0x8a96a3, 1.7))
  const sun = new DirectionalLight(0xffffff, 1.8)
  sun.position.set(2.5, 5, 4)
  scene.add(sun)

  const camera = new PerspectiveCamera(30, 1, 0.05, 50)
  const vfov = (camera.fov * Math.PI) / 180
  const dist = headHeight / fill / (2 * Math.tan(vfov / 2)) + headHeight / 2

  /** Frames the top `headHeight` metres of `obj`'s bounding box and renders it. */
  const shootHead = (obj: Object3D) => {
    const box = new Box3().setFromObject(obj)
    const center = box.getCenter(new Vector3())
    const target = new Vector3(center.x, box.max.y - headHeight / 2, center.z)
    camera.position.set(target.x, target.y + headHeight * 0.08, target.z + dist)
    camera.lookAt(target)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    return canvas.toDataURL('image/png')
  }

  const out: CharacterPortraits = { soldier: null, locked: null }
  try {
    if (player) {
      const soldier = cloneSkinned(player.root)
      openFace(soldier)
      soldier.rotation.y = yaw
      soldier.updateMatrixWorld(true)
      scene.add(soldier)
      out.soldier = shootHead(soldier)
      scene.remove(soldier)
      // Do not dispose soldier geometries/materials: they are shared with `player.root`.
    } else {
      console.warn('Characters: player model not available for portrait')
    }

    const loader = new GLTFLoader()
    const [silhouette] = await Promise.allSettled([loader.loadAsync(silhouetteUrl)])
    if (silhouette?.status === 'fulfilled') {
      const root = silhouette.value.scene
      root.rotation.y = yaw
      root.updateMatrixWorld(true)
      scene.add(root)
      out.locked = shootHead(root)
      scene.remove(root)
      disposeTree(root)
    } else {
      console.warn('Characters: trooper silhouette did not load', silhouette?.reason)
    }
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return out
}

/** Frees the geometries and materials of a loaded model (nothing else uses them). */
function disposeTree(root: Object3D): void {
  const materials = new Set<Material>()
  root.traverse((o) => {
    if (!(o instanceof Mesh)) return
    o.geometry.dispose()
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) materials.add(m)
  })
  for (const m of materials) {
    for (const v of Object.values(m)) {
      if (v && typeof v === 'object' && 'isTexture' in v) (v as { dispose(): void }).dispose()
    }
    m.dispose()
  }
}
