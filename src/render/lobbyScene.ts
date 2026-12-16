import {
  Box3,
  CanvasTexture,
  CylinderGeometry,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NeutralToneMapping,
  PerspectiveCamera,
  PlaneGeometry,
  Scene,
  Vector3,
  WebGLRenderer,
} from 'three'
import type { CharacterId } from '../data/characters'
import { LOBBY_ANIMATIONS, LOBBY_CAMERA, LOBBY_ONE_SHOT, LOBBY_PLATFORM } from '../data/lobby'
import {
  type CharacterAssets,
  type CharacterTemplate,
  characterModel,
  characterTemplate,
  createLobbyCharacterView,
  type LobbyCharacterView,
} from './characters'

const MAX_DPR = 2

/** Screen rectangle (CSS px, relative to the lobby host) where the character may stand. */
export type FreeArea = { left: number; right: number; top: number; bottom: number }

export type LobbyMeasures = {
  /** Measured from the loaded Trooper (bounding box in its rest pose), in m. */
  characterHeight: number
  characterWidth: number
  /** Derived from the measures with `LOBBY_PLATFORM`. */
  platformDiameter: number
  platformHeight: number
}

export type LobbyScene = {
  /** Call when the host or the free area changes size. */
  resize(free: FreeArea): void
  /** Where the two "+" buttons go (CSS px relative to the host), left and right of the character. */
  plusAnchors(out: { left: { x: number; y: number }; right: { x: number; y: number } }): void
  measures(): LobbyMeasures | null
  /** Debug: play a lobby one-shot now (`lobby_scan`, `lobby_rifle_up`). */
  playOneShot(name: string): boolean
  /** Renderer memory / draw counts (debug: checks that lobby ↔ run does not leak). */
  info(): { geometries: number; textures: number; programs: number; calls: number }
  dispose(): void
}

/**
 * The lobby's own 3D scene (see "Lobby" in DESIGN.md): its own canvas + renderer, the Trooper
 * (same model, weapon socket and face code as the run) with the rifle, playing the lobby clips, on a low round
 * platform sized from the measured character. Light scene: hemisphere + one directional light,
 * a blob shadow, no light of the platform's own. Created when the lobby shows, fully disposed
 * when it hides (renderer, canvas, everything it created; the shared model template stays).
 */
