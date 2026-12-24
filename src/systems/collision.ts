import { clearBurn, type Enemy, type Projectile, type World } from '../core/world'
import { BOSS_KEY_DROP } from '../data/box'
import { BOSS_KNOCKBACK_MUL, enemyKinds } from '../data/enemies'
import {
  BOSS_HP_SHARE,
  CHAIN_RANGE,
  HEAD_BURST_RADIUS,
  RICOCHET_RANGE,
  SHOCK_ARCS,
  SHOCK_RANGE,
  SHOCK_STUN,
  SLOW_TIME,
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
      // Execution (pistol mod): a non-boss zombie left below the threshold dies.
      if (e.active && pr.executeBelow > 0 && !enemyKinds[e.kind]?.boss) {
        if (e.hp < pr.executeBelow * (e.maxHp > 0 ? e.maxHp : e.hp)) damageEnemy(world, e, e.hp)
      }
      // Head burst: a zombie this shot kills explodes around it.
      if (!e.active && pr.killBlast > 0) {
        pushBurst(world, e.x, e.z, pr.killBlast, HEAD_BURST_RADIUS)
      }
      if (e.active) hitEffects(pr, e)
      if (pr.shock) {
        // Shock rounds (SMG mod): stun the target and arc to nearby zombies, stunning them.
        pr.shock = false // one discharge per bullet
        stun(e)
        chainArc(world, e, damage, SHOCK_ARCS, SHOCK_RANGE, true)
      }
      if (pr.crit && pr.critChain > 0) {
        // Chain shot (pistol mod): a critical hit jumps to nearby zombies.
        pr.crit = false
        chainArc(world, e, damage, pr.critChain, CHAIN_RANGE, false)
      }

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

/** Zombies already reached by the arc in progress (no allocation per hit). */
const chained = new Int32Array(8)

/**
 * Jumps from `target` to the `count` nearest active zombies within `range` (each one once),
 * damaging them for `damage` and stunning them when `stunHits` (bosses are never stunned).
 * Shock rounds, chain shot and diamond fragments (`shard`: drawn as flying splinters); each jump is
 * drawn from `world.arcs`.
 */
export function chainArc(
  world: World,
  target: Enemy,
  damage: number,
  count: number,
  range: number,
  stunHits: boolean,
  shard = false,
): void {
  const buf = world.blastBuffer
  const n = world.enemyHash.query(target.x, target.z, range, buf)
  const jumps = Math.min(count, chained.length)
  let picked = 0
  for (let arc = 0; arc < jumps; arc++) {
    let best: Enemy | null = null
    let bestD = range * range
    for (let k = 0; k < n; k++) {
      const e = world.enemies[buf[k] ?? -1]
      if (!e?.active || e === target || isChained(e.spawnId, picked)) continue
      const dx = e.x - target.x
      const dz = e.z - target.z
      const d = dx * dx + dz * dz
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    if (!best) break
    chained[picked++] = best.spawnId
    const a = world.arcs[world.arcCursor]
    if (a) {
      a.x0 = target.x
      a.z0 = target.z
      a.x1 = best.x
      a.z1 = best.z
      a.tick = world.tick
      a.shard = shard
    }
    world.arcCursor = (world.arcCursor + 1) % world.arcs.length
    if (stunHits) stun(best)
    damageEnemy(world, best, damage)
  }
}

function isChained(id: number, picked: number): boolean {
  for (let i = 0; i < picked; i++) if (chained[i] === id) return true
  return false
}

function stun(e: Enemy): void {
  stunEnemy(e, SHOCK_STUN)
}

/** Stuns a zombie for `time` s (it stands still, no attack). Bosses are never stunned. */
export function stunEnemy(e: Enemy, time: number): void {
  if (!e.active || enemyKinds[e.kind]?.boss) return
  e.stunTimer = Math.max(e.stunTimer, time)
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
    // Each boss drops a Mystery Box key.
    if (enemyKinds[e.kind]?.boss) world.keys += BOSS_KEY_DROP
  }
}

/** Mods on a zombie that survived the hit: Brutal kick push, Suppressing fire and fire. */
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
  if (pr.slowShare > 0) {
    // Bosses only lose half of it.
    const share = enemyKinds[e.kind]?.boss ? pr.slowShare / 2 : pr.slowShare
    e.slowShare = Math.max(e.slowShare, share)
    e.slowTimer = SLOW_TIME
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
