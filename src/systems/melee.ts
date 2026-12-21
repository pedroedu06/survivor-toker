import type { Enemy, World } from '../core/world'
import { BOSS_KNOCKBACK_MUL, enemyKinds } from '../data/enemies'
import {
  BLEED_TIME,
  FURY_COOLDOWN,
  FURY_RADIUS,
  FURY_SLASH_STEPS,
  FURY_SLASHES,
  LIFE_STEAL_HP,
  LINE_STRIKE_REACH,
  QUAKE_RADIUS,
  RAIL_BURN_SHARE,
  RAIL_BURN_TIME,
  SHOCK_ARCS,
  SHOCK_RANGE,
  SHOCK_STUN,
  SLAM_RADIUS,
  SLAM_STUN,
  STAB_EXTRA,
  STAB_HALF_WIDTH,
  STAB_REACH,
  WAVE_FIRE_TIME,
  WAVE_HALF_WIDTH,
  WAVE_REACH,
} from '../data/weaponMods'
import type { WeaponDef } from '../data/weapons'
import { ignite } from './burn'
import { chainArc, damageEnemy, stunEnemy } from './collision'
import { enemyRadius, maxEnemyRadius } from './enemies'
import { summonGhost } from './ghosts'
import { effectiveDamage } from './weaponStats'

const DEG = Math.PI / 180

/**
 * Melee swings (knife, katana, axe). A swing starts in `updateWeapons` (direction saved,
 * `swingTimer = hitDelay`); when the timer runs out, every zombie inside the arc in front of
 * the player takes the hit. Survivors get a knockback (half on armored zombies) and are
 * stunned while it lasts (see systems/enemies.ts). Expects `world.enemyHash` up to date.
 */
export function updateMelee(world: World, dt: number, special = false): void {
  updateFury(world, dt, special)
  const p = world.player
  if (p.swingTimer <= 0) return
  p.swingTimer -= dt
  if (p.swingTimer > 0) return
  p.swingTimer = 0
  const w = world.weapon
  if (w.kind !== 'melee') return // weapon swapped mid-swing: nothing to hit with

  const sp = w.special
  let damage = effectiveDamage(world)
  // Critical (knife mod): one roll per swing (seeded RNG).
  if (sp && sp.critChance > 0 && world.rng.next() < sp.critChance) damage *= sp.critMul
  const shock = sp !== undefined && sp.shockChance > 0 && world.rng.next() < sp.shockChance
  const stab = sp !== undefined && sp.stabChance > 0 && world.rng.next() < sp.stabChance
  const maxReach = w.meleeRange + maxEnemyRadius(world)
  const cosHalf = Math.cos((Math.min(360, w.meleeArcDeg) / 2) * DEG)
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, maxReach, buf)
  let first: Enemy | null = null
  let hits = 0
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const dx = e.x - p.x
    const dz = e.z - p.z
    const reach = w.meleeRange + enemyRadius(world, e)
    if (!insideArc(dx, dz, p.swingX, p.swingZ, reach, cosHalf)) continue
    if (!first) first = e
    hits++
    meleeHit(world, w, e, damage, dx, dz)
  }
  // Piercing stab / thousand cuts: the blade also goes through the line in front.
  if (sp?.lineStrike) {
    hits += lineHits(
      world,
      w,
      damage,
      w.meleeRange + LINE_STRIKE_REACH,
      STAB_HALF_WIDTH,
      99,
      cosHalf,
    )
  } else if (stab) {
    hits += lineHits(
      world,
      w,
      damage,
      w.meleeRange + STAB_REACH,
      STAB_HALF_WIDTH,
      STAB_EXTRA,
      cosHalf,
    )
  }
  // Shock (cutlass mod): lightning from the first zombie hit to the nearest ones.
  if (shock && first) {
    stunEnemy(first, SHOCK_STUN)
    chainArc(world, first, damage, SHOCK_ARCS, SHOCK_RANGE, true)
  }
  if (hits > 0) p.swingHits++
  // Fire wave (katana): every Nth swing, a line of fire forward.
  if (sp && sp.waveEvery > 0 && p.swingHits > 0 && hits > 0 && p.swingHits % sp.waveEvery === 0) {
    fireWave(world, w, damage)
  }
  // Ground slam / earthquake (axe): every Nth hit (every swing = earthquake) stuns the area.
  if (sp && sp.slamEvery > 0 && hits > 0 && p.swingHits % sp.slamEvery === 0) {
    slam(world, damage, sp.slamEvery === 1 ? QUAKE_RADIUS : SLAM_RADIUS)
  }

  writeSlash(world, p.swingX, p.swingZ, w.meleeRange, w.meleeArcDeg)
}

