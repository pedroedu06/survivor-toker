import type { InputState } from '../core/input'
import type { World } from '../core/world'
import { ICE_WALK_SPEED } from '../data/maps'
import { updateSlide } from './ice'
import { obstacleHit, resolveObstacles } from './obstacles'
import { activeRage, activeUlt, ultMovement } from './ult'

/** Below this aim length the player keeps its previous aim. */
const AIM_THRESHOLD = 0.1

/**
 * Moves the player (sliding on frozen lakes) and updates where it faces/shoots (manual aim, twin-stick).
 */
export function updateMovement(world: World, input: InputState, dt: number): void {
  if (ultMovement(world, dt)) return // Ryu's dash, Misty floating in place, the gunner powering up
  const p = world.player
  let mx = input.moveX
  let mz = input.moveZ
  const len = Math.hypot(mx, mz)

  // Keyboard diagonals have length ~1.41: clamp so they are not faster.
  if (len > 1) {
    mx /= len
    mz /= len
  }

  // Aim is independent from movement: walk one way, shoot another.
  const aimLen = Math.hypot(input.aimX, input.aimZ)
  // (Ults face where they need to, but Ryan's burst follows the aim.)
  const ult = activeUlt(world)
  if (aimLen > AIM_THRESHOLD && (!ult || ult.kind === 'burst')) {
    p.facingX = input.aimX / aimLen
    p.facingZ = input.aimZ / aimLen
  }

  const speed =
    world.playerDef.speed *
    (p.speedBoostTimer > 0 ? p.speedBoostMultiplier : 1) *
    (activeRage(world)?.speedMul ?? 1)
  let vx = mx * speed
  let vz = mz * speed
  if (updateSlide(world, p, vx, vz, speed, ICE_WALK_SPEED, dt)) {
    vx = p.slideX
    vz = p.slideZ
  }

  const limit = world.arena.halfSize - world.playerDef.radius
  const x = clamp(p.x + vx * dt, -limit, limit)
  const z = clamp(p.z + vz * dt, -limit, limit)
  // Walls, props and closed doors (doors open for the player when near: systems/base.ts).
  resolveObstacles(world, x, z, world.playerDef.radius, true)
  p.x = clamp(obstacleHit.x, -limit, limit)
  p.z = clamp(obstacleHit.z, -limit, limit)
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(v, max))
}
