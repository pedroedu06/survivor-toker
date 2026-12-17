import type { Enemy, World } from '../core/world'
import { KIND_BRUTE, KIND_MAGE, KIND_WEREWOLF, type MageDef } from '../data/enemies'
import type { BoxDef } from '../data/maps'
import { scaleBossDamage } from '../data/rounds'
import { applyDamage } from './damage'
import { KB_STUN } from './enemies'
import { pushOutOfBox } from './obstacles'

export const BOSS_ATTACK_NONE = 0
export const BOSS_ATTACK_SLAM = 1
export const BOSS_ATTACK_THROW = 2
/** Werewolf: entrance howl, 1-2 claw combo, Big Bad Wolf breath. */
export const BOSS_ATTACK_HOWL = 3
export const BOSS_ATTACK_CLAW = 4
export const BOSS_ATTACK_BLOW = 5
/** Mage: auto-aimed lightning channel (close), thrown lightning orb (far). */
export const BOSS_ATTACK_BEAM = 6
export const BOSS_ATTACK_ORB = 7

/** `BossRock.type`: brute boulder, mage lightning orb. */
export const PROJECTILE_ROCK = 0
export const PROJECTILE_ORB = 1

/** Forward offset (m) from the brute's center where the thrown boulder spawns on release. */
const ROCK_SPAWN_OFFSET = 0.7

/**
 * Boss AI and attacks (Zombie Brute, Werewolf) plus thrown boulders in flight.
 * Runs right after `updateEnemies` (which skips moving an attacking boss while still separating it)
 * and before `updatePlayerDamage`.
 */
export function updateBoss(world: World, dt: number): void {
  const def = world.bruteDef
  const p = world.player
  const pool = world.enemies

  for (let i = 0; i < pool.length; i++) {
    const e = pool[i]
    if (!e?.active) continue
    if (e.rangedCooldown > 0) e.rangedCooldown = Math.max(0, e.rangedCooldown - dt)
    if (e.kind === KIND_WEREWOLF) {
      updateWerewolf(world, e, dt)
      continue
    }
    if (e.kind === KIND_MAGE) {
      updateMage(world, e, dt)
      continue
    }
    if (e.kind !== KIND_BRUTE) continue

    if (e.attack !== BOSS_ATTACK_NONE) {
      e.attackTimer += dt
      if (e.attack === BOSS_ATTACK_SLAM) {
        if (!e.attackDone && e.attackTimer >= def.slamWindup) {
          e.attackDone = true
          if (!p.hidden && world.round.phase !== 'failed') {
            if (Math.hypot(p.x - e.x, p.z - e.z) <= def.slamHitRange) {
              applyDamage(world, scaleBossDamage(world.roundsDef, def.slamDamage))
            }
          }
        }
        if (e.attackTimer >= def.slamDuration) {
          e.attack = BOSS_ATTACK_NONE
          e.attackTimer = 0
          e.attackDone = false
          e.attackCooldown = def.slamCooldown
        }
      } else if (e.attack === BOSS_ATTACK_THROW) {
        if (!e.attackDone) {
          if (!p.hidden) {
            const dx = p.x - e.x
            const dz = p.z - e.z
            const dist = Math.hypot(dx, dz)
            if (dist > 1e-6) {
              e.aimX = dx / dist
              e.aimZ = dz / dist
            }
          }
          if (e.attackTimer >= def.throwRelease) {
            e.attackDone = true
            spawnProjectile(
              world,
              e,
              PROJECTILE_ROCK,
              def.rockSpeed,
              def.rockRadius,
              def.rockDamage,
              def.rockLife,
            )
          }
        }
        if (e.attackTimer >= def.throwDuration) {
          e.attack = BOSS_ATTACK_NONE
          e.attackTimer = 0
          e.attackDone = false
          // Ranged cooldown only: the slam is ready right away if the player comes close.
          e.attackCooldown = 0
          e.rangedCooldown = def.throwCooldown
        }
      }
    } else {
      if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt)
      const stunned = Math.hypot(e.kbX, e.kbZ) > KB_STUN
      if (e.attackCooldown <= 0 && !p.hidden && world.round.phase !== 'failed' && !stunned) {
        const dx = p.x - e.x
        const dz = p.z - e.z
        const dist = Math.hypot(dx, dz)
        if (dist <= def.slamRange) {
          e.attack = BOSS_ATTACK_SLAM
          e.attackTimer = 0
          e.attackDone = false
          lockAim(e, dx, dz, dist)
        } else if (
          e.rangedCooldown <= 0 &&
          dist >= def.throwMinRange &&
          dist <= def.throwMaxRange
        ) {
          e.attack = BOSS_ATTACK_THROW
          e.attackTimer = 0
          e.attackDone = false
          lockAim(e, dx, dz, dist)
        }
      }
    }

    e.attacking = e.attack !== BOSS_ATTACK_NONE
  }

  updateBossRocks(world, dt)
}

