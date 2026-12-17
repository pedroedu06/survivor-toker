import { clearBurn, type Enemy, type Projectile, type World } from '../core/world'
import { BOSS_KNOCKBACK_MUL, enemyKinds } from '../data/enemies'
import {
  BOSS_HP_SHARE,
  HEAD_BURST_RADIUS,
  RICOCHET_RANGE,
  SHOCK_ARCS,
  SHOCK_RANGE,
  SHOCK_STUN,
} from '../data/weaponMods'
import { ignite, pushBurst, queueBurst } from './burn'
import { enemyRadius, maxEnemyRadius } from './enemies'

/**
 * Projectile vs zombie (each projectile carries its damage: player weapon or turret).
 * Projectiles fly over walls. Expects `world.enemyHash` to be up to date.
 * - Explosive shots (shotgun) hurt every zombie in `blastRadius` and stop.
 * - Piercing shots (sniper) go through `pierceLeft` zombies; armor (knight) stops them unless
 *   the shot pierces armor. A zombie already pierced is never hit again by the same shot.
 */
export function updateCollision(world: World): void {
  const projectiles = world.projectiles
  const enemies = world.enemies
  const maxR = maxEnemyRadius(world)
  const buf = world.queryBuffer

  for (let i = 0; i < projectiles.length; i++) {
    const pr = projectiles[i]
    if (!pr?.active) continue

    const n = world.enemyHash.query(pr.x, pr.z, maxR + pr.radius, buf)
    for (let k = 0; k < n; k++) {
      const index = buf[k] ?? -1
      const e = enemies[index]
      if (!e?.active) continue
      const hitDist = enemyRadius(world, e) + pr.radius
      const dx = e.x - pr.x
      const dz = e.z - pr.z
      if (dx * dx + dz * dz > hitDist * hitDist) continue
      if (alreadyHit(pr, e.spawnId)) continue

      const armored = enemyKinds[e.kind]?.armored ?? false
      let damage = pr.damage
      if (pr.markPerHit > 0) {
        // Marked target mod: every earlier hit on this zombie adds damage, up to the cap.
        damage *= 1 + Math.min(pr.markMax, e.marks * pr.markPerHit)
        e.marks++
      }
      if (pr.hpShare > 0) {
        // Giant slayer: a share of the zombie's max HP on top (capped on bosses).
        const share = enemyKinds[e.kind]?.boss ? Math.min(pr.hpShare, BOSS_HP_SHARE) : pr.hpShare
        damage += share * (e.maxHp > 0 ? e.maxHp : e.hp)
      }
      damageEnemy(world, e, damage)
      // Head burst: a zombie this shot kills explodes around it.
      if (!e.active && pr.killBlast > 0) {
        pushBurst(world, e.x, e.z, pr.killBlast, HEAD_BURST_RADIUS)
      }
      if (e.active) hitEffects(pr, e)
      if (pr.shock) shockArc(world, pr, e, damage)

      if (pr.blastRadius > 0) {
        explode(world, pr, e)
        deactivate(world, pr)
        break
      }
      if (pr.pierceLeft > 0 && (!armored || pr.pierceArmor)) {
        pr.pierceLeft--
        remember(pr, e.spawnId)
        continue
      }
      // Ricochet (SMG mods): the bullet jumps to the nearest zombie it has not hit yet.
      if (pr.bounceLeft > 0) {
        remember(pr, e.spawnId)
        if (ricochet(world, pr, e)) break
      }
      deactivate(world, pr)
      break
    }
  }
}

/**
 * Turns `pr` toward the nearest active zombie within `RICOCHET_RANGE` of `from` that it has not
 * hit, with a fresh flight time. False when there is none (the bullet stops).
 */
function ricochet(world: World, pr: Projectile, from: Enemy): boolean {
  const buf = world.blastBuffer
  const n = world.enemyHash.query(from.x, from.z, RICOCHET_RANGE, buf)
  let best: Enemy | null = null
  let bestD = RICOCHET_RANGE * RICOCHET_RANGE
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || e === from || alreadyHit(pr, e.spawnId)) continue
    const dx = e.x - from.x
    const dz = e.z - from.z
    const d = dx * dx + dz * dz
    if (d < bestD) {
      bestD = d
      best = e
    }
  }
  if (!best) return false
  const speed = Math.hypot(pr.vx, pr.vz)
  const dist = Math.sqrt(bestD)
  if (dist < 1e-6) return false
  pr.vx = ((best.x - from.x) / dist) * speed
  pr.vz = ((best.z - from.z) / dist) * speed
  // Start just outside the zombie it hit, with enough time to reach the next one.
  pr.x = pr.prevX = from.x
  pr.z = pr.prevZ = from.z
  pr.life = Math.max(pr.life, (dist + 1) / speed)
  pr.bounceLeft--
  return true
}