export function createLobbyScene(
  host: HTMLElement,
  characters: CharacterAssets | null,
  characterId: CharacterId,
): LobbyScene {
  const anim = LOBBY_ANIMATIONS[characterModel(characterId)]
  const canvas = document.createElement('canvas')
  canvas.className = 'lobby-canvas'
  host.prepend(canvas)
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_DPR))
  renderer.toneMapping = NeutralToneMapping
  renderer.setClearColor(0x000000, 0) // background = CSS --lobby-bg

  const scene = new Scene()
  const camera = new PerspectiveCamera(LOBBY_CAMERA.fov, 1, 0.05, 50)
  scene.add(new HemisphereLight(0xeef6ff, 0x8a96a3, 1.6))
  const sun = new DirectionalLight(0xffffff, 1.7)
  sun.position.set(2.5, 5, 4)
  scene.add(sun)

  // What this scene creates (and frees in dispose). The character template is shared with the run.
  const owned: Array<{ dispose(): void }> = []
  const own = <T extends { dispose(): void }>(x: T): T => {
    owned.push(x)
    return x
  }

  let measures: LobbyMeasures | null = null
  let view: LobbyCharacterView | null = null
  const stand = new Group()
  scene.add(stand)

  if (characters) {
    const template = characterTemplate(characters, characterId)
    const { height, width } = measureCharacter(template)
    const radius = (width * LOBBY_PLATFORM.diameterPerWidth) / 2
    const thick = height * LOBBY_PLATFORM.heightPerHeight
    measures = {
      characterHeight: height,
      characterWidth: width,
      platformDiameter: radius * 2,
      platformHeight: thick,
    }
    // Dark outer rim (a low bevelled cylinder) + a flat, slightly lighter inner disc on top.
    const rim = new Mesh(
      own(new CylinderGeometry(radius * (1 - LOBBY_PLATFORM.bevelFraction), radius, thick, 64)),
      own(new MeshLambertMaterial({ color: LOBBY_PLATFORM.rimColor })),
    )
    rim.position.y = thick / 2
    const innerR = radius * (1 - LOBBY_PLATFORM.rimFraction)
    const discThick = Math.min(thick * 0.25, 0.01)
    const disc = new Mesh(
      own(new CylinderGeometry(innerR, innerR, discThick, 64)),
      own(new MeshLambertMaterial({ color: LOBBY_PLATFORM.discColor })),
    )
    const discTop = thick + 0.002
    disc.position.y = discTop - discThick / 2
    scene.add(rim, disc)
    // Seat feet flush on the top face (1 mm contact seat so rounded sole edges never show an air gap).
    stand.position.y = discTop - 0.001
    // Grounded two-layer shadow (soft body pool + crisp per-boot contact occlusion) attached to `stand`
    // so the boot footprints stay aligned with the character's yaw; sits cleanly on the disc top.
    const shadowR = width * LOBBY_PLATFORM.shadowRadius
    const shadowGeo = own(new PlaneGeometry(shadowR * 2, shadowR * 2))
    shadowGeo.rotateX(-Math.PI / 2)
    const shadow = new Mesh(
      shadowGeo,
      own(
        new MeshBasicMaterial({
          color: 0x000000,
          map: own(groundedShadowTexture(shadowR)),
          transparent: true,
          opacity: LOBBY_PLATFORM.shadowOpacity,
          depthWrite: false,
          polygonOffset: true,
          polygonOffsetFactor: -2,
          polygonOffsetUnits: -2,
        }),
      ),
    )
    shadow.position.y = 0.0014
    stand.add(shadow)
    view = createLobbyCharacterView(stand, template, characters.weapons, anim)
    stand.rotation.y = LOBBY_CAMERA.yaw
  }

  // Lobby loop + one of the one-shots every 6-10 s (in turn, starting at random).
  const nextOneShot = () =>
    LOBBY_ONE_SHOT.min + Math.random() * (LOBBY_ONE_SHOT.max - LOBBY_ONE_SHOT.min)
  let oneShotIn = nextOneShot()
  let nextClip = Math.floor(Math.random() * anim.oneShots.length)

  let free: FreeArea = { left: 0, right: 1, top: 0, bottom: 1 }
  let width = 1
  let height = 1
  const target = new Vector3()

  const frame = () => {
    if (!measures) return
    const h = measures.characterHeight + measures.platformHeight
    // Distance that makes character + platform fill `fill` of the free area's height.
    const freeH = Math.max(1, free.bottom - free.top)
    const visible = (h / LOBBY_CAMERA.fill) * (height / freeH)
    const dist = visible / 2 / Math.tan((LOBBY_CAMERA.fov * Math.PI) / 360)
    target.set(0, h * LOBBY_CAMERA.lookHeight, 0)
    camera.position.set(0, measures.characterHeight * LOBBY_CAMERA.eyeHeight, dist)
    camera.lookAt(target)
    // Shift the projection so the character sits in the middle of the free area.
    const cx = (free.left + free.right) / 2
    const cy = (free.top + free.bottom) / 2
    camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height)
  }

  let last = performance.now()
  let raf = 0
  const loop = (now: number) => {
    raf = requestAnimationFrame(loop)
    const dt = Math.min(0.1, (now - last) / 1000)
    last = now
    if (view) {
      if (!view.playing) oneShotIn -= dt
      if (oneShotIn <= 0) {
        oneShotIn = nextOneShot()
        const clips = anim.oneShots
        view.playOneShot(clips[nextClip % clips.length] ?? '')
        nextClip++
      }
      view.update(dt)
    }
    renderer.render(scene, camera)
  }
  raf = requestAnimationFrame(loop)

  const project = new Vector3()
  return {
    resize(area) {
      free = area
      width = Math.max(1, host.clientWidth)
      height = Math.max(1, host.clientHeight)
      renderer.setSize(width, height, false)
      camera.aspect = width / height
      frame()
      camera.updateProjectionMatrix()
    },
    plusAnchors(out) {
      const m = measures
      if (!m) {
        out.left.x = out.right.x = -999
        return
      }
      const side = (m.platformDiameter / 2) * 1.25 + 0.15
      for (const [o, sx] of [
        [out.left, -1],
        [out.right, 1],
      ] as const) {
        project.set(sx * side, m.platformHeight + m.characterHeight * 0.55, 0).project(camera)
        o.x = (project.x * 0.5 + 0.5) * width
        o.y = (-project.y * 0.5 + 0.5) * height
      }
    },
    measures: () => measures,
    playOneShot: (name) => view?.playOneShot(name) ?? false,
    info() {
      const i = renderer.info
      return {
        geometries: i.memory.geometries,
        textures: i.memory.textures,
        programs: i.programs?.length ?? 0,
        calls: i.render.calls,
      }
    },
    dispose() {
      cancelAnimationFrame(raf)
      view?.dispose()
      view = null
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

const box = new Box3()
const size = new Vector3()

/** Height and max horizontal width (m) of a character in its rest pose (bounding box). */
export function measureCharacter(t: CharacterTemplate): { height: number; width: number } {
  t.root.updateMatrixWorld(true)
  box.setFromObject(t.root, true)
  box.getSize(size)
  return { height: size.y, width: Math.max(size.x, size.z) }
}

/**
 * Grounded shadow texture (alpha in white): a soft ambient pool under the body + two crisp
 * contact-occlusion ellipses directly under the planted boots so the character reads as heavy
 * and firmly planted on the platform (1 draw call, no shadow map).
 */
function groundedShadowTexture(halfExtent: number): CanvasTexture {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  if (ctx) {
    const toPx = (m: number) => (m / (halfExtent * 2)) * size
    const cx0 = size / 2
    const cy0 = size / 2

    // 1. Soft broad ambient shadow beneath the character, slightly cast away from the key light.
    const bodyX = cx0 + toPx(-0.025)
    const bodyY = cy0 + toPx(-0.015)
    const bodyR = size * 0.44
    const bodyGrad = ctx.createRadialGradient(bodyX, bodyY, 0, bodyX, bodyY, bodyR)
    bodyGrad.addColorStop(0, 'rgba(255,255,255,0.45)')
    bodyGrad.addColorStop(0.5, 'rgba(255,255,255,0.22)')
    bodyGrad.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = bodyGrad
    ctx.fillRect(0, 0, size, size)

    // 2. Crisp contact occlusion directly under the left and right planted boots (+Z = forward).
    const boots: ReadonlyArray<{ x: number; z: number; rot: number }> = [
      { x: 0.093, z: 0.036, rot: -0.1 },
      { x: -0.093, z: 0.036, rot: 0.1 },
    ]
    const rx = toPx(0.088)
    const rz = toPx(0.118)
    for (const b of boots) {
      ctx.save()
      ctx.translate(cx0 + toPx(b.x), cy0 + toPx(b.z))
      ctx.rotate(b.rot)
      ctx.scale(rx, rz)
      const g = ctx.createRadialGradient(0, 0, 0, 0, 0, 1)
      g.addColorStop(0, 'rgba(255,255,255,0.95)')
      g.addColorStop(0.55, 'rgba(255,255,255,0.72)')
      g.addColorStop(0.85, 'rgba(255,255,255,0.22)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(0, 0, 1, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
    }
  }
  return new CanvasTexture(canvas)
}
