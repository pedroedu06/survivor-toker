import { boxDistance } from '../core/navGrid'
import type { Enemy, World } from '../core/world'
import { BOT_AGGRO_RANGE } from '../data/bots'
import { enemyKinds, MAX_KIND_RADIUS } from '../data/enemies'
import { ICE_SPEED, type SlotDef } from '../data/maps'
import { damageStructure } from './base'
import { updateSlide } from './ice'
import { flow, flowDirection, updateNavField } from './navigation'
import { obstacleHit, resolveObstacles } from './obstacles'

/** How close (beyond its radius) a zombie must be to a wall to hit it. */
const WALL_REACH = 0.15
/** Distance (beyond touching) at which a zombie plays its attack on the player. */
const ATTACK_REACH = 0.15
/** Chance that a wandering zombie stands still for a while instead of walking. */
const IDLE_CHANCE = 0.4
/** Wander targets are picked up to this far from the zombie. */
const WANDER_RADIUS = 4
/** Melee knockback: decay rate (1/s), speed under which it stops, speed above which it stuns. */
const KB_DECAY = 8
const KB_STOP = 0.05
export const KB_STUN = 0.5

/** Collision radius of an individual enemy (falls back to `world.enemyDef.radius`). */
export function enemyRadius(world: World, e: Enemy): number {
  return enemyKinds[e.kind]?.radius ?? world.enemyDef.radius
}

/** Upper bound on enemy collision radius in this world (for spatial hash queries). */
export function maxEnemyRadius(world: World): number {
  return Math.max(world.enemyDef.radius, MAX_KIND_RADIUS)
}

/**
 * Zombies chase the player along the flow field (around the base, or to a wall to break it
 * when the player is shut inside). While the player is hidden they stand or wander.
 * Then overlaps are resolved (zombie-zombie, zombie-player, obstacles).
 */
export function updateEnemies(world: World, dt: number): void {
  const pool = world.enemies
  const def = world.enemyDef
  const step = def.speed * dt
  if (!world.player.hidden) updateNavField(world)

  for (let i = 0; i < pool.length; i++) {
    const e = pool[i]
    if (!e?.active) continue
    e.prevX = e.x
    e.prevZ = e.z
    e.attacking = false
    // Stunned by a shock arc (SMG mod): stands still, no attack.
    if (e.stunTimer > 0) {
      e.stunTimer -= dt
      continue
    }
    // Knocked back by a melee hit: slides away and, while the push is strong, does nothing else.
    if (e.kbX !== 0 || e.kbZ !== 0) {
      const kb = Math.hypot(e.kbX, e.kbZ)
      e.x += e.kbX * dt
      e.z += e.kbZ * dt
      const decay = Math.exp(-KB_DECAY * dt)
      e.kbX *= decay
      e.kbZ *= decay
      if (kb * decay < KB_STOP) e.kbX = e.kbZ = 0
      if (kb > KB_STUN) continue
    }
    // Suppressing fire (LMG mod): walks slower for a while.
    let slow = 1
    if (e.slowTimer > 0) {
      e.slowTimer -= dt
      if (e.slowTimer > 0) slow = 1 - e.slowShare
      else e.slowTimer = e.slowShare = 0
    }
    // Attacking bosses stand their ground (still separated below).
    if (e.attack !== 0) continue
    const kindStep = step * (enemyKinds[e.kind]?.speedMul ?? 1) * slow
    const x = e.x
    const z = e.z
    walk(world, e, kindStep, dt)
    if (world.map.ice) {
      // On a frozen lake the step it wanted to take only steers its slide.
      const wantX = (e.x - x) / dt
      const wantZ = (e.z - z) / dt
      e.x = x
      e.z = z
      const sliding = updateSlide(world, e, wantX, wantZ, kindStep / dt, ICE_SPEED, dt)
      e.x += (sliding ? e.slideX : wantX) * dt
      e.z += (sliding ? e.slideZ : wantZ) * dt
    }
  }

  rebuildEnemyHash(world)
  separate(world)
  rebuildEnemyHash(world)
}

/** One zombie's own movement this step: wander, chase a bot, or follow the flow field. */
function walk(world: World, e: Enemy, kindStep: number, dt: number): void {
  const p = world.player
  const def = world.enemyDef
  const kind = enemyKinds[e.kind]
  if (p.hidden) {
    wander(world, e, kindStep * def.wanderSpeed, dt)
    return
  }
  e.wanderTimer = 0

  // A regular zombie closer to a dev ally bot than to the player goes for the bot (no damage).
  if (world.botCount > 0 && !kind?.boss && chaseBot(world, e, kindStep, p.x, p.z)) return

  flowDirection(world, e.x, e.z)
  let move = kindStep
  const toPlayer = Math.hypot(p.x - e.x, p.z - e.z)
  const er = enemyRadius(world, e)
  if (flow.direct) move = Math.min(kindStep, toPlayer)
  // Ranged bosses hold their distance once they see the player (direct line).
  if (flow.direct && kind?.keepDistance !== undefined) {
    move = Math.max(0, Math.min(move, toPlayer - kind.keepDistance))
  }
  // Touching the player: attack animation (damage is in damage.ts). Bosses set `attacking` in boss.ts.
  if (!kind?.boss && toPlayer <= er + world.playerDef.radius + ATTACK_REACH) e.attacking = true
  e.x += flow.dx * move
  e.z += flow.dz * move

  // Pushing against an intact wall/door that blocks the way: break it.
  const slot = flow.nextSlot
  const slotDef: SlotDef | undefined = slot >= 0 ? world.map.slots?.[slot] : undefined
  if (slotDef) {
    if (boxDistance(slotDef.box, e.x, e.z) <= er + WALL_REACH) {
      damageStructure(world, slot, def.wallDamage * dt)
      if (!kind?.boss) e.attacking = true
    }
  }
}

