import { describe, expect, test } from 'bun:test'
import { FIXED_DT } from '../core/loop'
import { createWorld, type Projectile, type World } from '../core/world'
import { KIND_KNIGHT } from '../data/enemies'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { updateProjectiles } from './projectiles'

function setup(): World {
  const world = createWorld()
  addZombie(world, 5, 0)
  return world
}

function addZombie(world: World, x: number, z: number, kind = 0, hp = world.enemyDef.hp) {
  const e = world.enemies.find((e) => !e.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = x
  e.z = z
  e.hp = hp
  e.kind = kind
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

function shootAt(world: World, x: number, z: number, extra: Partial<Projectile> = {}) {
  const p = world.projectiles.find((p) => !p.active)
  if (!p) throw new Error('pool full')
  p.active = true
  p.x = x
  p.z = z
  p.life = 1
  p.damage = world.weapon.damage
  p.radius = 0.12
  Object.assign(p, extra)
  world.activeProjectiles++
  return p
}

/** Flies a projectile along +x through the zombies, colliding every step. */
function fly(world: World, steps: number) {
  for (let i = 0; i < steps; i++) {
    updateProjectiles(world, FIXED_DT)
    updateCollision(world)
  }
}

describe('updateCollision', () => {
  test('a hit deals damage and consumes the projectile', () => {
    const world = setup()
    const p = shootAt(world, 5.1, 0)
    updateCollision(world)
    expect(p.active).toBe(false)
    expect(world.activeProjectiles).toBe(0)
    expect(world.enemies[0]?.hp).toBe(world.enemyDef.hp - world.weapon.damage)
  })

  test('hp hits kill the zombie and count a kill', () => {
    const world = setup()
    for (let i = 0; i < world.enemyDef.hp; i++) {
      shootAt(world, 5, 0)
      updateCollision(world)
    }
    expect(world.enemies[0]?.active).toBe(false)
    expect(world.activeEnemies).toBe(0)
    expect(world.kills).toBe(1)
  })

  test('a miss does nothing', () => {
    const world = setup()
    const p = shootAt(world, 7, 0)
    updateCollision(world)
    expect(p.active).toBe(true)
    expect(world.enemies[0]?.hp).toBe(world.enemyDef.hp)
  })

  test('one projectile hits only one zombie', () => {
    const world = setup()
    addZombie(world, 5, 0.2)
    shootAt(world, 5, 0.1)
    updateCollision(world)
    const damaged = world.enemies.filter((e) => e.active && e.hp < world.enemyDef.hp)
    expect(damaged.length).toBe(1)
  })

  test('a piercing shot goes through 2 zombies and stops in the 3rd', () => {
    const world = createWorld()
    const line = [3, 5, 7, 9].map((x) => addZombie(world, x, 0, 0, 100))
    const p = shootAt(world, 1, 0, { vx: 45, damage: 5, pierceLeft: 2 })
    fly(world, 30)
    expect(line.map((e) => e.hp)).toEqual([95, 95, 95, 100])
    expect(p.active).toBe(false)
  })

  test('a pierced zombie is never hit twice by the same shot', () => {
    const world = createWorld()
    const e = addZombie(world, 3, 0, 0, 100)
    shootAt(world, 1, 0, { vx: 6, damage: 5, pierceLeft: 3 }) // slow: overlaps for many steps
    fly(world, 60)
    expect(e.hp).toBe(95)
  })

  test('armor (knight) stops a piercing shot unless it pierces armor', () => {
    const world = createWorld()
    const knight = addZombie(world, 3, 0, KIND_KNIGHT, 100)
    const behind = addZombie(world, 5, 0, 0, 100)
    shootAt(world, 1, 0, { vx: 45, damage: 5, pierceLeft: 2 })
    fly(world, 20)
    expect(knight.hp).toBe(95)
    expect(behind.hp).toBe(100)

    shootAt(world, 1, 0, { vx: 45, damage: 5, pierceLeft: 2, pierceArmor: true })
    fly(world, 20)
    expect(knight.hp).toBe(90)
    expect(behind.hp).toBe(95)
  })

  test('an explosive pellet also hurts the zombies around the hit', () => {
    const world = createWorld()
    const target = addZombie(world, 5, 0, 0, 10)
    const near = addZombie(world, 5.6, 0.8, 0, 10)
    const far = addZombie(world, 9, 0, 0, 10)
    const p = shootAt(world, 4.6, 0, { damage: 1.5, blastRadius: 1.2, blastDamage: 1 })
    updateCollision(world)
    expect(p.active).toBe(false)
    expect(target.hp).toBeCloseTo(8.5)
    expect(near.hp).toBeCloseTo(9)
    expect(far.hp).toBe(10)
    expect(world.blasts.some((b) => b.tick === world.tick)).toBe(true)
  })
})
