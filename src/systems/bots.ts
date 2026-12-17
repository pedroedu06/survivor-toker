import type { Bot, World } from '../core/world'
import {
  BOT_FORMATION_RADIUS,
  BOT_ROAM_RADIUS,
  BOT_ROAM_TIME,
  BOT_SPEED_SHARE,
  BOT_TELEPORT_DISTANCE,
  botDefs,
  MAX_BOTS,
} from '../data/bots'
import { weaponIndex } from '../data/weapons'
import { resolveObstacles, obstacleHit } from './obstacles'
import { fireProjectile } from './weapons'

const DEG = Math.PI / 180

/** Turns on the first `n` bots (0..MAX_BOTS) at their spots next to the player. */
export function setBotCount(world: World, n: number): void {
  const count = Math.max(0, Math.min(MAX_BOTS, Math.trunc(n)))
  world.botCount = count
  for (let i = 0; i < world.bots.length; i++) {
    const b = world.bots[i]
    const def = botDefs[i]
    if (!b || !def) continue
    const on = i < count
    if (on && !b.active) {
      placeAtSpot(world, b, i)
      b.roamX = b.x
      b.roamZ = b.z
      b.roamTimer = 0
      b.ammo = def.weapon.magSize
      b.reloadTimer = 0
      b.fireCooldown = 0
    }
    b.active = on
  }
}

/** A random spot (seeded RNG) up to `BOT_ROAM_RADIUS` from the player, inside the arena. */
function pickRoamSpot(world: World, b: Bot): void {
  const p = world.player
  const rng = world.rng
  const angle = rng.range(0, Math.PI * 2)
  const dist = rng.range(2, BOT_ROAM_RADIUS)
  const limit = world.arena.halfSize - world.playerDef.radius
  b.roamX = Math.max(-limit, Math.min(limit, p.x + Math.cos(angle) * dist))
  b.roamZ = Math.max(-limit, Math.min(limit, p.z + Math.sin(angle) * dist))
  b.roamTimer = rng.range(BOT_ROAM_TIME[0], BOT_ROAM_TIME[1])
}

function placeAtSpot(world: World, b: Bot, i: number): void {
  const p = world.player
  const a = botDefs[i]?.angle ?? 0
  const limit = world.arena.halfSize - world.playerDef.radius
  b.x = b.prevX = Math.max(-limit, Math.min(limit, p.x + Math.cos(a) * BOT_FORMATION_RADIUS))
  b.z = b.prevZ = Math.max(-limit, Math.min(limit, p.z + Math.sin(a) * BOT_FORMATION_RADIUS))
}

/**
 * Dev ally bots: roam to random spots near the player and shoot the nearest zombie in their
 * weapon's range (base stats, own magazine and reload). Immortal; zombies ignore them.
 * Expects `world.enemyHash` to be up to date.
 */
export function updateBots(world: World, dt: number): void {
  if (world.botCount === 0) return
  const p = world.player
  const speed = world.playerDef.speed * BOT_SPEED_SHARE
  const r = world.playerDef.radius
  const limit = world.arena.halfSize - r
  const active = world.round.phase === 'active' && world.round.number > 0
  const buf = world.queryBuffer

  for (let i = 0; i < world.bots.length; i++) {
    const b = world.bots[i]
    const def = botDefs[i]
    if (!b?.active || !def) continue
    const w = def.weapon
    b.prevX = b.x
    b.prevZ = b.z

    // ---- Roam: walk to a random spot near the player, pick a new one now and then.
    b.roamTimer -= dt
    const rx = b.roamX - b.x
    const rz = b.roamZ - b.z
    const dist = Math.hypot(rx, rz)
    if (Math.hypot(p.x - b.x, p.z - b.z) > BOT_TELEPORT_DISTANCE) {
      placeAtSpot(world, b, i)
      b.roamTimer = 0
    } else {
      if (b.roamTimer <= 0 || dist < 0.3) pickRoamSpot(world, b)
      if (dist > 0.05) {
        const step = Math.min(dist, speed * dt)
        b.x += (rx / dist) * step
        b.z += (rz / dist) * step
        resolveObstacles(world, b.x, b.z, r, true)
        b.x = Math.max(-limit, Math.min(limit, obstacleHit.x))
        b.z = Math.max(-limit, Math.min(limit, obstacleHit.z))
      }
    }

    // ---- Reload / cooldown.
    if (b.reloadTimer > 0) {
      b.reloadTimer -= dt
      if (b.reloadTimer <= 0) {
        b.reloadTimer = 0
        b.ammo = w.magSize
      }
    }
    if (b.fireCooldown > 0) b.fireCooldown -= dt
    if (!active) {
      if (b.fireCooldown < 0) b.fireCooldown = 0
      continue
    }

    // ---- Nearest zombie in range (ties: lowest index, deterministic).
    const range = w.projectileSpeed * w.projectileLifetime
    let target = -1
    let bestSq = range * range
    const n = world.enemyHash.query(b.x, b.z, range, buf)
    for (let k = 0; k < n; k++) {
      const idx = buf[k] ?? -1
      const e = world.enemies[idx]
      if (!e?.active) continue
      const ex = e.x - b.x
      const ez = e.z - b.z
      const d2 = ex * ex + ez * ez
      if (d2 < bestSq || (d2 === bestSq && idx < target)) {
        bestSq = d2
        target = idx
      }
    }
    const e = world.enemies[target]
    if (!e) {
      // Nothing to shoot: look where it walks.
      if (dist > 0.05) {
        b.facingX = rx / dist
        b.facingZ = rz / dist
      }
      if (b.fireCooldown < 0) b.fireCooldown = 0
      // Nothing to shoot: top the magazine up meanwhile.
      if (b.reloadTimer === 0 && b.ammo < w.magSize) b.reloadTimer = w.reloadTime
      continue
    }
    const d = Math.sqrt(bestSq) || 1
    b.facingX = (e.x - b.x) / d
    b.facingZ = (e.z - b.z) / d

    if (b.reloadTimer > 0 || b.fireCooldown > 0) continue
    if (b.ammo <= 0) {
      b.reloadTimer = w.reloadTime
      continue
    }
    b.fireCooldown += 1 / w.fireRate
    if (b.fireCooldown < 0) b.fireCooldown = 0
    b.ammo--
    b.shots++
    const baseAngle = Math.atan2(b.facingZ, b.facingX)
    const fan = w.pellets > 1 ? (w.pelletFanDeg * DEG) / (w.pellets - 1) : 0
    const index = weaponIndex(w.id)
    for (let k = 0; k < w.pellets; k++) {
      const spread = w.spreadDeg > 0 ? world.rng.range(-w.spreadDeg, w.spreadDeg) * DEG : 0
      const angle = baseAngle + (k - (w.pellets - 1) / 2) * fan + spread
      fireProjectile(
        world,
        w,
        b.x + b.facingX * w.spawnOffset,
        b.z + b.facingZ * w.spawnOffset,
        Math.cos(angle),
        Math.sin(angle),
        w.damage,
        w.blastDamage,
        w.pierce,
        w.pierceArmor,
        index,
      )
    }
  }
}