/**
 * Shock rounds (SMG mod): stuns the zombie hit and arcs to the `SHOCK_ARCS` nearest within
 * `SHOCK_RANGE`, stunning and damaging them for the shot's damage. Bosses are hurt, not stunned.
 */
function shockArc(world: World, pr: Projectile, target: Enemy, damage: number): void {
  pr.shock = false // one discharge per bullet
  stun(target)
  const buf = world.blastBuffer
  const n = world.enemyHash.query(target.x, target.z, SHOCK_RANGE, buf)
  for (let arc = 0; arc < SHOCK_ARCS; arc++) {
    let best: Enemy | null = null
    let bestD = SHOCK_RANGE * SHOCK_RANGE
    for (let k = 0; k < n; k++) {
      const e = world.enemies[buf[k] ?? -1]
      if (!e?.active || e === target || e.stunTimer > 0) continue
      const dx = e.x - target.x
      const dz = e.z - target.z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    if (!best) break
    const a = world.arcs[world.arcCursor]
    if (a) {
      a.x0 = target.x
      a.z0 = target.z
      a.x1 = best.x
      a.z1 = best.z
      a.tick = world.tick
    }
    world.arcCursor = (world.arcCursor + 1) % world.arcs.length
    stun(best)
    // A boss is never stunned, so mark it as already arced with a tiny timer it ignores.
    if (best.stunTimer <= 0) best.stunTimer = 1e-3
    damageEnemy(world, best, damage)
  }
}

function stun(e: Enemy): void {
  if (!e.active || enemyKinds[e.kind]?.boss) return
  e.stunTimer = Math.max(e.stunTimer, SHOCK_STUN)
}

/** Damages a zombie; at 0 HP it dies and counts as a kill for the round. */
export function damageEnemy(world: World, e: Enemy, amount: number): void {
  if (!e.active) return
  e.hp -= amount
  if (e.hp <= 0) {
    // Dragon's breath: a zombie dying while it burns explodes (handled by systems/burn.ts).
    queueBurst(world, e)
    clearBurn(e)
    e.active = false
    world.activeEnemies--
    world.kills++
    // Per-weapon XP source: credit the weapon held right now (see `World.weaponKills`).
    const held = world.loadout[world.player.slot]
    if (held) world.weaponKills[held.id]++
    world.round.killed++
  }
}

/** Shotgun mods on a zombie that survived the hit: Brutal kick push and fire. */
function hitEffects(pr: Projectile, e: Enemy): void {
  if (pr.knockback > 0) {
    const kind = enemyKinds[e.kind]
    const kbMul = kind?.boss ? BOSS_KNOCKBACK_MUL : kind?.armored ? 0.5 : 1
    const v = Math.hypot(pr.vx, pr.vz)
    if (v > 1e-6) {
      const push = (pr.knockback * kbMul) / v
      e.kbX = pr.vx * push
      e.kbZ = pr.vz * push
    }
  }
  if (pr.burnTime > 0) ignite(e, pr.burnTime, pr.burnShare, pr.burnSpread, pr.burnBlast)
}

/** Area damage around the hit point to every other zombie in the radius. */
function explode(world: World, pr: Projectile, target: Enemy): void {
  const buf = world.blastBuffer
  const r = pr.blastRadius
  const n = world.enemyHash.query(pr.x, pr.z, r + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || e === target) continue
    const reach = r + enemyRadius(world, e)
    const dx = e.x - pr.x
    const dz = e.z - pr.z
    if (dx * dx + dz * dz <= reach * reach) damageEnemy(world, e, pr.blastDamage)
  }
  const b = world.blasts[world.blastCursor]
  if (b) {
    b.x = pr.x
    b.z = pr.z
    b.radius = r
    b.tick = world.tick
  }
  world.blastCursor = (world.blastCursor + 1) % world.blasts.length
}

function deactivate(world: World, pr: Projectile): void {
  pr.active = false
  world.activeProjectiles--
}

function alreadyHit(pr: Projectile, id: number): boolean {
  return id !== 0 && (pr.hit0 === id || pr.hit1 === id || pr.hit2 === id || pr.hit3 === id)
}

/** Keeps the last 4 pierced zombies (older ones are far behind a fast shot anyway). */
function remember(pr: Projectile, id: number): void {
  pr.hit3 = pr.hit2
  pr.hit2 = pr.hit1
  pr.hit1 = pr.hit0
  pr.hit0 = id
}
