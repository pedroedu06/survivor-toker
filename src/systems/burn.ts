import { clearBurn, type Enemy, type World } from '../core/world'
import { enemyKinds } from '../data/enemies'
import {
  BOSS_BURN_SHARE,
  BURN_BLAST_RADIUS,
  BURN_SPREAD_STEPS,
  BURN_SPREAD_TIME,
  BURSTS_PER_STEP,
  RAIL_BURN_SHARE,
  RAIL_BURN_TIME,
  RAIL_TRAIL_HALF_WIDTH,
  RAIL_TRAIL_STEPS,
} from '../data/weaponMods'
import { damageEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'

/** Extra gap (m) between two zombies that still counts as touching, for Wildfire. */
const TOUCH_GAP = 0.25

/**
 * Sets a zombie on fire (shotgun mods). A zombie already burning keeps the stronger values and
 * the longer time left, so more shots never stack fire.
 */
export function ignite(
  e: Enemy,
  time: number,
  share: number,
  spread: boolean,
  blast: number,
): void {
  if (!e.active || time <= 0 || share <= 0) return
  e.burnTimer = Math.max(e.burnTimer, time)
  e.burnShare = Math.max(e.burnShare, share)
  e.burnSpread = e.burnSpread || spread
  e.burnBlast = Math.max(e.burnBlast, blast)
}

/** Knife bleed: loses `bleedShare` of max HP per second (bosses: `BOSS_BURN_SHARE` at most). */
function bleed(world: World, e: Enemy, dt: number): void {
  const tick = Math.min(dt, e.bleedTimer)
  e.bleedTimer -= dt
  const boss = enemyKinds[e.kind]?.boss === true
  const share = boss ? Math.min(e.bleedShare, BOSS_BURN_SHARE) : e.bleedShare
  damageEnemy(world, e, share * (e.maxHp > 0 ? e.maxHp : e.hp) * tick)
  if (e.bleedTimer <= 0) e.bleedTimer = e.bleedShare = 0
}

/** Fire damage per second of a burning zombie (bosses capped at `BOSS_BURN_SHARE`). */
export function burnDps(e: Enemy): number {
  const boss = enemyKinds[e.kind]?.boss === true
  const share = boss ? Math.min(e.burnShare, BOSS_BURN_SHARE) : e.burnShare
  return share * (e.maxHp > 0 ? e.maxHp : e.hp)
}

/**
 * Fire over time, Wildfire spread and Dragon's breath explosions. Runs after collision, so the
 * enemy hash is the one `updateEnemies` built this step (dead zombies are skipped by `active`).
 */
export function updateBurn(world: World, dt: number): void {
  const enemies = world.enemies
  const spreadNow = world.tick % BURN_SPREAD_STEPS === 0
  for (let i = 0; i < enemies.length; i++) {
    const e = enemies[i]
    if (e?.active && e.bleedTimer > 0) bleed(world, e, dt)
    if (!e?.active || e.burnTimer <= 0) continue
    const tick = Math.min(dt, e.burnTimer)
    e.burnTimer -= dt
    damageEnemy(world, e, burnDps(e) * tick)
    if (!e.active) continue
    if (spreadNow && e.burnSpread) spreadFire(world, e)
    if (e.burnTimer <= 0) clearBurn(e)
  }
  drainBursts(world)
  updateTrails(world, dt)
}

/**
 * Railgun trails: each burns for `RAIL_TRAIL_TIME` s and, every `RAIL_TRAIL_STEPS` steps, sets
 * fire to the zombies standing on it (within `RAIL_TRAIL_HALF_WIDTH` of the segment).
 */
function updateTrails(world: World, dt: number): void {
  const check = world.tick % RAIL_TRAIL_STEPS === 0
  for (const t of world.trails) {
    if (t.timer <= 0) continue
    t.timer = Math.max(0, t.timer - dt)
    if (!check || t.timer <= 0) continue
    const dx = t.x1 - t.x0
    const dz = t.z1 - t.z0
    const len2 = dx * dx + dz * dz
    if (len2 < 1e-6) continue
    const cx = (t.x0 + t.x1) / 2
    const cz = (t.z0 + t.z1) / 2
    const half = Math.sqrt(len2) / 2
    const buf = world.blastBuffer
    const n = world.enemyHash.query(
      cx,
      cz,
      half + RAIL_TRAIL_HALF_WIDTH + maxEnemyRadius(world),
      buf,
    )
    for (let k = 0; k < n; k++) {
      const e = world.enemies[buf[k] ?? -1]
      if (!e?.active) continue
      // Distance from the zombie to the segment.
      const u = Math.min(1, Math.max(0, ((e.x - t.x0) * dx + (e.z - t.z0) * dz) / len2))
      const px = t.x0 + dx * u - e.x
      const pz = t.z0 + dz * u - e.z
      const reach = RAIL_TRAIL_HALF_WIDTH + enemyRadius(world, e)
      if (px * px + pz * pz <= reach * reach) ignite(e, RAIL_BURN_TIME, RAIL_BURN_SHARE, false, 0)
    }
  }
}

/** Wildfire: every zombie touching `src` that is not burning catches its fire. */
function spreadFire(world: World, src: Enemy): void {
  const buf = world.blastBuffer
  const r = enemyRadius(world, src)
  const n = world.enemyHash.query(src.x, src.z, r + maxEnemyRadius(world) + TOUCH_GAP, buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || e === src || e.burnTimer > 0) continue
    const reach = r + enemyRadius(world, e) + TOUCH_GAP
    const dx = e.x - src.x
    const dz = e.z - src.z
    if (dx * dx + dz * dz > reach * reach) continue
    ignite(e, BURN_SPREAD_TIME, src.burnShare, true, src.burnBlast)
  }
}

/** Queues the explosion of a zombie that died burning with Dragon's breath (pool full: dropped). */
export function queueBurst(world: World, e: Enemy): void {
  if (e.burnTimer <= 0 || e.burnBlast <= 0) return
  pushBurst(world, e.x, e.z, e.burnBlast, BURN_BLAST_RADIUS)
}

/** Queues an explosion at (x, z) for `drainBursts` (dragon's breath, head burst; pool full: dropped). */
export function pushBurst(
  world: World,
  x: number,
  z: number,
  damage: number,
  radius: number,
): void {
  const b = world.bursts[world.burstCount]
  if (!b) return
  b.x = x
  b.z = z
  b.damage = damage
  b.radius = radius
  world.burstCount++
}

/** Explodes up to `BURSTS_PER_STEP` pending bursts; chains (a burst killing a burning zombie) wait. */
function drainBursts(world: World): void {
  let handled = 0
  while (world.burstCount > 0 && handled < BURSTS_PER_STEP) {
    world.burstCount--
    handled++
    const b = world.bursts[world.burstCount]
    if (!b) continue
    const x = b.x
    const z = b.z
    const damage = b.damage
    const radius = b.radius
    const buf = world.blastBuffer
    const n = world.enemyHash.query(x, z, radius + maxEnemyRadius(world), buf)
    for (let k = 0; k < n; k++) {
      const e = world.enemies[buf[k] ?? -1]
      if (!e?.active) continue
      const reach = radius + enemyRadius(world, e)
      const dx = e.x - x
      const dz = e.z - z
      if (dx * dx + dz * dz <= reach * reach) damageEnemy(world, e, damage)
    }
    const blast = world.blasts[world.blastCursor]
    if (blast) {
      blast.x = x
      blast.z = z
      blast.radius = radius
      blast.tick = world.tick
    }
    world.blastCursor = (world.blastCursor + 1) % world.blasts.length
  }
}
