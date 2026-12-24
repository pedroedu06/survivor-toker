import type { World } from '../core/world'
import type { Rarity } from '../data/box'
import {
  AKIMBO_GAP,
  FRENZY_TIME,
  RAIL_TRAIL_MAX,
  RAIL_TRAIL_TIME,
  STORM_TIME,
} from '../data/weaponMods'
import { SWAP_TIME, slotOf, type WeaponDef, weaponIndex } from '../data/weapons'
import { zombieInReach } from './melee'
import {
  effectiveBlastDamage,
  effectiveDamage,
  effectiveFireRate,
  effectivePierce,
  effectivePierceArmor,
} from './weaponStats'

const DEG = Math.PI / 180

/**
 * Fire with a magazine: shoots in the facing direction whenever the cooldown is ready, while a
 * round is active and there are rounds in the magazine, and either auto-fire is on or the
 * trigger is held (`fire`). `toggleAuto` switches auto-fire. Reloading is manual (the
 * `reload` command: R on PC, a button on mobile) and always fills the magazine (infinite reserve).
 * Quiet while the player is hidden (shooting would give them away) and between rounds.
 * Melee weapons (knife, katana, axe) swing instead: no ammo, no reload; with AUTO they only
 * swing when a zombie is in reach (the hit itself is in systems/melee.ts).
 * Nothing fires or switches while an ult runs or is being aimed (systems/ult.ts).
 * `switchTo` (loadout slot, -1 = none) switches weapons: see `switchSlot`.
 */
export function updateWeapons(
  world: World,
  dt: number,
  reload = false,
  fire = false,
  toggleAuto = false,
  switchTo = -1,
): void {
  const p = world.player
  if (switchTo >= 0 && !p.ultActive && !p.ultAiming) switchSlot(world, switchTo)
  const w = world.weapon

  if (toggleAuto) p.autoFire = !p.autoFire
  updateSmgMods(world, dt)
  if (p.swapTimer > 0) {
    p.swapTimer -= dt
    if (p.swapTimer < 0) p.swapTimer = 0
  }
  if (world.debugAmmo) {
    p.reloadTimer = 0
    p.ammo = w.magSize
  }
  if (reload && !p.ultAiming) startReload(world)
  if (p.reloadTimer > 0) {
    p.reloadTimer -= dt
    if (p.reloadTimer <= 0) {
      p.reloadTimer = 0
      p.ammo = w.magSize
    }
  }

  if (p.fireCooldown > 0) p.fireCooldown -= dt
  const isMelee = w.kind === 'melee'
  const canFire =
    world.round.phase === 'active' &&
    world.round.number > 0 &&
    !p.hidden &&
    !p.ultActive &&
    !p.ultAiming &&
    p.reloadTimer === 0 &&
    p.swapTimer === 0 &&
    (isMelee || p.ammo > 0) &&
    (fire || (p.autoFire && (!isMelee || zombieInReach(world, w))))
  if (!canFire) {
    // No stored-up shots: the next one waits for a fresh cooldown at most.
    if (p.fireCooldown < 0) p.fireCooldown = 0
    return
  }
  if (p.fireCooldown > 0) return

  // Keep the remainder so the fire rate does not drift with the step size.
  const rate = effectiveFireRate(world) * (1 + p.frenzy)
  p.fireCooldown += 1 / rate
  if (p.fireCooldown < 0) p.fireCooldown = 0
  p.shots++

  if (isMelee) {
    // Swing: it hits after `hitDelay` (faster with the fire rate upgrade), in this direction.
    p.swingTimer = w.hitDelay * (w.fireRate / rate)
    p.swingX = p.facingX
    p.swingZ = p.facingZ
    return
  }
  // Bullet storm: while it lasts, shots cost no ammo.
  if (p.stormTimer <= 0 && !world.debugAmmo) p.ammo--

  const baseAngle = Math.atan2(p.facingZ, p.facingX)
  let damage = effectiveDamage(world)
  const pierce = effectivePierce(world)
  const pierceArmor = effectivePierceArmor(world)
  let blastDamage = effectiveBlastDamage(world)
  let blastRadius = w.blastRadius
  const sp = w.special
  let shock = false
  let crit = false
  if (sp) {
    // Shock rounds: one roll per shot (seeded RNG).
    if (sp.shockChance > 0 && world.rng.next() < sp.shockChance) shock = true
    // Critical mod: one roll per shot (seeded RNG, so replays agree).
    if (sp.critChance > 0 && world.rng.next() < sp.critChance) {
      damage *= sp.critMul
      crit = true
    }
    // Overload mod: every Nth shot of the run explodes on hit.
    if (sp.explosiveEvery > 0 && p.shots % sp.explosiveEvery === 0) {
      blastRadius = Math.max(blastRadius, sp.explosiveRadius)
      blastDamage = Math.max(blastDamage, damage * sp.explosiveDamageMul)
    }
  }
  const index = weaponIndex(w.id)
  // Spawn along the aim (not the pellet direction) so the fan opens from the muzzle.
  const fan = w.pellets > 1 ? (w.pelletFanDeg * DEG) / (w.pellets - 1) : 0
  const akimbo = sp?.akimbo === true
  for (let k = 0; k < w.pellets; k++) {
    const spread = w.spreadDeg > 0 ? world.rng.range(-w.spreadDeg, w.spreadDeg) * DEG : 0
    // Akimbo: the bullets leave side by side (one per pistol), same direction.
    const side = akimbo ? (k - (w.pellets - 1) / 2) * AKIMBO_GAP : 0
    const angle = baseAngle + (akimbo ? 0 : (k - (w.pellets - 1) / 2) * fan) + spread
    const slot = fireProjectile(
      world,
      w,
      p.x + p.facingX * w.spawnOffset - p.facingZ * side,
      p.z + p.facingZ * w.spawnOffset + p.facingX * side,
      Math.cos(angle),
      Math.sin(angle),
      damage,
      blastDamage,
      pierce,
      pierceArmor,
      index,
      blastRadius,
    )
    const pr = world.projectiles[slot]
    if (pr) {
      pr.shock = shock
      pr.crit = crit
    }
  }
  // Railgun: the shot leaves a burning trail along its whole path.
  if (sp?.railTrail) {
    const x0 = p.x + p.facingX * w.spawnOffset
    const z0 = p.z + p.facingZ * w.spawnOffset
    const len = Math.min(RAIL_TRAIL_MAX, w.projectileSpeed * w.projectileLifetime)
    const t = world.trails[world.trailCursor]
    if (t) {
      t.x0 = x0
      t.z0 = z0
      t.x1 = x0 + p.facingX * len
      t.z1 = z0 + p.facingZ * len
      t.timer = RAIL_TRAIL_TIME
    }
    world.trailCursor = (world.trailCursor + 1) % world.trails.length
  }
}

