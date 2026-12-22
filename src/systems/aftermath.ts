import type { World } from '../core/world'
import { updateBoss } from './boss'
import { updateEnemies } from './enemies'
import { updateProjectiles } from './projectiles'

/** The player walked out of the run (pause menu): it ends like a failed one. */
export function leaveRun(world: World): void {
  if (world.round.phase === 'failed') return
  world.round.phase = 'failed'
  world.round.failReason = 'left'
}

/**
 * What goes on behind the end screen, once the run is over (`stepWorld` freezes there): zombies
 * lose track of the player and wander, as when they hide in a bush (systems/enemies.ts). Bosses
 * finish their attack, shots in the air finish their flight, and nothing hurts anybody: damage,
 * kills, spawns and clocks are not updated.
 *
 * Only for the eye: the run was already logged, so this never goes into a replay. `resetWorld`
 * clears it all.
 */
export function updateAftermath(world: World, dt: number): void {
  const p = world.player
  p.prevX = p.x
  p.prevZ = p.z
  p.hidden = true
  // What only the finished step could end would stay in the air forever.
  for (const s of world.ultShots) s.active = false
  for (const g of world.ghosts) g.active = false
  updateEnemies(world, dt)
  updateBoss(world, dt)
  updateProjectiles(world, dt)
  for (const e of world.enemies) {
    if (!e.active) continue
    e.burnTimer = Math.max(0, e.burnTimer - dt)
    e.bleedTimer = Math.max(0, e.bleedTimer - dt)
  }
  for (const t of world.trails) t.timer = Math.max(0, t.timer - dt)
  world.tick++
}
