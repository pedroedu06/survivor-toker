import { DoubleSide, Mesh, MeshBasicMaterial, RingGeometry, type Scene } from 'three'
import type { World } from '../core/world'
import { activeUlt } from '../systems/ult'

export type MeleeTrail = { update(world: World, dt: number): void }

/** Seconds a slash stays on screen, and how much it grows while fading. */
const LIFE = 0.2
const GROW = 0.12
/** Height above the ground (drawn over the floor, like the spawn arrows). */
const HEIGHT = 0.35
/** [provisional] Slash color per melee weapon. */
const COLORS: Record<string, number> = {
  knife: 0xe8eef5,
  katana: 0xbff3ff,
  axe: 0xffc27a,
  cutlass: 0xf2f6fa,
  pickaxe: 0xffd9a0,
}

/**
 * Melee slash effect: a flat crescent in front of the player, the width of the weapon's arc
 * and reach, flashing when the swing hits (world.slashes) and fading fast.
 * A small pool of meshes; geometry is cached per (reach, arc).
 */
export function createMeleeTrail(scene: Scene, world: World): MeleeTrail {
  const geoCache = new Map<string, RingGeometry>()
  const geometry = (range: number, arcDeg: number) => {
    const key = `${range}|${arcDeg}`
    let g = geoCache.get(key)
    if (!g) {
      const arc = (arcDeg * Math.PI) / 180
      // Built around +x, laid flat on the ground; rotation.y then aims it.
      g = new RingGeometry(range * 0.45, range, 24, 1, -arc / 2, arc)
      g.rotateX(-Math.PI / 2)
      geoCache.set(key, g)
    }
    return g
  }

  const pool = world.slashes.map(() => {
    const mat = new MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      depthTest: false,
      side: DoubleSide,
    })
    const mesh = new Mesh(geometry(1, 90), mat)
    mesh.renderOrder = 9
    mesh.visible = false
    scene.add(mesh)
    return { mesh, mat, seen: -1, life: 0 }
  })

  return {
    update(world, dt) {
      for (let i = 0; i < pool.length; i++) {
        const fx = pool[i]
        const s = world.slashes[i]
        if (!fx || !s) continue
        if (s.tick !== fx.seen) {
          fx.seen = s.tick
          fx.life = s.tick >= 0 ? LIFE : 0
          if (fx.life > 0) {
            fx.mesh.geometry = geometry(s.range, s.arcDeg)
            fx.mesh.position.set(s.x, HEIGHT, s.z)
            fx.mesh.rotation.y = Math.atan2(-s.dirZ, s.dirX)
            // Mods tint the slash: fire (katana) orange, Jack's ult red.
            const sp = world.weapon.special
            const color =
              activeUlt(world)?.kind === 'spin'
                ? 0xff3b30
                : (sp?.burnTime ?? 0) > 0
                  ? 0xff8a3a
                  : (COLORS[world.weapon.id] ?? 0xffffff)
            fx.mat.color.setHex(color)
          }
        }
        if (fx.life <= 0) {
          fx.mesh.visible = false
          continue
        }
        fx.life -= dt
        const u = 1 - Math.max(0, fx.life) / LIFE
        fx.mesh.visible = true
        fx.mat.opacity = 0.75 * (1 - u) * (1 - u)
        fx.mesh.scale.setScalar(1 + GROW * u)
      }
    },
  }
}
