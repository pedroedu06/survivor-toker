import type { Ghost, World } from '../core/world'
import { CREW_RATE, CREW_SIGHT, CREW_SPEED, CREW_TIME } from '../data/weaponMods'
import { cutlass } from '../data/weapons'
import { damageEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'

const COS_HALF = Math.cos(((cutlass.meleeArcDeg / 2) * Math.PI) / 180)

/**
 * Calls a ghost pirate at (x, z) for `CREW_TIME` s; each of its slashes deals `damage`. Nothing
 * happens when the whole crew is already out.
 */
export function summonGhost(world: World, x: number, z: number, damage: number): void {
  for (const g of world.ghosts) {
    if (g.active) continue
    g.active = true
    g.x = g.prevX = x
    g.z = g.prevZ = z
    g.facingX = world.player.facingX
    g.facingZ = world.player.facingZ
    g.life = CREW_TIME
    g.damage = damage
    g.cooldown = 0
    g.swingTimer = 0
    return
  }
}

/**
 * Ghost crew (cutlass mod): each ghost floats at the nearest zombie, through walls, and slashes
 * everything in front of it. Zombies ignore them, and their kills call no more ghosts. Expects
 * `world.enemyHash` up to date.
 */
export function updateGhosts(world: World, dt: number): void {
  for (const g of world.ghosts) {
    if (!g.active) continue
    g.prevX = g.x
    g.prevZ = g.z
    g.life -= dt
    if (g.life <= 0) {
      g.active = false
      continue
    }
    if (g.cooldown > 0) g.cooldown -= dt
    if (g.swingTimer > 0) {
      g.swingTimer -= dt
      if (g.swingTimer <= 0) slash(world, g)
      continue // stands still while it swings
    }
    chase(world, g, dt)
  }
}

function chase(world: World, g: Ghost, dt: number): void {
  let best = CREW_SIGHT * CREW_SIGHT
  let target = -1
  for (let i = 0; i < world.enemies.length; i++) {
    const e = world.enemies[i]
    if (!e?.active) continue
    const d = (e.x - g.x) ** 2 + (e.z - g.z) ** 2
    if (d < best) {
      best = d
      target = i
    }
  }
  const e = world.enemies[target]
  if (!e) return
  const d = Math.sqrt(best)
  if (d > 1e-6) {
    g.facingX = (e.x - g.x) / d
    g.facingZ = (e.z - g.z) / d
  }
  // Stops a bit inside its reach, so the zombie is still there when the slash lands.
  const stop = (cutlass.meleeRange + enemyRadius(world, e)) * 0.7
  if (d > stop) {
    const step = Math.min(CREW_SPEED * dt, d - stop)
    g.x += g.facingX * step
    g.z += g.facingZ * step
  } else if (g.cooldown <= 0) {
    g.cooldown = 1 / CREW_RATE
    g.swingTimer = cutlass.hitDelay
    g.shots++
  }
}

function slash(world: World, g: Ghost): void {
  g.swingTimer = 0
  const buf = world.queryBuffer
  const n = world.enemyHash.query(g.x, g.z, cutlass.meleeRange + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const dx = e.x - g.x
    const dz = e.z - g.z
    const d = Math.hypot(dx, dz)
    if (d > cutlass.meleeRange + enemyRadius(world, e)) continue
    if (d > 0.5 && (dx * g.facingX + dz * g.facingZ) / d < COS_HALF) continue
    damageEnemy(world, e, g.damage)
  }
}