function updateWerewolf(world: World, e: Enemy, dt: number): void {
  const def = world.werewolfDef
  const p = world.player
  const canHit = !p.hidden && world.round.phase !== 'failed'

  if (e.attack !== BOSS_ATTACK_NONE) {
    // The claw clip plays faster than authored (clip time advances by clawSpeed).
    e.attackTimer += e.attack === BOSS_ATTACK_CLAW ? dt * def.clawSpeed : dt
    if (e.attack === BOSS_ATTACK_HOWL) {
      if (e.attackTimer >= def.howlDuration) endAttack(e, 0)
    } else if (e.attack === BOSS_ATTACK_CLAW) {
      // attackDone marks hit 1; the second hit is checked by crossing clawHit2 this step.
      if (!e.attackDone && e.attackTimer >= def.clawHit1) {
        e.attackDone = true
        if (canHit && Math.hypot(p.x - e.x, p.z - e.z) <= def.clawHitRange) {
          applyDamage(world, scaleBossDamage(world.roundsDef, def.clawDamage))
        }
      }
      if (e.attackTimer >= def.clawHit2 && e.attackTimer - dt * def.clawSpeed < def.clawHit2) {
        if (canHit && Math.hypot(p.x - e.x, p.z - e.z) <= def.clawHitRange) {
          applyDamage(world, scaleBossDamage(world.roundsDef, def.clawDamage))
        }
      }
      if (e.attackTimer >= def.clawDuration) endAttack(e, def.clawCooldown)
    } else if (e.attack === BOSS_ATTACK_BLOW) {
      // Inhale: keep turning to the player; the aim locks a moment before the gale (dodge window).
      if (e.attackTimer < def.blowAimLock && !p.hidden) {
        const dx = p.x - e.x
        const dz = p.z - e.z
        const dist = Math.hypot(dx, dz)
        if (dist > 1e-6) {
          e.aimX = dx / dist
          e.aimZ = dz / dist
        }
      }
      if (
        !e.attackDone &&
        canHit &&
        e.attackTimer >= def.blowStart &&
        e.attackTimer <= def.blowEnd
      ) {
        if (inBreathCone(world, e)) {
          e.attackDone = true
          applyDamage(world, scaleBossDamage(world.roundsDef, def.blowDamage))
        }
      }
      if (e.attackTimer >= def.blowDuration) {
        // Ranged cooldown only: the claws are ready right away if the player comes close.
        endAttack(e, 0)
        e.rangedCooldown = def.blowCooldown
      }
    }
  } else {
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt)
    const stunned = Math.hypot(e.kbX, e.kbZ) > KB_STUN
    if (e.attackCooldown <= 0 && canHit && !stunned) {
      const dx = p.x - e.x
      const dz = p.z - e.z
      const dist = Math.hypot(dx, dz)
      if (dist <= def.clawRange) {
        startAttack(e, BOSS_ATTACK_CLAW, dx, dz, dist)
      } else if (e.rangedCooldown <= 0 && dist >= def.blowMinRange && dist <= def.blowMaxRange) {
        startAttack(e, BOSS_ATTACK_BLOW, dx, dz, dist)
      }
    }
  }

  e.attacking = e.attack !== BOSS_ATTACK_NONE
}

/** True when the player overlaps the gale: a cone along the locked aim, up to `blowRange`. */
function inBreathCone(world: World, e: Enemy): boolean {
  const def = world.werewolfDef
  const p = world.player
  const pr = world.playerDef.radius
  const dx = p.x - e.x
  const dz = p.z - e.z
  const along = dx * e.aimX + dz * e.aimZ
  if (along < 0 || along > def.blowRange + pr) return false
  const side = Math.abs(dx * e.aimZ - dz * e.aimX)
  return side <= along * Math.tan(def.blowHalfAngle) + pr
}

function startAttack(e: Enemy, attack: number, dx: number, dz: number, dist: number): void {
  e.attack = attack
  e.attackTimer = 0
  e.attackDone = false
  lockAim(e, dx, dz, dist)
}

function endAttack(e: Enemy, cooldown: number): void {
  e.attack = BOSS_ATTACK_NONE
  e.attackTimer = 0
  e.attackDone = false
  e.attackCooldown = cooldown
}

function lockAim(e: Enemy, dx: number, dz: number, dist: number): void {
  if (dist > 1e-6) {
    e.aimX = dx / dist
    e.aimZ = dz / dist
  } else {
    e.aimX = 0
    e.aimZ = 1
  }
}

/**
 * Mage: lightning when the player is close (auto-aimed bolts every `beamInterval` s, `beamZaps` per
 * channel, then `beamCooldown`), lightning orb thrown like the brute's rock when farther.
 * The beam channel loops the clip's beam window; `attackDone` is unused, zaps are counted by time.
 */
