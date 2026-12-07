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
import silhouetteUrl from '../../art/characters/trooper_silhouette.glb?url'
import chestCommonUrl from '../../art/props/reward_chest_common.glb?url'
import chestEpicUrl from '../../art/props/reward_chest_epic.glb?url'
import chestLegendaryUrl from '../../art/props/reward_chest_legendary.glb?url'
import chestUncommonUrl from '../../art/props/reward_chest_uncommon.glb?url'
import type { SkinRarity } from '../data/store'

/** Reward chest model per rarity (`art/props/reward_chest_<rarity>.glb`). */
export const CHEST_URLS: Record<SkinRarity, string> = {
  common: chestCommonUrl,
  uncommon: chestUncommonUrl,
  epic: chestEpicUrl,
  legendary: chestLegendaryUrl,
}

export type StoreThumbs = {
  /** The trooper silhouette (placeholder for every skin), or null if it failed to load. */
  skin: string | null
  /** One image per chest rarity (missing if its model failed to load). */
  chests: Partial<Record<SkinRarity, string>>
}

/** Pixel size of each thumbnail (enough for the big featured card at DPR 2). */
const SKIN_SIZE = { w: 384, h: 512 }
const CHEST_SIZE = { w: 448, h: 448 }

/**
 * Renders the store's pictures once, as PNG data URLs: the trooper silhouette
 * (`trooper_silhouette.glb`, a static mesh: the skins are a mystery until real skins exist) and
 * the 4 reward chest models. It uses one short-lived WebGL context that is disposed (and its
 * context lost) before resolving, so the store panel holds only plain images and never keeps a
 * second renderer alive next to the lobby's.
 */
export async function renderStoreThumbs(): Promise<StoreThumbs> {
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
  const scene = new Scene()
  scene.add(new HemisphereLight(0xeef6ff, 0x8a96a3, 1.7))
  const sun = new DirectionalLight(0xffffff, 1.8)
  sun.position.set(2.5, 5, 4)
  scene.add(sun)
  const camera = new PerspectiveCamera(30, 1, 0.05, 50)

  /** Frames `obj` (its bounding box) from the front, slightly above, at 3/4, and renders it. */
  const shoot = (obj: Object3D, size: { w: number; h: number }, yaw: number, fill: number) => {
    renderer.setSize(size.w, size.h, false)
    camera.aspect = size.w / size.h
    obj.rotation.y = yaw
    obj.updateMatrixWorld(true)
    const box = new Box3().setFromObject(obj)
    const center = box.getCenter(new Vector3())
    const dims = box.getSize(new Vector3())
    const vfov = (camera.fov * Math.PI) / 180
    const fitH = dims.y / fill / (2 * Math.tan(vfov / 2))
    const fitW = Math.max(dims.x, dims.z) / fill / (2 * Math.tan(vfov / 2) * camera.aspect)
    const dist = Math.max(fitH, fitW) + Math.max(dims.x, dims.z) / 2
    camera.position.set(center.x, center.y + dims.y * 0.18, center.z + dist)
    camera.lookAt(center)
    camera.updateProjectionMatrix()
    renderer.render(scene, camera)
    return canvas.toDataURL('image/png')
  }

  const out: StoreThumbs = { skin: null, chests: {} }
  try {
    const loader = new GLTFLoader()
    const [silhouette] = await Promise.allSettled([loader.loadAsync(silhouetteUrl)])
    if (silhouette?.status === 'fulfilled') {
      const root = silhouette.value.scene
      scene.add(root)
      out.skin = shoot(root, SKIN_SIZE, -0.45, 0.92)
      scene.remove(root)
      disposeTree(root)
    } else {
      console.warn('Store: trooper silhouette did not load', silhouette?.reason)
    }

    const rarities = Object.keys(CHEST_URLS) as SkinRarity[]
    const loaded = await Promise.allSettled(rarities.map((r) => loader.loadAsync(CHEST_URLS[r])))
    loaded.forEach((res, i) => {
      const rarity = rarities[i]
      if (!rarity) return
      if (res.status !== 'fulfilled') {
        console.warn(`Store: reward chest "${rarity}" did not load`, res.reason)
        return
      }
      const root = res.value.scene
      scene.add(root)
      out.chests[rarity] = shoot(root, CHEST_SIZE, -0.55, 0.95)
      scene.remove(root)
      disposeTree(root)
    })
  } finally {
    renderer.dispose()
    renderer.forceContextLoss()
  }
  return out
}

/** Frees the geometries and materials of a loaded model (nothing else uses them). */
export function disposeTree(root: Object3D): void {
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
