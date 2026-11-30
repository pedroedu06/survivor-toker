import { rollBox } from '../core/boxPool'
import type { World } from '../core/world'
import { BOX_INFINITE_KEYS, BOX_INTERACT_RADIUS, BOX_ROLL_TIME } from '../data/box'
import { getWeapon } from '../data/weapons'
import { equipWeapon } from './weapons'

/** Why the box cannot be opened right now (null = it can). Used by the HUD prompt too. */
export type BoxBlock = 'noBox' | 'notIntermission' | 'far' | 'rolling' | 'noKey'

export function boxBlock(world: World): BoxBlock | null {
  const spot = world.map.box
  if (!spot) return 'noBox'
  if (world.box.timer > 0) return 'rolling'
  if (world.round.phase !== 'intermission') return 'notIntermission'
  const dx = world.player.x - spot.x
  const dz = world.player.z - spot.z
  if (dx * dx + dz * dz > BOX_INTERACT_RADIUS * BOX_INTERACT_RADIUS) return 'far'
  if (!BOX_INFINITE_KEYS && world.keys <= 0) return 'noKey'
  return null
}

/**
 * Mystery Box: `open` (one-step command) spends a key and rolls the prize from the daily pool
 * right away; the roulette spins for `BOX_ROLL_TIME` and then the weapon goes to its loadout
 * slot and is equipped. The timer keeps going if the next round starts meanwhile.
 */
export function updateBox(world: World, open: boolean, dt: number): void {
  const box = world.box
  if (box.timer > 0) {
    box.timer = Math.max(0, box.timer - dt)
    if (box.timer === 0) {
      const prize = box.prize
      box.prize = null
      const def = prize ? getWeapon(prize.weapon) : undefined
      if (prize && def) equipWeapon(world, def, prize.rarity)
    }
    return
  }
  if (!open || boxBlock(world) !== null) return
  const prize = rollBox(world.boxPool, world.rng.next(), world.rng.next())
  if (!prize) return
  if (!BOX_INFINITE_KEYS) world.keys--
  box.prize = prize
  box.timer = BOX_ROLL_TIME
  box.opened++
}
