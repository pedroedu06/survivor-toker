import { describe, expect, test } from 'bun:test'
import { FIXED_DT } from '../core/loop'
import { createWorld, resetWorld, type World, type WorldOptions } from '../core/world'
import {
  assaultRifle,
  defaultLoadout,
  katana,
  knife,
  pistol,
  SLOT_MELEE,
  SLOT_PRIMARY,
  SLOT_SECONDARY,
  SWAP_TIME,
  shotgun,
  sniper,
} from '../data/weapons'
import { applyDevCommands } from './dev'
import { needsReload, updateWeapons } from './weapons'

/** A world in an active round (the gun only fires then), with the rifle unless told otherwise. */
function armed(options: WorldOptions = {}): World {
  const world = createWorld({ weapon: assaultRifle, ...options })
  world.round.number = 1
  return world
}

const shotsFired = (world: World, steps: number, reload = false) => {
  const before = world.player.shots
  for (let i = 0; i < steps; i++) updateWeapons(world, FIXED_DT, reload && i === 0)
  return world.player.shots - before
}

describe('updateWeapons', () => {
  test('fires about fireRate shots per second', () => {
    const world = armed()
    // First shot is immediate, then one every 1/fireRate.
    expect(shotsFired(world, 60)).toBe(assaultRifle.fireRate)
    expect(world.activeProjectiles).toBe(assaultRifle.fireRate)
  })

  test('shoots in the facing direction from the spawn offset', () => {
    const world = armed({ weapon: sniper }) // no spread
    world.player.facingX = 1
    world.player.facingZ = 0
    updateWeapons(world, FIXED_DT)
    const shot = world.projectiles.find((p) => p.active)
    expect(shot?.x).toBeCloseTo(sniper.spawnOffset)
    expect(shot?.z).toBeCloseTo(0)
    expect(shot?.vx).toBeCloseTo(sniper.projectileSpeed)
    expect(shot?.vz).toBeCloseTo(0)
    expect(shot?.pierceLeft).toBe(sniper.pierce)
  })

  test('skips shots when the pool is full instead of growing', () => {
    const world = armed({ arena: { halfSize: 30, maxProjectiles: 2, maxEnemies: 8 } })
    for (let i = 0; i < 600; i++) updateWeapons(world, FIXED_DT)
    expect(world.projectiles.length).toBe(2)
    expect(world.activeProjectiles).toBe(2)
  })

  test('each shot uses a round; an empty magazine stops firing (no auto reload)', () => {
    const world = armed()
    expect(world.player.ammo).toBe(31)
    shotsFired(world, 60 * 10)
    expect(world.player.ammo).toBe(0)
    expect(world.player.shots).toBe(31)
    expect(shotsFired(world, 60)).toBe(0)
  })

  test('reload takes reloadTime, blocks firing, then fills the magazine', () => {
    const world = armed()
    shotsFired(world, 60 * 10)
    updateWeapons(world, FIXED_DT, true)
    expect(world.player.reloadTimer).toBeGreaterThan(0)
    const during = Math.floor(assaultRifle.reloadTime / FIXED_DT) - 2
    expect(shotsFired(world, during)).toBe(0)
    expect(world.player.ammo).toBe(0)
    for (let i = 0; i < 4; i++) updateWeapons(world, FIXED_DT)
    expect(world.player.reloadTimer).toBe(0)
    // Full again (it may already have fired the first shot of the new magazine).
    expect(world.player.ammo).toBeGreaterThanOrEqual(30)
  })

  test('needsReload: only with an empty magazine, once, and never while it cannot start', () => {
    const world = armed()
    const p = world.player
    p.ammo = 14
    expect(needsReload(world)).toBe(false)
    p.ammo = 0
    expect(needsReload(world)).toBe(true)
    p.ultAiming = true
    expect(needsReload(world)).toBe(false)
    p.ultAiming = false
    p.swapTimer = 0.1
    expect(needsReload(world)).toBe(false)
    p.swapTimer = 0
    updateWeapons(world, FIXED_DT, needsReload(world))
    expect(p.reloadTimer).toBeGreaterThan(0)
    expect(needsReload(world)).toBe(false)
    world.weapon = knife
    p.reloadTimer = 0
    expect(needsReload(world)).toBe(false)
  })

  test('automatic reload keeps the gun shooting, one magazine after the other', () => {
    const world = armed()
    let reloads = 0
    for (let i = 0; i < 60 * 20; i++) {
      const reload = needsReload(world)
      if (reload) reloads++
      updateWeapons(world, FIXED_DT, reload)
    }
    expect(reloads).toBeGreaterThan(1)
    expect(world.player.shots).toBeGreaterThan(assaultRifle.magSize * 2)
  })

  test('reload is ignored with a full magazine', () => {
    const world = armed()
    world.round.phase = 'intermission'
    updateWeapons(world, FIXED_DT, true)
    expect(world.player.reloadTimer).toBe(0)
  })

  test('does not fire between rounds (ammo is kept)', () => {
    const world = armed()
    world.round.phase = 'intermission'
    expect(shotsFired(world, 120)).toBe(0)
    expect(world.player.ammo).toBe(assaultRifle.magSize)
  })

  test('the shotgun fires 3 explosive pellets in a fan per shot', () => {
    const world = armed({ weapon: shotgun })
    updateWeapons(world, FIXED_DT)
    const pellets = world.projectiles.filter((p) => p.active)
    expect(pellets.length).toBe(3)
    expect(world.player.ammo).toBe(4)
    const angles = pellets.map((p) => Math.atan2(p.vz, p.vx)).sort((a, b) => a - b)
    expect((angles[2] ?? 0) - (angles[0] ?? 0)).toBeGreaterThan(0.25)
    for (const p of pellets) expect(p.blastRadius).toBe(shotgun.blastRadius)
  })

  test('spread comes from the seeded RNG: same seed, same shots', () => {
    const run = (seed: number) => {
      const world = armed({ seed })
      shotsFired(world, 60)
      return world.projectiles.filter((p) => p.active).map((p) => p.vx.toFixed(6))
    }
    expect(run(7)).toEqual(run(7))
    expect(run(7)).not.toEqual(run(8))
  })

  test('auto-fire off: fires only while the trigger is held', () => {
    const world = armed()
    expect(world.player.autoFire).toBe(true)
    updateWeapons(world, FIXED_DT, false, false, true) // toggle off (and no trigger)
    expect(world.player.autoFire).toBe(false)
    const before = world.player.shots
    for (let i = 0; i < 60; i++) updateWeapons(world, FIXED_DT)
    expect(world.player.shots).toBe(before)
    for (let i = 0; i < 60; i++) updateWeapons(world, FIXED_DT, false, true)
    expect(world.player.shots - before).toBe(assaultRifle.fireRate)
    updateWeapons(world, FIXED_DT, false, false, true)
    expect(world.player.autoFire).toBe(true)
  })

  test('a new run starts with auto-fire on', () => {
    const world = armed()
    updateWeapons(world, FIXED_DT, false, false, true)
    resetWorld(world)
    expect(world.player.autoFire).toBe(true)
  })

  test('a run starts with the pistol (12 rounds)', () => {
    const world = createWorld()
    expect(world.weapon).toBe(pistol)
    expect(world.player.ammo).toBe(12)
  })

  test('dev weapon:<id> equips it with a full magazine and cancels the reload', () => {
    const world = armed()
    shotsFired(world, 30)
    updateWeapons(world, FIXED_DT, true)
    applyDevCommands(world, 'weapon:sniper')
    expect(world.weapon.id).toBe('sniper')
    expect(world.player.ammo).toBe(sniper.magSize)
    expect(world.player.reloadTimer).toBe(0)
    applyDevCommands(world, 'weapon:banana')
    expect(world.weapon.id).toBe('sniper')
  })
})