/**
 * SMG mods that follow kills: Frenzy (each kill of the run adds fire rate, lost after
 * `FRENZY_TIME` s without one) and Bullet storm (every `stormEvery` kills, `STORM_TIME` s
 * without spending ammo). Kills count while the modded weapon is in hand.
 */
function updateSmgMods(world: World, dt: number): void {
  const p = world.player
  const sp = world.weapon.special
  const newKills = world.kills - p.frenzyKills
  p.frenzyKills = world.kills
  if (p.stormTimer > 0) p.stormTimer = Math.max(0, p.stormTimer - dt)
  if (!sp) {
    p.frenzy = 0
    return
  }
  if (sp.frenzyPerKill > 0 && newKills > 0) {
    p.frenzy = Math.min(sp.frenzyMax, p.frenzy + sp.frenzyPerKill * newKills)
    p.frenzyTimer = FRENZY_TIME
  } else if (p.frenzyTimer > 0) {
    p.frenzyTimer -= dt
    if (p.frenzyTimer <= 0) {
      p.frenzyTimer = 0
      p.frenzy = 0
    }
  }
  if (sp.frenzyPerKill <= 0) p.frenzy = 0
  if (sp.stormEvery > 0 && newKills > 0) {
    p.stormKills += newKills
    if (p.stormKills >= sp.stormEvery) {
      p.stormKills -= sp.stormEvery
      p.stormTimer = STORM_TIME
    }
  }
}

/**
 * The magazine is empty and a reload can start now. Automatic reload (user 2026-12-24) sends the
 * same `reload` command as the button when this is true (`game.ts`), so runs replay exactly.
 */