/** One zombie hit by a swing: damage and every melee mod on it, then the push. */
function meleeHit(
  world: World,
  w: WeaponDef,
  e: Enemy,
  base: number,
  dx: number,
  dz: number,
): void {
  const p = world.player
  const sp = w.special
  const kind = enemyKinds[e.kind]
  let damage = base
  if (sp && sp.armorDamageMul > 0 && kind?.armored) damage *= sp.armorDamageMul
  damageEnemy(world, e, damage)
  if (sp) {
    // Execution (axe): a non-boss zombie left below the threshold dies.
    if (e.active && sp.executeBelow > 0 && !kind?.boss) {
      if (e.hp < sp.executeBelow * (e.maxHp > 0 ? e.maxHp : e.hp)) damageEnemy(world, e, e.hp)
    }
    // Ghost crew: one roll per kill (seeded RNG); the ghost shows up where the zombie fell.
    if (!e.active && sp.crewChance > 0 && world.rng.next() < sp.crewChance) {
      summonGhost(world, e.x, e.z, base)
    }
    if (!e.active && sp.healOnKill > 0) heal(world, sp.healOnKill)
    if (sp.lifeStealChance > 0 && world.rng.next() < sp.lifeStealChance) heal(world, LIFE_STEAL_HP)
    if (e.active && sp.bleedShare > 0) {
      e.bleedTimer = BLEED_TIME
      e.bleedShare = Math.max(e.bleedShare, sp.bleedShare)
    }
    if (e.active && sp.burnTime > 0) {
      ignite(e, sp.burnTime, sp.burnShare, sp.burnSpread, damage * sp.burnBlastMul)
    }
  }
  if (!e.active) return
  // Push it straight away from the player.
  const d = Math.hypot(dx, dz)
  const nx = d > 1e-6 ? dx / d : p.swingX
  const nz = d > 1e-6 ? dz / d : p.swingZ
  const kbMul = kind?.boss ? BOSS_KNOCKBACK_MUL : kind?.armored ? 0.5 : 1
  const push = w.knockback * kbMul
  e.kbX = nx * push
  e.kbZ = nz * push
}

/**
 * Hits up to `max` zombies on the line in front (length `reach`, half width `half`) that the
 * arc did not already hit (piercing stab, thousand cuts). Returns how many it hit.
 */
function lineHits(
  world: World,
  w: WeaponDef,
  damage: number,
  reach: number,
  half: number,
  max: number,
  cosHalf: number,
): number {
  const p = world.player
  const buf = world.blastBuffer
  const n = world.enemyHash.query(p.x, p.z, reach + maxEnemyRadius(world), buf)
  let hit = 0
  for (let k = 0; k < n && hit < max; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const dx = e.x - p.x
    const dz = e.z - p.z
    const r = enemyRadius(world, e)
    if (insideArc(dx, dz, p.swingX, p.swingZ, w.meleeRange + r, cosHalf)) continue
    const along = dx * p.swingX + dz * p.swingZ
    if (along < 0 || along > reach + r) continue
    const side = Math.abs(dx * p.swingZ - dz * p.swingX)
    if (side > half + r) continue
    meleeHit(world, w, e, damage, dx, dz)
    hit++
  }
  return hit
}

/** Katana fire wave: damages and sets on fire the line in front; its fire stays a moment. */
function fireWave(world: World, w: WeaponDef, damage: number): void {
  const p = world.player
  const sp = w.special
  const buf = world.blastBuffer
  const reach = WAVE_REACH
  const n = world.enemyHash.query(p.x, p.z, reach + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const dx = e.x - p.x
    const dz = e.z - p.z
    const r = enemyRadius(world, e)
    const along = dx * p.swingX + dz * p.swingZ
    if (along < 0 || along > reach + r) continue
    if (Math.abs(dx * p.swingZ - dz * p.swingX) > WAVE_HALF_WIDTH + r) continue
    damageEnemy(world, e, damage)
    if (e.active) {
      ignite(
        e,
        sp?.burnTime || RAIL_BURN_TIME,
        sp?.burnShare || RAIL_BURN_SHARE,
        sp?.burnSpread ?? false,
        damage * (sp?.burnBlastMul ?? 0),
      )
    }
  }
  const t = world.trails[world.trailCursor]
  if (t) {
    t.x0 = p.x + p.swingX * 0.6
    t.z0 = p.z + p.swingZ * 0.6
    t.x1 = p.x + p.swingX * reach
    t.z1 = p.z + p.swingZ * reach
    t.timer = WAVE_FIRE_TIME
  }
  world.trailCursor = (world.trailCursor + 1) % world.trails.length
}

