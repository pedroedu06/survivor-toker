import type { World } from '../core/world'
import { BOSS_KNOCKBACK_MUL, enemyKinds } from '../data/enemies'
import type { WeaponDef } from '../data/weapons'
import { damageEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'
import { effectiveDamage } from './weaponStats'

const DEG = Math.PI / 180

/**
 * Melee swings (knife, katana, axe). A swing starts in `updateWeapons` (direction saved,
 * `swingTimer = hitDelay`); when the timer runs out, every zombie inside the arc in front of
 * the player takes the hit. Survivors get a knockback (half on armored zombies) and are
 * stunned while it lasts (see systems/enemies.ts). Expects `world.enemyHash` up to date.
 */
export function updateMelee(world: World, dt: number): void {
  const p = world.player
  if (p.swingTimer <= 0) return
  p.swingTimer -= dt
  if (p.swingTimer > 0) return
  p.swingTimer = 0
  const w = world.weapon
  if (w.kind !== 'melee') return // weapon swapped mid-swing: nothing to hit with

  const damage = effectiveDamage(world)
  const maxReach = w.meleeRange + maxEnemyRadius(world)
  const cosHalf = Math.cos((w.meleeArcDeg / 2) * DEG)
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, maxReach, buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const dx = e.x - p.x
    const dz = e.z - p.z
    const reach = w.meleeRange + enemyRadius(world, e)
    if (!insideArc(dx, dz, p.swingX, p.swingZ, reach, cosHalf)) continue
    damageEnemy(world, e, damage)
    if (!e.active) continue
    // Push it straight away from the player.
    const d = Math.hypot(dx, dz)
    const nx = d > 1e-6 ? dx / d : p.swingX
    const nz = d > 1e-6 ? dz / d : p.swingZ
    const kind = enemyKinds[e.kind]
    const kbMul = kind?.boss ? BOSS_KNOCKBACK_MUL : kind?.armored ? 0.5 : 1
    const push = w.knockback * kbMul
    e.kbX = nx * push
    e.kbZ = nz * push
  }

  const s = world.slashes[world.slashCursor]
  if (s) {
    s.x = p.x
    s.z = p.z
    s.dirX = p.swingX
    s.dirZ = p.swingZ
    s.range = w.meleeRange
    s.arcDeg = w.meleeArcDeg
    s.tick = world.tick
  }
  world.slashCursor = (world.slashCursor + 1) % world.slashes.length
}

/** True if any live zombie is inside the melee arc in the facing direction (auto-fire check). */
export function zombieInReach(world: World, w: WeaponDef): boolean {
  const p = world.player
  const maxReach = w.meleeRange + maxEnemyRadius(world)
  const cosHalf = Math.cos((w.meleeArcDeg / 2) * DEG)
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, maxReach, buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = w.meleeRange + enemyRadius(world, e)
    if (insideArc(e.x - p.x, e.z - p.z, p.facingX, p.facingZ, reach, cosHalf)) return true
  }
  return false
}

/**
 * (dx, dz) from the player is within `reach` and within the arc around (dirX, dirZ).
 * Zombies overlapping the player always count (no blind spot right at the feet).
 */
function insideArc(
  dx: number,
  dz: number,
  dirX: number,
  dirZ: number,
  reach: number,
  cosHalf: number,
): boolean {
  const d2 = dx * dx + dz * dz
  if (d2 > reach * reach) return false
  const d = Math.sqrt(d2)
  if (d < 0.5) return true
  return (dx * dirX + dz * dirZ) / d >= cosHalf
}
