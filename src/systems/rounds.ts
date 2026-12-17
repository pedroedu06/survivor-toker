import type { InputState } from '../core/input'
import type { World } from '../core/world'
import { KIND_BRUTE, KIND_MAGE, KIND_WEREWOLF } from '../data/enemies'
import { ZOMBIES_PER_BOT } from '../data/bots'
import { activePointCount } from '../data/maps'
import { isBossRound, knightCount } from '../data/rounds'
import { isNight } from './dayNight'
import { payRoundReward } from './economy'
import { isRaining } from './weather'

/** Starts round `n`: computes how many zombies, how strong and how fast they spawn. */
export function startRound(world: World, n: number): void {
  const def = world.roundsDef
  const r = world.round
  r.number = n
  r.phase = 'active'
  r.timer = def.duration
  // Dev ally bots stand in for co-op players: each adds ZOMBIES_PER_BOT more zombies.
  r.total = Math.floor(
    (def.baseCount + def.countPerRound * n) * (1 + ZOMBIES_PER_BOT * world.botCount),
  )
  r.spawned = 0
  r.killed = 0
  r.enemyHp = world.enemyDef.hp * (def.hpScale ?? 1) * def.hpGrowth ** n
  r.bossTotal = isBossRound(def, n) ? 1 : 0
  r.bossSpawned = 0
  r.knightsTotal = Math.min(Math.max(0, r.total - r.bossTotal), knightCount(def, n, r.total))
  r.knightsSpawned = 0
  r.spawnInterval = Math.max(
    def.spawnIntervalMin,
    def.spawnIntervalStart - def.spawnIntervalPerRound * n,
  )
  r.spawnMask = pickSpawnPoints(world, n)
  r.bossKind = r.bossTotal > 0 ? pickBossKind(world, n) : KIND_BRUTE
  world.spawnTimer = 0
}

/**
 * Which boss a boss round brings: the mage when it rains (20% of boss rounds, `isRaining`);
 * otherwise the werewolf hunts mostly at night (seeded RNG), else the brute.
 */
function pickBossKind(world: World, n: number): number {
  const def = world.werewolfDef
  const chance = isNight({ number: n, phase: 'active' }) ? def.nightChance : def.dayChance
  // Always draw, so the RNG stream is the same whether or not the mage comes.
  const wolf = world.rng.next() < chance
  if (isRaining(world.seed, n, world.roundsDef.bossEvery)) return KIND_MAGE
  return wolf ? KIND_WEREWOLF : KIND_BRUTE
}

/**
 * Picks which of the map's spawn points are active in round `n` (distinct, seeded RNG).
 * Returns a bitmask: bit i = map.spawnPoints[i].
 */
export function pickSpawnPoints(world: World, n: number): number {
  const total = world.map.spawnPoints.length
  const count = activePointCount(world.map, n)
  let mask = 0
  for (let picked = 0; picked < count; picked++) {
    // Choose the k-th still-free point.
    let k = world.rng.int(0, total - picked - 1)
    for (let i = 0; i < total; i++) {
      if (mask & (1 << i)) continue
      if (k === 0) {
        mask |= 1 << i
        break
      }
      k--
    }
  }
  return mask
}

/** Round director: active -> (all killed) intermission -> next round, or (time out) failed. */
export function updateRounds(world: World, input: InputState, dt: number): void {
  const r = world.round
  if (r.number === 0) {
    startRound(world, 1)
    return
  }

  switch (r.phase) {
    case 'active':
      if (r.killed >= r.total) {
        payRoundReward(world)
        r.phase = 'intermission'
        r.timer = world.roundsDef.intermission
        return
      }
      if (!world.debugFreezeTime) r.timer -= dt
      if (r.timer <= 0) {
        r.timer = 0
        r.phase = 'failed'
        r.failReason = 'timeUp'
      }
      return

    case 'intermission':
      if (!world.debugFreezeTime) r.timer -= dt
      if (input.skipIntermission || r.timer <= 0) startRound(world, r.number + 1)
      return

    case 'failed':
      return
  }
}