/**
 * Moves `e` straight at the nearest active bot when that bot is within `BOT_AGGRO_RANGE` and
 * closer than the player (px, pz); plays the attack when touching it. False = not chasing.
 */
function chaseBot(world: World, e: Enemy, step: number, px: number, pz: number): boolean {
  const toPlayer = Math.hypot(px - e.x, pz - e.z)
  let best = Math.min(toPlayer, BOT_AGGRO_RANGE)
  let bx = 0
  let bz = 0
  let found = false
  for (const b of world.bots) {
    if (!b.active) continue
    const d = Math.hypot(b.x - e.x, b.z - e.z)
    if (d < best) {
      best = d
      bx = b.x
      bz = b.z
      found = true
    }
  }
  if (!found) return false
  const touch = enemyRadius(world, e) + world.playerDef.radius
  if (best <= touch + ATTACK_REACH) e.attacking = true
  const move = Math.min(step, Math.max(0, best - touch))
  if (move > 0 && best > 1e-6) {
    e.x += ((bx - e.x) / best) * move
    e.z += ((bz - e.z) / best) * move
  }
  return true
}

function wander(world: World, e: Enemy, step: number, dt: number): void {
  e.wanderTimer -= dt
  if (e.wanderTimer <= 0) {
    const rng = world.rng
    if (rng.next() < IDLE_CHANCE) {
      e.idle = true
      e.wanderTimer = rng.range(1, 3)
    } else {
      e.idle = false
      const angle = rng.range(0, Math.PI * 2)
      const dist = rng.range(1, WANDER_RADIUS)
      const limit = world.arena.halfSize - enemyRadius(world, e)
      e.wanderX = Math.max(-limit, Math.min(limit, e.x + Math.cos(angle) * dist))
      e.wanderZ = Math.max(-limit, Math.min(limit, e.z + Math.sin(angle) * dist))
      e.wanderTimer = rng.range(2, 4)
    }
  }
  if (e.idle) return
  const dx = e.wanderX - e.x
  const dz = e.wanderZ - e.z
  const d = Math.hypot(dx, dz)
  if (d < 0.05) return
  const move = Math.min(step, d)
  e.x += (dx / d) * move
  e.z += (dz / d) * move
}

export function rebuildEnemyHash(world: World): void {
  const hash = world.enemyHash
  hash.clear()
  const pool = world.enemies
  for (let i = 0; i < pool.length; i++) {
    const e = pool[i]
    if (e?.active) hash.insert(i, e.x, e.z)
  }
}

function separate(world: World): void {
  const pool = world.enemies
  const maxR = maxEnemyRadius(world)
  const p = world.player
  const buf = world.queryBuffer
  // Once the run is over zombies walk over the body (systems/aftermath.ts).
  const solidPlayer = world.round.phase !== 'failed'

  for (let i = 0; i < pool.length; i++) {
    const a = pool[i]
    if (!a?.active) continue
    const ra = enemyRadius(world, a)

    // Zombie-zombie: each pair once (j > i), each side moves half the overlap.
    const n = world.enemyHash.query(a.x, a.z, ra + maxR, buf)
    for (let k = 0; k < n; k++) {
      const j = buf[k] ?? -1
      if (j <= i) continue
      const b = pool[j]
      if (!b?.active) continue
      const minDist = ra + enemyRadius(world, b)
      const dx = b.x - a.x
      const dz = b.z - a.z
      const d = Math.hypot(dx, dz)
      if (d >= minDist) continue
      const push = (minDist - d) * 0.5
      let nx: number
      let nz: number
      if (d > 1e-6) {
        nx = dx / d
        nz = dz / d
      } else {
        // Exactly stacked: pick a deterministic direction from the indices.
        nx = ((i + j) & 1) === 0 ? 1 : -1
        nz = 0
      }
      a.x -= nx * push
      a.z -= nz * push
      b.x += nx * push
      b.z += nz * push
    }

    // Zombie-player: zombies never overlap the player.
    const playerMin = ra + world.playerDef.radius
    const pdx = a.x - p.x
    const pdz = a.z - p.z
    const pd = Math.hypot(pdx, pdz)
    if (solidPlayer && pd < playerMin) {
      const nx = pd > 1e-6 ? pdx / pd : 1
      const nz = pd > 1e-6 ? pdz / pd : 0
      a.x = p.x + nx * playerMin
      a.z = p.z + nz * playerMin
    }

    // Zombie-bot: same as the player (bots are immortal, but solid).
    if (world.botCount > 0) {
      for (const b of world.bots) {
        if (!b.active) continue
        const bdx = a.x - b.x
        const bdz = a.z - b.z
        const bd = Math.hypot(bdx, bdz)
        if (bd >= playerMin) continue
        a.x = b.x + (bd > 1e-6 ? bdx / bd : 1) * playerMin
        a.z = b.z + (bd > 1e-6 ? bdz / bd : 0) * playerMin
      }
    }

    // Walls, doors and props win over the crowd push.
    const limit = world.arena.halfSize - ra
    resolveObstacles(world, a.x, a.z, ra, false)
    a.x = Math.max(-limit, Math.min(obstacleHit.x, limit))
    a.z = Math.max(-limit, Math.min(obstacleHit.z, limit))
  }
}