/** Axe ground slam / earthquake: damages and stuns every zombie around (shockwave ring). */
function slam(world: World, damage: number, radius: number): void {
  const p = world.player
  const buf = world.blastBuffer
  const n = world.enemyHash.query(p.x, p.z, radius + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = radius + enemyRadius(world, e)
    const dx = e.x - p.x
    const dz = e.z - p.z
    if (dx * dx + dz * dz > reach * reach) continue
    damageEnemy(world, e, damage * 0.5)
    stunEnemy(e, SLAM_STUN)
  }
  const b = world.blasts[world.blastCursor]
  if (b) {
    b.x = p.x
    b.z = p.z
    b.radius = radius
    b.tick = world.tick
  }
  world.blastCursor = (world.blastCursor + 1) % world.blasts.length
}

/**
 * Pirate's fury (cutlass mod, the special button): `FURY_SLASHES` fast 360-degree slashes, each
 * killing every non-boss zombie within `FURY_RADIUS` (armored too; bosses are not affected).
 * Then `FURY_COOLDOWN` s before it works again. Only with the fury cutlass in hand.
 */
export function updateFury(world: World, dt: number, press: boolean): void {
  const p = world.player
  if (p.furyCooldown > 0) p.furyCooldown = Math.max(0, p.furyCooldown - dt)
  const w = world.weapon
  if (press && canFury(world)) {
    p.furyLeft = FURY_SLASHES
    p.furySteps = 0
    p.furyCooldown = FURY_COOLDOWN
  }
  if (p.furyLeft <= 0) return
  if (w.kind !== 'melee' || !w.special?.fury) {
    p.furyLeft = 0 // weapon swapped mid-fury
    return
  }
  if (p.furySteps > 0) {
    p.furySteps--
    return
  }
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, FURY_RADIUS + maxEnemyRadius(world), buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active || enemyKinds[e.kind]?.boss) continue
    const reach = FURY_RADIUS + enemyRadius(world, e)
    const dx = e.x - p.x
    const dz = e.z - p.z
    if (dx * dx + dz * dz <= reach * reach) damageEnemy(world, e, e.hp)
  }
  // Each slash turns a third of a circle (render: trail + a fresh swing animation).
  const a = ((FURY_SLASHES - p.furyLeft) * 2 * Math.PI) / FURY_SLASHES
  const fx = p.facingX * Math.cos(a) - p.facingZ * Math.sin(a)
  const fz = p.facingX * Math.sin(a) + p.facingZ * Math.cos(a)
  writeSlash(world, fx, fz, FURY_RADIUS, 360)
  p.shots++
  p.furyLeft--
  p.furySteps = p.furyLeft > 0 ? FURY_SLASH_STEPS : 0
}

/** The fury button works: fury cutlass in hand, cooldown over, none running, round going. */
export function canFury(world: World): boolean {
  const p = world.player
  const w = world.weapon
  return (
    w.kind === 'melee' &&
    w.special?.fury === true &&
    p.furyCooldown <= 0 &&
    p.furyLeft <= 0 &&
    p.swapTimer <= 0 &&
    !p.ultActive &&
    !p.hidden &&
    world.round.phase === 'active'
  )
}

function heal(world: World, hp: number): void {
  const p = world.player
  p.hp = Math.min(world.playerDef.maxHp, p.hp + hp)
}

function writeSlash(world: World, dirX: number, dirZ: number, range: number, arcDeg: number): void {
  const p = world.player
  const s = world.slashes[world.slashCursor]
  if (s) {
    s.x = p.x
    s.z = p.z
    s.dirX = dirX
    s.dirZ = dirZ
    s.range = range
    s.arcDeg = arcDeg
    s.tick = world.tick
  }
  world.slashCursor = (world.slashCursor + 1) % world.slashes.length
}

/** True if any live zombie is inside the melee arc in the facing direction (auto-fire check). */
export function zombieInReach(world: World, w: WeaponDef): boolean {
  const p = world.player
  const maxReach = w.meleeRange + maxEnemyRadius(world)
  const cosHalf = Math.cos((w.meleeArcDeg / 2) * DEG)
  const buf = world.queryBuffer
  const n = world.enemyHash.query(p.x, p.z, maxReach, buf)
  for (let k = 0; k < n; k++) {
    const e = world.enemies[buf[k] ?? -1]
    if (!e?.active) continue
    const reach = w.meleeRange + enemyRadius(world, e)
    if (insideArc(e.x - p.x, e.z - p.z, p.facingX, p.facingZ, reach, cosHalf)) return true
  }
  return false
}

/**
 * (dx, dz) from the player is within `reach` and within the arc around (dirX, dirZ).
 * Zombies overlapping the player always count (no blind spot right at the feet).
 */
function insideArc(
  dx: number,
  dz: number,
  dirX: number,
  dirZ: number,
  reach: number,
  cosHalf: number,
): boolean {
  const d2 = dx * dx + dz * dz
  if (d2 > reach * reach) return false
  const d = Math.sqrt(d2)
  if (d < 0.5) return true
  return (dx * dirX + dz * dirZ) / d >= cosHalf
}