function updateMage(world: World, e: Enemy, dt: number): void {
  const def = world.mageDef
  const p = world.player
  const canHit = !p.hidden && world.round.phase !== 'failed'

  if (e.attack !== BOSS_ATTACK_NONE) {
    const prev = e.attackTimer
    e.attackTimer += dt
    if (e.attack === BOSS_ATTACK_BEAM) {
      // The player left the lightning range (or hid): the channel breaks and the cooldown starts.
      if (p.hidden || Math.hypot(p.x - e.x, p.z - e.z) > def.beamRange) {
        endAttack(e, def.beamCooldown)
        e.attacking = false
        return
      }
      // Zaps land at beamFirstZap + k * beamInterval: auto-aim, hit if the player is in reach.
      const before = beamZapCount(def, prev)
      const now = beamZapCount(def, e.attackTimer)
      if (now > before) {
        const dx = p.x - e.x
        const dz = p.z - e.z
        lockAim(e, dx, dz, Math.hypot(dx, dz))
        if (canHit && Math.hypot(dx, dz) <= def.beamHitRange) applyDamage(world, scaleBossDamage(world.roundsDef, def.beamDamage))
      } else if (!p.hidden) {
        const dx = p.x - e.x
        const dz = p.z - e.z
        lockAim(e, dx, dz, Math.hypot(dx, dz))
      }
      if (e.attackTimer >= def.beamDuration) endAttack(e, def.beamCooldown)
    } else if (e.attack === BOSS_ATTACK_ORB) {
      if (!e.attackDone) {
        if (!p.hidden) {
          const dx = p.x - e.x
          const dz = p.z - e.z
          lockAim(e, dx, dz, Math.hypot(dx, dz))
        }
        if (e.attackTimer >= def.orbRelease) {
          e.attackDone = true
          spawnProjectile(
            world,
            e,
            PROJECTILE_ORB,
            def.orbSpeed,
            def.orbRadius,
            def.orbDamage,
            def.orbLife,
          )
        }
      }
      if (e.attackTimer >= def.orbDuration) {
        // Ranged cooldown only: the lightning is ready if the player comes close.
        const beamWait = e.attackCooldown
        endAttack(e, beamWait)
        e.rangedCooldown = def.orbCooldown
      }
    }
  } else {
    if (e.attackCooldown > 0) e.attackCooldown = Math.max(0, e.attackCooldown - dt)
    const stunned = Math.hypot(e.kbX, e.kbZ) > KB_STUN
    if (canHit && !stunned) {
      const dx = p.x - e.x
      const dz = p.z - e.z
      const dist = Math.hypot(dx, dz)
      if (dist <= def.beamRange) {
        if (e.attackCooldown <= 0) startAttack(e, BOSS_ATTACK_BEAM, dx, dz, dist)
      } else if (e.rangedCooldown <= 0 && dist >= def.orbMinRange && dist <= def.orbMaxRange) {
        startAttack(e, BOSS_ATTACK_ORB, dx, dz, dist)
      }
    }
  }

  e.attacking = e.attack !== BOSS_ATTACK_NONE
}

/** How many lightning zaps of a mage channel have landed by channel time `t`. */
export function beamZapCount(def: MageDef, t: number): number {
  if (t < def.beamFirstZap) return 0
  return Math.min(def.beamZaps, Math.floor((t - def.beamFirstZap) / def.beamInterval) + 1)
}

function spawnProjectile(
  world: World,
  e: Enemy,
  type: number,
  speed: number,
  radius: number,
  damage: number,
  life: number,
): void {
  const rocks = world.bossRocks
  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i]
    if (!r || r.active) continue
    const sx = e.x + e.aimX * ROCK_SPAWN_OFFSET
    const sz = e.z + e.aimZ * ROCK_SPAWN_OFFSET
    r.active = true
    r.x = r.prevX = sx
    r.z = r.prevZ = sz
    r.vx = e.aimX * speed
    r.vz = e.aimZ * speed
    r.life = life
    r.type = type
    r.radius = radius
    r.damage = damage
    return
  }
}

function updateBossRocks(world: World, dt: number): void {
  const rocks = world.bossRocks
  const p = world.player
  const half = world.arena.halfSize

  for (let i = 0; i < rocks.length; i++) {
    const r = rocks[i]
    if (!r?.active) continue
    r.prevX = r.x
    r.prevZ = r.z
    r.x += r.vx * dt
    r.z += r.vz * dt
    r.life -= dt

    if (r.life <= 0 || Math.abs(r.x) > half || Math.abs(r.z) > half) {
      r.active = false
      continue
    }

    const dx = p.x - r.x
    const dz = p.z - r.z
    const hitDist = r.radius + world.playerDef.radius
    if (dx * dx + dz * dz <= hitDist * hitDist) {
      applyDamage(world, scaleBossDamage(world.roundsDef, r.damage))
      r.active = false
      continue
    }

    if (hitsObstacle(world, r.x, r.z, r.radius)) {
      r.active = false
    }
  }
}

/** True when a boulder circle overlaps a static map obstacle or an intact closed base wall/door. */
function hitsObstacle(world: World, x: number, z: number, radius: number): boolean {
  const obstacles = world.map.obstacles
  if (obstacles) {
    for (let i = 0; i < obstacles.length; i++) {
      if (pushOutOfBox(obstacles[i] as BoxDef, x, z, radius)) return true
    }
  }
  const slots = world.map.slots
  if (slots) {
    for (let i = 0; i < slots.length; i++) {
      const s = world.structures[i]
      if (!s || s.hp <= 0 || s.open) continue
      if (pushOutOfBox((slots[i] as { box: BoxDef }).box, x, z, radius)) return true
    }
  }
  return false
}
