import type { InputState } from '../core/input'
import type { Enemy, UltShot, World } from '../core/world'
import { enemyKinds } from '../data/enemies'
import {
  type BombUlt,
  type BulletsUlt,
  type BurstUlt,
  bombBoomTime,
  bombReleaseTime,
  type CardsUlt,
  type DashUlt,
  type RageUlt,
  ULT_KILLS,
  type UltDef,
  ultDuration,
  ultFrameTime,
} from '../data/ults'
import { damageEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'
import { writeSlash } from './melee'
import { obstacleHit, resolveObstacles } from './obstacles'

/** Radius of a bullet and how close a card gets to its target before it explodes. */
const BULLET_RADIUS = 0.2
const CARD_HIT = 0.35
/** Shots leave this far from the player's center. */
const MUZZLE = 0.6
/** Flight time limit (s), in case a target keeps running away. */
const SHOT_LIFE = 1.5

/** The ult running now, or null. */
export function activeUlt(world: World): UltDef | null {
  return world.player.ultActive ? (world.character?.ult ?? null) : null
}

/** The gunner's boost while it lasts, or null. It goes on after the ult's clip ended. */
export function activeRage(world: World): RageUlt | null {
  const def = world.character?.ult
  return world.player.rageTimer > 0 && def?.kind === 'rage' ? def : null
}

/** The ult button works: charged, none running, not hidden and a round going. */
export function canUlt(world: World): boolean {
  return ultReady(world) && !world.player.ultAiming
}

/** Charged and usable now, also while it is being aimed. */
export function ultReady(world: World): boolean {
  const p = world.player
  return (
    !!world.character?.ult &&
    p.ultCharge >= ULT_KILLS &&
    !p.ultActive &&
    p.rageTimer <= 0 &&
    !world.ultBomb.active &&
    !p.hidden &&
    world.round.phase === 'active' &&
    world.round.number > 0
  )
}

/** True while an ult keeps the player from taking damage. */
export function ultImmortal(world: World): boolean {
  return activeUlt(world)?.immortal === true
}

/**
 * First half of the ult's step, before the movement: counts kills toward the charge, starts the
 * ult on `input.ult` and advances its clock.
 */
export function beginUlt(world: World, input: InputState, dt: number): void {
  const p = world.player
  const def = world.character?.ult
  if (!def) return

  // Kills made by the ult itself (also by a shot still flying after it) do not charge the next.
  const gained = world.kills - p.ultSeenKills
  p.ultSeenKills = world.kills
  if (!p.ultActive && p.rageTimer <= 0 && !shotsFlying(world)) {
    p.ultCharge = Math.min(ULT_KILLS, p.ultCharge + gained)
  }

  if (def.kind === 'bomb') aimBomb(world, def, input)
  else if (input.ult && canUlt(world)) {
    startUlt(world)
    // The dash goes for the nearest zombie. With none in range: where the player is walking, or
    // where they face when standing still.
    const len = Math.hypot(input.moveX, input.moveZ)
    p.ultDirX = len > 0.1 ? input.moveX / len : p.facingX
    p.ultDirZ = len > 0.1 ? input.moveZ / len : p.facingZ
    const target = def.kind === 'dash' ? pickTarget(world, p.x, p.z, def.aimRange) : null
    const d = target ? Math.hypot(target.x - p.x, target.z - p.z) : 0
    if (target && d > 1e-6) {
      p.ultDirX = (target.x - p.x) / d
      p.ultDirZ = (target.z - p.z) / d
    }
    p.ultX = p.x
    p.ultZ = p.z
  }
  if (p.ultActive) p.ultTime += dt
}

/** Spends the charge and starts the ult's clock. */
function startUlt(world: World): void {
  const p = world.player
  p.ultActive = true
  p.ultCharge = 0
  p.ultTime = 0
  p.ultShotsFired = 0
  p.ultUses++
  // Drop what the hands were doing.
  p.swingTimer = 0
  for (const e of world.enemies) e.ultMask = 0
}

/**
 * Bombernite: `ult` takes the bundle out and starts aiming (free: he walks, but does not shoot),
 * `ultThrow` throws it that far along the aim, `ultCancel` puts it away with the charge kept.
 */
function aimBomb(world: World, def: BombUlt, input: InputState): void {
  const p = world.player
  if (input.ult && canUlt(world)) {
    p.ultAiming = true
    p.swingTimer = 0
  }
  if (!p.ultAiming) return
  if (input.ultCancel || !ultReady(world)) {
    p.ultAiming = false
    return
  }
  if (input.ultThrow < 0) return
  p.ultAiming = false
  startUlt(world)
  const len = Math.hypot(input.aimX, input.aimZ)
  if (len > 0.1) {
    p.facingX = input.aimX / len
    p.facingZ = input.aimZ / len
  }
  const limit = world.arena.halfSize
  const dist = Math.min(input.ultThrow, def.range)
  const b = world.ultBomb
  b.active = true
  b.time = 0
  b.fromX = p.x
  b.fromZ = p.z
  b.x = clamp(p.x + p.facingX * dist, -limit, limit)
  b.z = clamp(p.z + p.facingZ * dist, -limit, limit)
}

/** The bundle in the air, on the ground and its explosion. It goes on after the throw ended. */
function updateBomb(world: World, def: BombUlt, dt: number): void {
  const b = world.ultBomb
  if (!b.active) return
  const p = world.player
  b.time += dt
  if (b.time < bombReleaseTime(def)) {
    b.fromX = p.x
    b.fromZ = p.z
  } else p.ultShotsFired = 1
  if (b.time < bombBoomTime(def)) return
  killAround(world, def, b.x, b.z, def.radius, 1)
  b.active = false
  p.ultSeenKills = world.kills // its own kills do not charge the next one
}

/** Moves the player during an ult that controls it. False = the player walks as usual. */
export function ultMovement(world: World, dt: number): boolean {
  const def = activeUlt(world)
  if (!def || (def.kind !== 'dash' && def.kind !== 'cards' && def.kind !== 'rage')) return false
  const p = world.player
  p.sliding = false
  p.slideX = p.slideZ = 0
  if (def.kind !== 'dash') return true

  p.facingX = p.ultDirX
  p.facingZ = p.ultDirZ
  const move = (dashProgress(def, p.ultTime) - dashProgress(def, p.ultTime - dt)) * def.distance
  if (move <= 0) return true
  const r = world.playerDef.radius
  const limit = world.arena.halfSize - r
  // Short steps so a wall always stops the dash (zombies never do).
  const steps = Math.ceil(move / (r * 0.5))
  for (let i = 0; i < steps; i++) {
    const x = clamp(p.x + (p.ultDirX * move) / steps, -limit, limit)
    const z = clamp(p.z + (p.ultDirZ * move) / steps, -limit, limit)
    resolveObstacles(world, x, z, r, true)
    p.x = clamp(obstacleHit.x, -limit, limit)
    p.z = clamp(obstacleHit.z, -limit, limit)
  }
  return true
}

/** Second half, once the zombies moved (`world.enemyHash` up to date): shots and kills. */
export function updateUlt(world: World, dt: number): void {
  const def = world.character?.ult
  if (!def) return
  if (def.kind === 'bullets' || def.kind === 'cards') updateShots(world, def, dt)
  if (def.kind === 'burst') updateBurst(world, def, dt)
  if (def.kind === 'bomb') updateBomb(world, def, dt)
  if (def.kind === 'rage') updateRage(world, def, dt)

  const p = world.player
  if (!p.ultActive) return
  if (def.kind === 'dash') {
    const t = p.ultTime
    if (t >= ultFrameTime(def, def.startFrame) && t - dt <= ultFrameTime(def, def.endFrame)) {
      killAround(world, def, p.x, p.z, def.radius, 1)
    }
  } else if (def.kind !== 'bomb' && def.kind !== 'rage') {
    while (
      p.ultShotsFired < def.frames.length &&
      p.ultTime >= ultFrameTime(def, def.frames[p.ultShotsFired] ?? 0)
    ) {
      if (def.kind === 'spin') {
        killAround(world, def, p.x, p.z, def.radius, 1 << p.ultShotsFired)
        writeSlash(world, p.facingX, p.facingZ, def.radius, 360)
      } else if (def.kind === 'burst') launchBurst(world, def, p.ultShotsFired)
      else launch(world, def, p.ultShotsFired)
      p.ultShotsFired++
    }
  }
  if (p.ultTime >= ultDuration(def)) p.ultActive = false
}

/** The gunner's boost: starts on its frame of the clip, burns who gets in the aura, wears off. */
function updateRage(world: World, def: RageUlt, dt: number): void {
  const p = world.player
  if (p.ultActive && p.ultShotsFired === 0 && p.ultTime >= ultFrameTime(def, def.startFrame)) {
    p.ultShotsFired = 1
    p.rageTimer = def.duration
    p.maxHp = Math.max(def.maxHp, world.playerDef.maxHp)
    p.hp = p.maxHp
    // A reload already going speeds up too, from where it is.
    if (p.reloadTimer > 0 && p.reloadTime > def.reloadTime) {
      p.reloadTimer *= def.reloadTime / p.reloadTime
      p.reloadTime = def.reloadTime
    }
    return
  }
  if (p.rageTimer <= 0) return
  p.rageTimer = Math.max(0, p.rageTimer - dt)
  if (def.auraShare > 0) auraBurn(world, def, dt)
  p.ultSeenKills = world.kills // nothing he kills meanwhile charges the next one
  if (p.rageTimer > 0) return
  p.maxHp = world.playerDef.maxHp
  p.hp = Math.min(p.hp, p.maxHp)
}

function auraBurn(world: World, def: RageUlt, dt: number): void {
  const p = world.player
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, def.auraRadius + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = def.auraRadius + enemyRadius(world, e)
    if ((e.x - p.x) ** 2 + (e.z - p.z) ** 2 > reach * reach) continue
    const share = enemyKinds[e.kind]?.boss ? def.auraBossShare : def.auraShare
    damageEnemy(world, e, share * (e.maxHp > 0 ? e.maxHp : e.hp) * dt)
  }
}