export function needsReload(world: World): boolean {
  const p = world.player
  return (
    world.weapon.kind !== 'melee' &&
    p.ammo <= 0 &&
    p.reloadTimer <= 0 &&
    p.swapTimer <= 0 &&
    !p.ultAiming &&
    !world.debugAmmo
  )
}

/** Starts a reload if the magazine is not full and none is in progress. */
export function startReload(world: World): boolean {
  const p = world.player
  if (p.reloadTimer > 0 || p.swapTimer > 0 || p.ammo >= world.weapon.magSize) return false
  p.reloadTimer = world.weapon.reloadTime
  return true
}

/**
 * Switches to another loadout slot (weapon bar, keys 1-3). The holstered weapon keeps its
 * magazine; a reload or swing in progress is cancelled; no firing for `SWAP_TIME`.
 */
export function switchSlot(world: World, slot: number): boolean {
  const p = world.player
  const def = world.loadout[slot]
  if (!def || slot === p.slot) return false
  p.slotAmmo[p.slot] = p.ammo
  p.slot = slot
  world.weapon = def
  p.ammo = p.slotAmmo[slot] ?? def.magSize
  p.reloadTimer = 0
  p.swingTimer = 0
  p.fireCooldown = 0
  p.swapTimer = SWAP_TIME
  return true
}

/**
 * Puts a weapon in its loadout slot with a full magazine and equips it at once
 * (Mystery Box, dev panel; lobby later). `rarity` only colors it in the HUD for now.
 */
export function equipWeapon(world: World, def: WeaponDef, rarity: Rarity = 'common'): void {
  const p = world.player
  const slot = slotOf(def)
  p.slotAmmo[p.slot] = p.ammo
  world.loadout[slot] = def
  world.slotRarity[slot] = rarity
  p.slotAmmo[slot] = def.magSize
  p.slot = slot
  world.weapon = def
  p.ammo = def.magSize
  p.reloadTimer = 0
  p.fireCooldown = 0
  p.swingTimer = 0
  p.swapTimer = 0
}

/**
 * Puts one projectile of weapon `w` in flight from (x, z) along (dx, dz). Shared by the player
 * and the dev ally bots. Returns its pool slot; pool full: the pellet is skipped (-1).
 */
export function fireProjectile(
  world: World,
  w: WeaponDef,
  x: number,
  z: number,
  dx: number,
  dz: number,
  damage: number,
  blastDamage: number,
  pierce: number,
  pierceArmor: boolean,
  index: number,
  blastRadius = w.blastRadius,
): number {
  const slot = findFreeProjectile(world)
  if (slot < 0) return -1 // Pool full: skip this pellet.
  const proj = world.projectiles[slot]
  if (!proj) return -1
  proj.active = true
  proj.x = proj.prevX = x
  proj.z = proj.prevZ = z
  proj.vx = dx * w.projectileSpeed
  proj.vz = dz * w.projectileSpeed
  proj.life = w.projectileLifetime
  proj.damage = damage
  proj.radius = w.projectileRadius
  proj.pierceLeft = pierce
  proj.pierceArmor = pierceArmor
  proj.blastRadius = blastRadius
  proj.blastDamage = blastDamage
  proj.markPerHit = w.special?.markPerHit ?? 0
  proj.markMax = w.special?.markMax ?? 0
  proj.knockback = w.kind === 'gun' ? w.knockback : 0
  proj.burnTime = w.special?.burnTime ?? 0
  proj.burnShare = w.special?.burnShare ?? 0
  proj.burnSpread = w.special?.burnSpread ?? false
  proj.burnBlast = damage * (w.special?.burnBlastMul ?? 0)
  proj.bounceLeft = w.special?.ricochet ?? 0
  proj.hpShare = w.special?.hpShare ?? 0
  proj.crit = false
  proj.critChain = w.special?.critChain ?? 0
  proj.executeBelow = w.special?.executeBelow ?? 0
  proj.killBlast = damage * (w.special?.killBlastMul ?? 0)
  proj.shock = false
  proj.weapon = index
  proj.hit0 = proj.hit1 = proj.hit2 = proj.hit3 = 0
  world.activeProjectiles++
  return slot
}

function findFreeProjectile(world: World): number {
  const pool = world.projectiles
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i]?.active) return i
  }
  return -1
}