describe('loadout and weapon switch', () => {
  const step = (world: World, n: number, switchTo = -1, fire = false) => {
    for (let i = 0; i < n; i++)
      updateWeapons(world, FIXED_DT, false, fire, false, i === 0 ? switchTo : -1)
  }

  test('a run carries [primary, secondary, melee] and starts on the pistol slot', () => {
    const world = createWorld()
    expect(world.loadout.map((w) => w.id)).toEqual(defaultLoadout.map((w) => w.id))
    expect(world.player.slot).toBe(SLOT_SECONDARY)
    expect(world.loadout[world.player.slot]).toBe(pistol)
  })

  test('switching keeps each magazine and blocks firing for SWAP_TIME', () => {
    const world = armed({ weapon: pistol })
    step(world, 30) // auto-fire empties part of the pistol magazine
    const pistolAmmo = world.player.ammo
    expect(pistolAmmo).toBeLessThan(pistol.magSize)

    step(world, 1, SLOT_PRIMARY)
    expect(world.weapon).toBe(assaultRifle)
    expect(world.player.ammo).toBe(assaultRifle.magSize)
    const shots = world.player.shots
    step(world, Math.floor(SWAP_TIME / FIXED_DT) - 2)
    expect(world.player.shots).toBe(shots) // still switching
    step(world, 30)
    expect(world.player.shots).toBeGreaterThan(shots)

    step(world, 1, SLOT_SECONDARY)
    expect(world.weapon).toBe(pistol)
    expect(world.player.ammo).toBe(pistolAmmo) // came back as it was left
  })

  test('switching cancels a reload; the same slot or an empty one does nothing', () => {
    const world = armed({ weapon: pistol })
    step(world, 30)
    updateWeapons(world, FIXED_DT, true)
    expect(world.player.reloadTimer).toBeGreaterThan(0)
    step(world, 1, SLOT_MELEE)
    expect(world.weapon).toBe(knife)
    expect(world.player.reloadTimer).toBe(0)
    expect(world.player.ammo).toBe(0)
    step(world, 1, SLOT_MELEE)
    expect(world.player.swapTimer).toBeLessThan(SWAP_TIME)
    step(world, 1, 7)
    expect(world.weapon).toBe(knife)
  })

  test('dev weapon:<id> replaces the weapon of its slot', () => {
    const world = armed()
    applyDevCommands(world, 'weapon:katana')
    expect(world.loadout[SLOT_MELEE]).toBe(katana)
    expect(world.weapon).toBe(katana)
    applyDevCommands(world, 'weapon:shotgun')
    expect(world.loadout.map((w) => w.id)).toEqual(['shotgun', 'pistol', 'katana'])
  })

  test('resetWorld restores the loadout of the run', () => {
    const world = armed()
    applyDevCommands(world, 'weapon:axe')
    resetWorld(world, 3)
    expect(world.loadout.map((w) => w.id)).toEqual(['assault_rifle', 'pistol', 'knife'])
    expect(world.weapon).toBe(assaultRifle)
  })
})