/** 0 -> 1 along the dash, fast at the start and easing out. */
function dashProgress(def: DashUlt, t: number): number {
  const t0 = ultFrameTime(def, def.startFrame)
  const u = clamp((t - t0) / (ultFrameTime(def, def.endFrame) - t0), 0, 1)
  return 1 - (1 - u) * (1 - u)
}

function launch(world: World, def: BulletsUlt | CardsUlt, index: number): void {
  const s = world.ultShots.find(isFree)
  if (!s) return
  const p = world.player
  const target = pickTarget(world, p.x, p.z, def.range)
  let dx = p.facingX
  let dz = p.facingZ
  let dist = 0
  if (target) {
    dx = target.x - p.x
    dz = target.z - p.z
    dist = Math.hypot(dx, dz)
    if (dist > 1e-6) {
      dx /= dist
      dz /= dist
    } else {
      dx = p.facingX
      dz = p.facingZ
    }
  } else if (def.kind === 'cards') {
    // Nobody close: the cards open in a ring around the player.
    const a = (index / def.frames.length) * Math.PI * 2
    dx = p.facingX * Math.cos(a) - p.facingZ * Math.sin(a)
    dz = p.facingX * Math.sin(a) + p.facingZ * Math.cos(a)
    dist = def.fanDistance
  }
  if (def.kind === 'bullets') {
    // John turns to each target he shoots.
    p.facingX = dx
    p.facingZ = dz
  }
  const start = def.kind === 'cards' ? Math.min(MUZZLE, dist) : MUZZLE
  s.active = true
  s.card = def.kind === 'cards'
  s.x = s.prevX = p.x + dx * start
  s.z = s.prevZ = p.z + dz * start
  s.vx = dx * def.shotSpeed
  s.vz = dz * def.shotSpeed
  s.targetId = target?.spawnId ?? 0
  s.targetX = p.x + dx * dist
  s.targetZ = p.z + dz * dist
  s.life = target || s.card ? SHOT_LIFE : def.kind === 'bullets' ? def.pierceTime : 0
  s.bit = 1 << index
}

