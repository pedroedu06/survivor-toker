import type { Enemy, Ghost, World } from '../core/world'
import { enemyKinds } from '../data/enemies'
import { CREW_RATE, CREW_REST, CREW_SIGHT, CREW_SPEED, CREW_TIME } from '../data/weaponMods'
import { cutlass } from '../data/weapons'
import { damageEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'

/** How far to each side of the fallen zombie the ghosts show up (m). */
const SPREAD = 0.8
const COS_HALF = Math.cos(((cutlass.meleeArcDeg / 2) * Math.PI) / 180)

/**
 * Calls the crew at (x, z) for `CREW_TIME` s. Nothing happens while they are out, or resting
 * (`CREW_REST` s) after they vanished. `damage` is what a boss takes per slash.
 */
export function summonGhosts(world: World, x: number, z: number, damage: number): void {
  for (const g of world.ghosts) if (g.active || g.cooldown > 0) return
  const p = world.player
  for (let i = 0; i < world.ghosts.length; i++) {
    const g = world.ghosts[i]
    if (!g) continue
    // Side by side, across the way the player faces.
    const side = i % 2 === 0 ? SPREAD : -SPREAD
    g.active = true
    g.x = g.prevX = x - p.facingZ * side
    g.z = g.prevZ = z + p.facingX * side
    g.facingX = p.facingX
    g.facingZ = p.facingZ
    g.life = CREW_TIME
    g.damage = damage
    g.cooldown = 0
    g.swingTimer = 0
    g.targetId = 0
  }
}

/**
 * Ghost crew (cutlass mod): each ghost floats at the nearest zombie, through walls, and kills
 * everything in front of it with each slash. Zombies ignore them, and their kills call no more ghosts. Expects
 * `world.enemyHash` up to date.
 */
export function updateGhosts(world: World, dt: number): void {
  for (const g of world.ghosts) {
    if (!g.active) {
      if (g.cooldown > 0) g.cooldown -= dt // resting before it can be called again
      continue
    }
    g.prevX = g.x
    g.prevZ = g.z
    g.life -= dt
    if (g.life <= 0) {
      g.active = false
      g.cooldown = CREW_REST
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
  // The nearest zombie no other ghost is after; if all are taken, the nearest one.
  let best = CREW_SIGHT * CREW_SIGHT
  let sharedBest = best
  let e: Enemy | null = null
  let shared: Enemy | null = null
  for (const z of world.enemies) {
    if (!z.active) continue
    const d2 = (z.x - g.x) ** 2 + (z.z - g.z) ** 2
    if (d2 < best && !takenByOther(world, g, z.spawnId)) {
      best = d2
      e = z
    } else if (d2 < sharedBest) {
      sharedBest = d2
      shared = z
    }
  }
  if (!e) {
    e = shared
    best = sharedBest
  }
  g.targetId = e?.spawnId ?? 0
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

function takenByOther(world: World, me: Ghost, id: number): boolean {
  for (const g of world.ghosts) if (g !== me && g.active && g.targetId === id) return true
  return false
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
    damageEnemy(world, e, enemyKinds[e.kind]?.boss ? g.damage : e.hp)
  }
}
