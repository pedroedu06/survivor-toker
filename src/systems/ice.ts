import type { World } from '../core/world'
import { ICE_BRAKE, ICE_PUSH, ICE_SPEED, ICE_STEER, onIce } from '../data/maps'

/** What slides: the player and the zombies. Off the ice `sliding` is false and the velocity 0. */
export type Slider = { x: number; z: number; sliding: boolean; slideX: number; slideZ: number }

/**
 * Updates the slide of `b`, which wants to move at (wantX, wantZ) m/s and walks at `walkSpeed`
 * m/s on normal ground. True = it is on the ice and must move by (slideX, slideZ) instead.
 * It enters with its walking velocity, eases down to the glide speed and keeps going. What it
 * wants bends the slide slowly; walking the way it slides also speeds it up, to `walkOnIce`
 * (fraction of the walking speed; the zombies never go over the glide speed).
 */
export function updateSlide(
  world: World,
  b: Slider,
  wantX: number,
  wantZ: number,
  walkSpeed: number,
  walkOnIce: number,
  dt: number,
): boolean {
  if (!onIce(world.map, b.x, b.z)) {
    b.sliding = false
    b.slideX = 0
    b.slideZ = 0
    return false
  }
  const glide = walkSpeed * ICE_SPEED
  let max = glide
  if (!b.sliding) {
    b.sliding = true
    b.slideX = wantX
    b.slideZ = wantZ
  } else if (wantX !== 0 || wantZ !== 0) {
    const k = Math.min(1, ICE_STEER * dt)
    b.slideX += (wantX * walkOnIce - b.slideX) * k
    b.slideZ += (wantZ * walkOnIce - b.slideZ) * k
  }
  const v = Math.hypot(b.slideX, b.slideZ)
  if (v < 1e-6) return true
  // How much of the walk goes along the slide (0 = none or against it, 1 = full speed along it).
  const along = Math.max(0, (wantX * b.slideX + wantZ * b.slideZ) / (v * walkSpeed))
  max += (walkSpeed * walkOnIce - glide) * Math.min(1, along)
  let scale = 1
  if (v > max) scale = Math.max(max / v, 1 - ICE_BRAKE * dt)
  else if (along > 0) scale = (v + (max - v) * along * Math.min(1, ICE_PUSH * dt)) / v
  b.slideX *= scale
  b.slideZ *= scale
  return true
}
