import type { Enemy, Projectile, World } from '../core/world'
import { enemyKinds } from '../data/enemies'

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
  const enemyRadius = world.enemyDef.radius
  const buf = world.queryBuffer

  for (let i = 0; i < projectiles.length; i++) {
    const pr = projectiles[i]
    if (!pr?.active) continue

    const hitDist = enemyRadius + pr.radius
    const hitDistSq = hitDist * hitDist
    const n = world.enemyHash.query(pr.x, pr.z, hitDist, buf)
    for (let k = 0; k < n; k++) {
      const index = buf[k] ?? -1
      const e = enemies[index]
      if (!e?.active) continue
      const dx = e.x - pr.x
      const dz = e.z - pr.z
      if (dx * dx + dz * dz > hitDistSq) continue
      if (alreadyHit(pr, e.spawnId)) continue

      const armored = enemyKinds[e.kind]?.armored ?? false
      damageEnemy(world, e, pr.damage)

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
      deactivate(world, pr)
      break
    }
  }
}

/** Damages a zombie; at 0 HP it dies and counts as a kill for the round. */
export function damageEnemy(world: World, e: Enemy, amount: number): void {
  if (!e.active) return
  e.hp -= amount
  if (e.hp <= 0) {
    e.active = false
    world.activeEnemies--
    world.kills++
    // Per-weapon XP source: credit the weapon held right now (see `World.weaponKills`).
    const held = world.loadout[world.player.slot]
    if (held) world.weaponKills[held.id]++
    world.round.killed++
  }
}

/** Area damage around the hit point to every other zombie in the radius. */
function explode(world: World, pr: Projectile, target: Enemy): void {
  const buf = world.blastBuffer
  const r = pr.blastRadius
  const reach = r + world.enemyDef.radius
  const reachSq = reach * reach
  const n = world.enemyHash.query(pr.x, pr.z, reach, buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || e === target) continue
    const dx = e.x - pr.x
    const dz = e.z - pr.z
    if (dx * dx + dz * dz <= reachSq) damageEnemy(world, e, pr.blastDamage)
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