const isFree = (s: UltShot) => !s.active

/** Ryan's bullet: straight where he faces now. */
function launchBurst(world: World, def: BurstUlt, index: number): void {
  const s = world.ultShots.find(isFree)
  if (!s) return
  const p = world.player
  s.active = true
  s.card = false
  // From his center, so a zombie against the muzzle is hit too.
  s.x = s.prevX = p.x
  s.z = s.prevZ = p.z
  s.vx = p.facingX * def.shotSpeed
  s.vz = p.facingZ * def.shotSpeed
  s.targetId = 0
  s.life = def.shotLife
  s.bit = 1 << index
  s.hitsLeft = def.hits
}

function updateBurst(world: World, def: BurstUlt, dt: number): void {
  const limit = world.arena.halfSize
  for (const s of world.ultShots) {
    if (!s.active) continue
    s.prevX = s.x
    s.prevZ = s.z
    s.life -= dt
    s.x += s.vx * dt
    s.z += s.vz * dt
    while (s.hitsLeft > 0) {
      const e = firstOnPath(world, def, s)
      if (!e) break
      s.hitsLeft--
      ultHit(world, def, e, s.bit)
      e.ultMask |= s.bit
      world.player.ultSeenKills = world.kills // its own kills do not charge the next one
    }
    if (s.hitsLeft === 0 || s.life <= 0 || Math.abs(s.x) > limit || Math.abs(s.z) > limit) {
      s.active = false
    }
  }
}

