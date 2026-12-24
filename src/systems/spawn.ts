import { clearBurn, type World } from '../core/world'
import { deckHasFlag } from '../data/cards'
import {
  bossHpForRound,
  enemyKinds,
  KIND_KNIGHT,
  KIND_WALKER,
  KIND_WEREWOLF,
} from '../data/enemies'
import type { SpawnPointDef } from '../data/maps'
import { scaleBossHp } from '../data/rounds'
import { BOSS_ATTACK_HOWL } from './boss'
import { enemyRadius } from './enemies'

/**
 * Spawns the current round's zombies at the map's active spawn points (see data/maps.ts).
 * Only during an active round, up to the round total and the max alive at once.
 */
export function updateSpawn(world: World, dt: number): void {
  const r = world.round
  if (r.phase !== 'active' || r.spawned >= r.total) return

  world.spawnTimer -= dt
  if (world.spawnTimer > 0) return
  world.spawnTimer += r.spawnInterval
  if (world.spawnTimer < 0) world.spawnTimer = 0

  if (world.activeEnemies >= world.spawnDef.maxAlive) return
  if (spawnEnemy(world)) r.spawned++
}

export function spawnEnemy(world: World, forcedKind?: number): boolean {
  const pool = world.enemies
  let slot = -1
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i]?.active) {
      slot = i
      break
    }
  }
  const e = pool[slot]
  if (!e) return false

  const point = pickActivePoint(world)
  // Uniform inside a disc around the point (sqrt keeps it from bunching at the center).
  const angle = world.rng.range(0, Math.PI * 2)
  const dist = Math.sqrt(world.rng.next()) * world.map.spawnSpread

  e.kind = forcedKind ?? pickKind(world)
  const kind = enemyKinds[e.kind]
  if (forcedKind === undefined) {
    if (e.kind === KIND_KNIGHT) world.round.knightsSpawned++
    if (kind?.boss) world.round.bossSpawned++
  }
  const limit = world.arena.halfSize - enemyRadius(world, e)
  const x = clamp(point.x + Math.cos(angle) * dist, -limit, limit)
  const z = clamp(point.z + Math.sin(angle) * dist, -limit, limit)

  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = x
  e.z = z
  e.prevX = x
  e.prevZ = z
  if (kind?.fixedHp !== undefined) {
    e.hp = scaleBossHp(
      world.roundsDef,
      bossHpForRound(kind, world.round.number, world.roundsDef.bossEvery),
    )
  } else {
    // Mythic card: the extra health armor gives is ignored (the zombie stays armored otherwise).
    const ignoreArmor = kind?.armored === true && deckHasFlag(world.deck, 'ignoreArmor')
    e.hp = (world.round.enemyHp || world.enemyDef.hp) * (ignoreArmor ? 1 : (kind?.hpMul ?? 1))
  }
  e.maxHp = e.hp
  e.attacking = false
  e.kbX = e.kbZ = 0
  e.wanderX = e.wanderZ = e.wanderTimer = 0
  e.marks = 0
  e.stunTimer = 0
  e.slowTimer = e.slowShare = 0
  e.sliding = false
  e.slideX = e.slideZ = 0
  e.bleedTimer = e.bleedShare = 0
  clearBurn(e)
  e.idle = false
  // The werewolf enters howling (stands still, no attacks) before it hunts.
  e.attack = e.kind === KIND_WEREWOLF ? BOSS_ATTACK_HOWL : 0
  e.attackTimer = 0
  e.attackDone = false
  e.attackCooldown = 0
  e.rangedCooldown = 0
  e.aimX = e.aimZ = 0
  world.activeEnemies++
  return true
}

/**
 * Boss first on boss rounds; otherwise knight or walker with chance = knights left / zombies left
 * in the round, so the round's knights come spread out (and all of them by the end).
 */
function pickKind(world: World): number {
  const r = world.round
  if (r.bossSpawned < r.bossTotal) return r.bossKind
  const knightsLeft = r.knightsTotal - r.knightsSpawned
  if (knightsLeft <= 0) return KIND_WALKER
  const left = Math.max(1, r.total - r.spawned)
  return world.rng.next() * left < knightsLeft ? KIND_KNIGHT : KIND_WALKER
}

/** A random spawn point among the round's active ones (all of them if none is set). */
function pickActivePoint(world: World): SpawnPointDef {
  const points = world.map.spawnPoints
  const mask = world.round.spawnMask || (1 << points.length) - 1
  let active = 0
  for (let i = 0; i < points.length; i++) if (mask & (1 << i)) active++
  let k = world.rng.int(0, active - 1)
  for (let i = 0; i < points.length; i++) {
    if (!(mask & (1 << i))) continue
    if (k === 0) return points[i] as SpawnPointDef
    k--
  }
  return points[0] as SpawnPointDef
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(v, max))
}
