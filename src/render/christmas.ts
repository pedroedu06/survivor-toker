import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  InstancedMesh,
  type Material,
  MeshBasicMaterial,
  MeshPhongMaterial,
  Object3D,
  OctahedronGeometry,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  Points,
  type Scene,
  ShaderMaterial,
  type Vector3,
  type WebGLRenderer,
} from 'three'
import { MAP_PINES, type PineTier } from '../data/pines.gen'
import { addCanopyHole, HOLE_RADIUS } from './mapView'
import { glowTexture } from './propsView'

export type Christmas = {
  /** `night`: 0 (day) .. 1 (night). */
  update(dt: number, night: number): void
}

const BALL_COLORS = [0xe0202e, 0xffc12e, 0x2f7de0, 0xe0202e, 0xe9eef7]
const LIGHT_COLORS = [0xff3b30, 0xffd23a, 0x3ddc5a, 0x4aa8ff, 0xff6ad5]
const GLOW_COLOR = 0xffb45a
/** Balls on the rim of each cone and lights around it, from the ground up. */
const BALLS = [6, 5, 4]
const LIGHTS = [13, 10, 9]
/** Outside the play area: only the trees the camera can show (m from the center), fewer balls. */
const FOREST_REACH = 39
const FOREST_BALLS = 4
/** Balls, by the size of the tree (share of the lowest cone's radius). */
const BALL_SIZE = 0.095
/** Lights: size in meters by day, and how much bigger they glow at night. */
const LIGHT_SIZE = 0.2
const LIGHT_NIGHT = 1.9
/** Golden angle, so balls and lights never line up between tiers. */
const TURN = 2.39996

/**
 * Christmas pines: shiny balls, blinking string lights and, at night, a warm
 * glow on the ground around the trees of the map. Three draw calls for everything.
 * `forest`: the pines outside the play area. `hole`: where the canopy is cut around the player.
 */
export function createChristmas(
  scene: Scene,
  forest: readonly (readonly PineTier[])[],
  hole: { value: Vector3 },
): Christmas {
  const near = forest.filter(
    ([low]) => low && Math.max(Math.abs(low[0]), Math.abs(low[1])) < FOREST_REACH,
  )
  const pines = [...MAP_PINES, ...near]
  const dummy = new Object3D()
  const color = new Color()

  const ballSpots: number[][] = [] // x, y, z, size
  const lightPos: number[] = []
  const lightColor: number[] = []
  const lightPhase: number[] = []
  pines.forEach((pine, p) => {
    const size = pine[0]?.[4] ?? 1
    pine.forEach(([x, z, y, top, r], tier) => {
      const last = tier === pine.length - 1
      const balls = p < MAP_PINES.length ? (BALLS[tier] ?? 4) : FOREST_BALLS
      for (let i = 0; i < balls; i++) {
        const a = p + tier * TURN + (i / balls) * Math.PI * 2
        ballSpots.push([x + Math.cos(a) * r * 0.95, y + 0.02, z + Math.sin(a) * r * 0.95, size])
      }
      // The string winds up the part of the cone the next one does not cover.
      const lights = LIGHTS[tier] ?? 9
      const end = last ? 0.82 : 0.42
      for (let i = 0; i < lights; i++) {
        const u = 0.1 + (i / (lights - 1)) * (end - 0.1)
        const a = p * 1.7 + tier * TURN + (i / lights) * Math.PI * (last ? 4 : 2)
        const d = r * (1 - u) + 0.06
        lightPos.push(x + Math.cos(a) * d, y + (top - y) * u + 0.06, z + Math.sin(a) * d)
        color.setHex(LIGHT_COLORS[i % LIGHT_COLORS.length] ?? 0xffffff)
        lightColor.push(color.r, color.g, color.b)
        lightPhase.push((i % LIGHT_COLORS.length) * 1.257 + p)
      }
    })
  })

  const cut = <M extends Material>(m: M): M => {
    addCanopyHole(m, hole)
    return m
  }
  const balls = new InstancedMesh(
    new OctahedronGeometry(1, 1),
    cut(new MeshPhongMaterial({ shininess: 70, specular: 0x999999, emissive: 0x181410 })),
    ballSpots.length,
  )
  smoothSphere(balls.geometry)
  ballSpots.forEach(([x = 0, y = 0, z = 0, size = 1], i) => {
    dummy.position.set(x, y, z)
    dummy.scale.setScalar(BALL_SIZE * size)
    dummy.updateMatrix()
    balls.setMatrixAt(i, dummy.matrix)
    balls.setColorAt(i, color.setHex(BALL_COLORS[i % BALL_COLORS.length] ?? 0xffffff))
  })

  // The ones in the map only: nobody walks around the others.
  const glowMaterial = new MeshBasicMaterial({
    map: glowTexture(),
    color: GLOW_COLOR,
    transparent: true,
    opacity: 0,
    depthWrite: false,
    blending: AdditiveBlending,
    fog: false,
  })
  const glows = new InstancedMesh(
    new PlaneGeometry(2, 2).rotateX(-Math.PI / 2),
    glowMaterial,
    MAP_PINES.length,
  )
  MAP_PINES.forEach((pine, i) => {
    const [x, z, , , r] = pine[0] ?? [0, 0, 0, 0, 0]
    dummy.position.set(x, 0.06, z)
    dummy.scale.set(r * 2.4, 1, r * 2.4)
    dummy.updateMatrix()
    glows.setMatrixAt(i, dummy.matrix)
  })
  glows.visible = false

  const lightGeo = new BufferGeometry()
  lightGeo.setAttribute('position', new BufferAttribute(new Float32Array(lightPos), 3))
  lightGeo.setAttribute('color', new BufferAttribute(new Float32Array(lightColor), 3))
  lightGeo.setAttribute('aPhase', new BufferAttribute(new Float32Array(lightPhase), 1))
  const lightMaterial = blinkMaterial(hole)
  const lights = new Points(lightGeo, lightMaterial)
  lights.onBeforeRender = (renderer: WebGLRenderer) => {
    uniform(lightMaterial, 'uPixels').value = renderer.domElement.height
  }

  scene.add(balls, glows, lights)

  let time = 0
  return {
    update(dt, night) {
      time = (time + dt) % 1000
      uniform(lightMaterial, 'uTime').value = time
      uniform(lightMaterial, 'uNight').value = night
      glows.visible = night > 0.01
      glowMaterial.opacity = night * (0.72 + 0.08 * Math.sin(time * 2.2))
    },
  }
}

