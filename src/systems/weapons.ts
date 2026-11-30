import type { World } from '../core/world'
import { type WeaponDef, weaponIndex } from '../data/weapons'
import { zombieInReach } from './melee'
import {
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
 */
export function updateWeapons(
  world: World,
  dt: number,
  reload = false,
  fire = false,
  toggleAuto = false,
): void {
  const p = world.player
  const w = world.weapon

  if (toggleAuto) p.autoFire = !p.autoFire
  if (reload) startReload(world)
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
    p.reloadTimer === 0 &&
    (isMelee || p.ammo > 0) &&
    (fire || (p.autoFire && (!isMelee || zombieInReach(world, w))))
  if (!canFire) {
    // No stored-up shots: the next one waits for a fresh cooldown at most.
    if (p.fireCooldown < 0) p.fireCooldown = 0
    return
  }
  if (p.fireCooldown > 0) return

  // Keep the remainder so the fire rate does not drift with the step size.
  const rate = effectiveFireRate(world)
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
  p.ammo--

  const baseAngle = Math.atan2(p.facingZ, p.facingX)
  const damage = effectiveDamage(world)
  const pierce = effectivePierce(world)
  const pierceArmor = effectivePierceArmor(world)
  const index = weaponIndex(w.id)
  const fan = w.pellets > 1 ? (w.pelletFanDeg * DEG) / (w.pellets - 1) : 0
  for (let k = 0; k < w.pellets; k++) {
    const spread = w.spreadDeg > 0 ? world.rng.range(-w.spreadDeg, w.spreadDeg) * DEG : 0
    const angle = baseAngle + (k - (w.pellets - 1) / 2) * fan + spread
    fireProjectile(world, w, Math.cos(angle), Math.sin(angle), damage, pierce, pierceArmor, index)
  }
}

/** Starts a reload if the magazine is not full and none is in progress. */
export function startReload(world: World): boolean {
  const p = world.player
  if (p.reloadTimer > 0 || p.ammo >= world.weapon.magSize) return false
  p.reloadTimer = world.weapon.reloadTime
  return true
}

/** Equips a weapon with a full magazine (dev panel today; Mystery Box / lobby later). */
export function equipWeapon(world: World, def: WeaponDef): void {
  const p = world.player
  world.weapon = def
  p.ammo = def.magSize
  p.reloadTimer = 0
  p.fireCooldown = 0
  p.swingTimer = 0
}

function fireProjectile(
  world: World,
  w: WeaponDef,
  dx: number,
  dz: number,
  damage: number,
  pierce: number,
  pierceArmor: boolean,
  index: number,
): void {
  const slot = findFreeProjectile(world)
  if (slot < 0) return // Pool full: skip this pellet.
  const proj = world.projectiles[slot]
  if (!proj) return
  const p = world.player
  // Spawn along the aim (not the pellet direction) so the fan opens from the muzzle.
  const x = p.x + p.facingX * w.spawnOffset
  const z = p.z + p.facingZ * w.spawnOffset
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
  proj.blastRadius = w.blastRadius
  proj.blastDamage = w.blastDamage
  proj.weapon = index
  proj.hit0 = proj.hit1 = proj.hit2 = proj.hit3 = 0
  world.activeProjectiles++
}

function findFreeProjectile(world: World): number {
  const pool = world.projectiles
  for (let i = 0; i < pool.length; i++) {
    if (!pool[i]?.active) return i
  }
  return -1
}
