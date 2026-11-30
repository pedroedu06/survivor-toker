import { describe, expect, test } from 'bun:test'
import { createInputState } from '../core/input'
import { FIXED_DT } from '../core/loop'
import { stepWorld } from '../core/step'
import { createWorld, type World } from '../core/world'
import { KIND_KNIGHT } from '../data/enemies'
import { axe, katana, knife, type WeaponDef } from '../data/weapons'
import { applyDevCommands } from './dev'
import { rebuildEnemyHash, updateEnemies } from './enemies'
import { updateMelee } from './melee'
import { updateWeapons } from './weapons'

/** Player at the origin facing +x, in an active round, with this melee weapon. */
function arena(weapon: WeaponDef): World {
  const world = createWorld({ weapon })
  world.round.number = 1
  const p = world.player
  p.x = p.z = p.prevX = p.prevZ = 0
  p.facingX = 1
  p.facingZ = 0
  return world
}

function addZombie(world: World, x: number, z: number, hp = 100, kind = 0) {
  const e = world.enemies.find((e) => !e.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = hp
  e.kind = kind
  e.kbX = e.kbZ = 0
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

/** Starts one swing and runs until it lands. */
function swing(world: World, fire = true) {
  updateWeapons(world, FIXED_DT, false, fire)
  for (let i = 0; i < 60 && world.player.swingTimer > 0; i++) updateMelee(world, FIXED_DT)
}

describe('melee', () => {
  test('hits every zombie inside the arc, not behind or out of reach', () => {
    const world = arena(katana)
    const front = addZombie(world, 1.2, 0)
    const side = addZombie(world, 0.9, 1.2) // ~53 deg: inside the 150 deg arc
    const behind = addZombie(world, -1.2, 0)
    const far = addZombie(world, 3.5, 0)
    swing(world)
    expect(front.hp).toBe(100 - katana.damage)
    expect(side.hp).toBe(100 - katana.damage)
    expect(behind.hp).toBe(100)
    expect(far.hp).toBe(100)
  })

  test('the hit lands only after hitDelay', () => {
    const world = arena(axe)
    const e = addZombie(world, 1, 0)
    updateWeapons(world, FIXED_DT, false, true)
    expect(world.player.swingTimer).toBeCloseTo(axe.hitDelay)
    for (let t = 0; t < Math.floor(axe.hitDelay / FIXED_DT) - 1; t++) updateMelee(world, FIXED_DT)
    expect(e.hp).toBe(100)
    for (let t = 0; t < 3; t++) updateMelee(world, FIXED_DT)
    expect(e.hp).toBe(100 - axe.damage)
    expect(world.slashes.some((s) => s.tick === world.tick)).toBe(true)
  })

  test('a kill counts; a survivor is pushed away and stunned (half on a knight)', () => {
    const world = arena(axe)
    const weak = addZombie(world, 1, 0.3, axe.damage)
    const walker = addZombie(world, 1.2, 0)
    const knight = addZombie(world, 1.2, -0.6, 100, KIND_KNIGHT)
    swing(world)
    expect(weak.active).toBe(false)
    expect(world.kills).toBe(1)
    expect(walker.kbX).toBeCloseTo(axe.knockback)
    expect(Math.hypot(knight.kbX, knight.kbZ)).toBeCloseTo(axe.knockback / 2)

    // The player is right there, but stunned zombies slide away instead of chasing.
    const startX = walker.x
    for (let t = 0; t < 10; t++) updateEnemies(world, FIXED_DT)
    expect(walker.x).toBeGreaterThan(startX + 0.4)
    for (let t = 0; t < 120; t++) updateEnemies(world, FIXED_DT)
    expect(walker.kbX).toBe(0)
  })

  test('AUTO swings only with a zombie in reach; manual swings on the trigger', () => {
    const world = arena(knife)
    for (let t = 0; t < 30; t++) updateWeapons(world, FIXED_DT)
    expect(world.player.shots).toBe(0) // nothing in reach: no swinging at the air
    addZombie(world, 1, 0)
    updateWeapons(world, FIXED_DT)
    expect(world.player.shots).toBe(1)

    const manual = arena(knife)
    manual.player.autoFire = false
    addZombie(manual, 1, 0)
    for (let t = 0; t < 30; t++) updateWeapons(manual, FIXED_DT)
    expect(manual.player.shots).toBe(0)
    updateWeapons(manual, FIXED_DT, false, true)
    expect(manual.player.shots).toBe(1)
  })

  test('melee uses no ammo and ignores reload', () => {
    const world = arena(knife)
    addZombie(world, 1, 0)
    for (let t = 0; t < 120; t++) {
      updateWeapons(world, FIXED_DT, t === 5)
      updateMelee(world, FIXED_DT)
    }
    expect(world.player.ammo).toBe(0)
    expect(world.player.reloadTimer).toBe(0)
    expect(world.player.shots).toBeGreaterThan(3)
  })

  test('dev weapon:katana equips it and a run with it is deterministic', () => {
    const run = () => {
      const world = createWorld({ seed: 4 })
      world.debugGod = true
      applyDevCommands(world, 'weapon:katana')
      const input = createInputState()
      for (let t = 0; t < 60 * 40; t++) {
        let best = Number.POSITIVE_INFINITY
        for (const e of world.enemies) {
          if (!e.active) continue
          const d = Math.hypot(e.x - world.player.x, e.z - world.player.z)
          if (d < best) {
            best = d
            input.aimX = e.x - world.player.x
            input.aimZ = e.z - world.player.z
          }
        }
        stepWorld(world, input, FIXED_DT)
      }
      return world
    }
    const a = run()
    expect(a.weapon.id).toBe('katana')
    expect(a.kills).toBeGreaterThan(0)
    expect(a.player.ammo).toBe(0)
    const b = run()
    expect(b.kills).toBe(a.kills)
    expect(b.player.x).toBe(a.player.x)
  })
})