function uniform(m: ShaderMaterial, name: string): { value: unknown } {
  const u = m.uniforms[name]
  if (!u) throw new Error(`no uniform ${name}`)
  return u
}

/** Round normals on a unit sphere (three's low-poly spheres are flat shaded). */
function smoothSphere(g: BufferGeometry): void {
  g.setAttribute('normal', g.getAttribute('position').clone())
}

/** String lights as soft dots that take turns: colored bulbs by day, glowing at night. */
function blinkMaterial(hole: { value: Vector3 }): ShaderMaterial {
  return new ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uNight: { value: 0 },
      uPixels: { value: 720 },
      uHoleCenter: hole,
    },
    transparent: true,
    depthWrite: false,
    premultipliedAlpha: true,
    blending: CustomBlending,
    blendSrc: OneFactor,
    blendDst: OneMinusSrcAlphaFactor,
    vertexShader: `
      attribute vec3 color;
      attribute float aPhase;
      uniform float uTime;
      uniform float uNight;
      uniform float uPixels;
      uniform vec3 uHoleCenter;
      varying vec3 vColor;
      varying float vOn;
      void main() {
        vColor = color;
        vOn = smoothstep(-0.35, 0.35, sin(uTime * 3.2 + aPhase));
        // Gone with the canopy cut around the player.
        vOn = distance(position.xz, uHoleCenter.xz) < ${(HOLE_RADIUS * 0.85).toFixed(2)} ? -1.0 : vOn;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float size = ${LIGHT_SIZE.toFixed(2)} * mix(1.0, ${LIGHT_NIGHT.toFixed(2)}, uNight * max(vOn, 0.0));
        gl_PointSize = max(2.0, size * projectionMatrix[1][1] * uPixels * 0.5 / -mv.z);
      }`,
    fragmentShader: `
      uniform float uNight;
      varying vec3 vColor;
      varying float vOn;
      void main() {
        if (vOn < 0.0) discard;
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float halo = (1.0 - d) * (1.0 - d);
        float bulb = 1.0 - smoothstep(0.3, 0.55, d);
        float core = 1.0 - smoothstep(0.0, 0.3, d);
        float bright = mix(0.35, 1.0, vOn);
        float a = max(bulb, halo * 0.75 * vOn);
        vec3 c = mix(vColor, vec3(1.0), core * 0.75 * vOn) * a * bright;
        gl_FragColor = vec4(c, a * mix(1.0, 0.25, uNight * vOn));
        #include <colorspace_fragment>
      }`,
  })
}
