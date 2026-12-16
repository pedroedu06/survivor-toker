import {
  CanvasTexture,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  WebGLRenderer,
} from 'three'
import type { CharacterId } from '../data/characters'
import { LOBBY_ANIMATIONS, LOBBY_CAMERA, LOBBY_PLATFORM } from '../data/lobby'
import {
  type CharacterAssets,
  characterModel,
  characterTemplate,
  createLobbyCharacterView,
} from './characters'
import { measureCharacter } from './lobbyScene'

const MAX_DPR = 2
const FILL_VERTICAL = 0.8
const FILL_HORIZONTAL = 0.78

export type CharacterShowcase = {
  resize(): void
  dispose(): void
}

/**
 * Dedicated 3D showcase for the Character Detail screen (modeled on `render/weaponShowcase.ts`).
 * Created when the detail view opens and fully disposed when it closes so no second WebGL context
 * stays alive alongside the lobby scene.
 */
export function createCharacterShowcase(
  container: HTMLElement,
  assets: CharacterAssets,
  characterId: CharacterId,
): CharacterShowcase {
  const template = characterTemplate(assets, characterId)
  const canvas = document.createElement('canvas')
  canvas.className = 'chars-showcase-canvas'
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
  const camera = new PerspectiveCamera(LOBBY_CAMERA.fov, 1, 0.05, 50)
  scene.add(new HemisphereLight(0xeef6ff, 0x8a96a3, 1.6))
  const sun = new DirectionalLight(0xffffff, 1.7)
  sun.position.set(2.5, 5, 4)
  scene.add(sun)

  const owned: Array<{ dispose(): void }> = []
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x)
    return x
  }

  const { height: charH, width: charW } = measureCharacter(template)

  const stand = new Group()
  stand.rotation.y = LOBBY_CAMERA.yaw
  scene.add(stand)

  const shadowR = charW * LOBBY_PLATFORM.shadowRadius
  const shadowGeo = own(new PlaneGeometry(shadowR * 2, shadowR * 2))
  shadowGeo.rotateX(-Math.PI / 2)
  const shadow = new Mesh(
    shadowGeo,
    own(
      new MeshBasicMaterial({
        color: 0x000000,
        map: own(blobShadowTexture()),
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    ),
  )
  shadow.position.y = 0.002
  stand.add(shadow)

  const view = createLobbyCharacterView(
    stand,
    template,
    assets.weapons,
    LOBBY_ANIMATIONS[characterModel(characterId)],
  )

  let width = 0
  let height = 0
  let disposed = false
  let raf = 0
  let lastNow = 0

  function frame() {
    if (width <= 0 || height <= 0) return
    const aspect = width / height
    camera.aspect = aspect
    const vFovRad = (LOBBY_CAMERA.fov * Math.PI) / 180
    const tanHalfV = Math.tan(vFovRad / 2)
    const tanHalfH = tanHalfV * aspect
    const distV = charH / 2 / (tanHalfV * FILL_VERTICAL)
    const distH = (charW * 0.7) / (tanHalfH * FILL_HORIZONTAL)
    const dist = Math.max(distV, distH, 1.2)
    camera.position.set(0, charH * 1.05, dist)
    camera.lookAt(0, charH * 0.48, 0)
    camera.updateProjectionMatrix()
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
    renderer.render(scene, camera)
  }

  function tick(now: number) {
    if (disposed) return
    const dt = lastNow > 0 ? Math.min(0.1, (now - lastNow) / 1000) : 0
    lastNow = now
    view.update(dt)
    if (width > 0 && height > 0) renderer.render(scene, camera)
    raf = requestAnimationFrame(tick)
  }

  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(() => resize()) : null
  observer?.observe(container)
  resize()
  raf = requestAnimationFrame(tick)

  return {
    resize,
    dispose() {
      if (disposed) return
      disposed = true
      if (raf) {
        cancelAnimationFrame(raf)
        raf = 0
      }
      observer?.disconnect()
      view.dispose()
      for (const x of owned) x.dispose()
      owned.length = 0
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