/** The first zombie the bullet reached in this step that it did not hit before. */
function firstOnPath(world: World, def: BurstUlt, s: UltShot): Enemy | null {
  const dx = s.x - s.prevX
  const dz = s.z - s.prevZ
  const len = Math.hypot(dx, dz)
  if (len < 1e-6) return null
  const buf = world.queryBuffer
  const reachMax = len + def.shotRadius + maxEnemyRadius(world)
  const n = world.enemyHash.query(s.prevX, s.prevZ, reachMax, buf)
  let best: Enemy | null = null
  let bestAlong = Number.POSITIVE_INFINITY
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || (e.ultMask & s.bit) !== 0) continue
    const ex = e.x - s.prevX
    const ez = e.z - s.prevZ
    const along = (ex * dx + ez * dz) / len
    const t = clamp(along, 0, len)
    const reach = def.shotRadius + enemyRadius(world, e)
    if ((ex - (dx / len) * t) ** 2 + (ez - (dz / len) * t) ** 2 > reach * reach) continue
    if (along < bestAlong) {
      bestAlong = along
      best = e
    }
  }
  return best
}

function updateShots(world: World, def: BulletsUlt | CardsUlt, dt: number): void {
  for (const s of world.ultShots) {
    if (!s.active) continue
    s.prevX = s.x
    s.prevZ = s.z
    s.life -= dt
    steer(world, def, s)
    if (def.kind === 'cards') moveCard(world, def, s, dt)
    else moveBullet(world, def, s, dt)
  }
}

/** Turns a homing shot to its target; a bullet whose target died looks for another one. */
function steer(world: World, def: BulletsUlt | CardsUlt, s: UltShot): void {
  if (s.targetId === 0) return
  let target = findEnemy(world, s.targetId)
  if (!target && def.kind === 'bullets') {
    target = pickTarget(world, s.x, s.z, def.range)
    s.targetId = target?.spawnId ?? 0
    if (!target) s.life = Math.min(s.life, def.pierceTime)
  }
  if (target) {
    s.targetX = target.x
    s.targetZ = target.z
  }
  const dx = s.targetX - s.x
  const dz = s.targetZ - s.z
  const d = Math.hypot(dx, dz)
  if (d < 1e-6 || s.targetId === 0) return
  s.vx = (dx / d) * def.shotSpeed
  s.vz = (dz / d) * def.shotSpeed
}

function moveCard(world: World, def: CardsUlt, s: UltShot, dt: number): void {
  const left = Math.hypot(s.targetX - s.x, s.targetZ - s.z)
  const step = def.shotSpeed * dt
  if (left > step + CARD_HIT && s.life > 0) {
    s.x += s.vx * dt
    s.z += s.vz * dt
    return
  }
  if (s.life > 0) {
    s.x = s.targetX
    s.z = s.targetZ
  }
  s.active = false
  killAround(world, def, s.x, s.z, def.blastRadius, 0)
  const b = world.blasts[world.blastCursor]
  if (b) {
    b.x = s.x
    b.z = s.z
    b.radius = def.blastRadius
    b.tick = world.tick
  }
  world.blastCursor = (world.blastCursor + 1) % world.blasts.length
}

function moveBullet(world: World, def: BulletsUlt, s: UltShot, dt: number): void {
  s.x += s.vx * dt
  s.z += s.vz * dt
  const limit = world.arena.halfSize
  if (s.life <= 0 || Math.abs(s.x) > limit || Math.abs(s.z) > limit) {
    s.active = false
    return
  }
  const buf = world.queryBuffer
  const n = world.enemyHash.query(s.x, s.z, BULLET_RADIUS + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = BULLET_RADIUS + enemyRadius(world, e)
    if ((e.x - s.x) ** 2 + (e.z - s.z) ** 2 > reach * reach) continue
    if (e.spawnId === s.targetId) {
      // The target is hit: straight on from here, through whoever is behind it.
      s.targetId = 0
      s.life = def.pierceTime
    }
    ultHit(world, def, e, s.bit)
  }
}

/** Hits every zombie within `radius` of a point. `bit` != 0: each boss only once per bit. */
function killAround(
  world: World,
  def: UltDef,
  x: number,
  z: number,
  radius: number,
  bit: number,
): void {
  const buf = world.queryBuffer
  const n = world.enemyHash.query(x, z, radius + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = radius + enemyRadius(world, e)
    if ((e.x - x) ** 2 + (e.z - z) ** 2 <= reach * reach) ultHit(world, def, e, bit)
  }
}

/** One ult hit: zombies die (armored too), a boss loses `bossShare` of its max HP. */
function ultHit(world: World, def: UltDef, e: Enemy, bit: number): void {
  if (!enemyKinds[e.kind]?.boss) {
    damageEnemy(world, e, e.hp)
    return
  }
  if (bit !== 0 && (e.ultMask & bit) !== 0) return
  e.ultMask |= bit
  damageEnemy(world, e, def.bossShare * (e.maxHp > 0 ? e.maxHp : e.hp))
}

/** Nearest zombie no shot in flight is going for; if all are taken, the nearest one. */
function pickTarget(world: World, x: number, z: number, range: number): Enemy | null {
  let best: Enemy | null = null
  let bestD = range * range
  let taken: Enemy | null = null
  let takenD = bestD
  for (const e of world.enemies) {
    if (!e.active) continue
    const d = (e.x - x) ** 2 + (e.z - z) ** 2
    if (d < bestD && !isTargeted(world, e.spawnId)) {
      bestD = d
      best = e
    } else if (d < takenD) {
      takenD = d
      taken = e
    }
  }
  return best ?? taken
}

function isTargeted(world: World, id: number): boolean {
  for (const s of world.ultShots) if (s.active && s.targetId === id) return true
  return false
}

function findEnemy(world: World, id: number): Enemy | null {
  for (const e of world.enemies) if (e.active && e.spawnId === id) return e
  return null
}

function shotsFlying(world: World): boolean {
  for (const s of world.ultShots) if (s.active) return true
  return world.ultBomb.active
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(v, max))
}
