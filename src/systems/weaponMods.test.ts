import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import {
  createInputRecorder,
  formatRunText,
  parseRunText,
  quantizeInput,
  runMods,
} from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, resetWorld, setWeaponMods, type World } from '../core/world'
import { KIND_KNIGHT } from '../data/enemies'
import { type ModId, moddedWeapon } from '../data/weaponMods'
import { assaultRifle, SLOT_PRIMARY, weaponById } from '../data/weapons'
import { updateCollision } from './collision'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { switchSlot, updateWeapons } from './weapons'

/** A world holding the M16 (primary slot) with these mods, a round running. */
function rifleWorld(mods: ModId[], seed = 1): World {
  const world = createWorld({ seed, mods: { assault_rifle: mods } })
  switchSlot(world, SLOT_PRIMARY)
  world.player.swapTimer = 0
  startRound(world, 1)
  return world
}

function zombieAt(world: World, x: number, z: number, hp = 1000, kind = 0) {
  const e = world.enemies.find((x) => !x.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = hp
  e.kind = kind
  e.marks = 0
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

/** Fires one shot (cooldown cleared) and returns the projectiles it made. */
function fire(world: World) {
  world.player.fireCooldown = 0
  const before = new Set(world.projectiles.filter((p) => p.active))
  updateWeapons(world, FIXED_DT, false, true)
  return world.projectiles.filter((p) => p.active && !before.has(p))
}

describe('rifle mods: stats', () => {
  test('magazine mods: +30% (extended) or x2 (drum), and the run starts full', () => {
    expect(rifleWorld(['rifle_ext_mag']).weapon.magSize).toBe(Math.round(31 * 1.3))
    const drum = rifleWorld(['rifle_drum'])
    expect(drum.weapon.magSize).toBe(62)
    expect(drum.player.ammo).toBe(62)
  })

  test('extended magazine and drum never stack (one magazine group)', () => {
    expect(moddedWeapon(assaultRifle, ['rifle_ext_mag', 'rifle_drum']).magSize).toBe(40)
  })

  test('reload, fire rate, damage and spread', () => {
    const w = rifleWorld([
      'rifle_fast_reload',
      'rifle_light_trigger',
      'rifle_heavy_ammo',
      'rifle_laser',
    ]).weapon
    expect(w.reloadTime).toBeCloseTo(1.83 * 0.65)
    expect(w.fireRate).toBeCloseTo(10)
    expect(w.damage).toBeCloseTo(2)
    expect(w.spreadDeg).toBeCloseTo(1.2)
    expect(w.special?.laser).toBe(true)
  })

  test('mods only change the weapon they are equipped on', () => {
    const world = createWorld({ mods: { assault_rifle: ['rifle_heavy_ammo'] } })
    expect(world.weapon.id).toBe('pistol')
    expect(world.weapon.damage).toBe(world.initialWeapon.damage)
    expect(world.loadout[SLOT_PRIMARY]?.damage).toBeCloseTo(2)
    // A mod of another class is ignored.
    const pistolMod = moddedWeapon(world.initialWeapon, ['rifle_heavy_ammo'])
    expect(pistolMod).toBe(world.initialWeapon)
  })

  test('max damage build: heavy ammo x overload = x8 (AK-47 1.3 -> 10.4)', () => {
    const mods: ModId[] = ['rifle_heavy_ammo', 'rifle_overload']
    expect(moddedWeapon(assaultRifle, mods).damage).toBeCloseTo(8)
    const world = createWorld({
      mods: { ak47: mods },
      loadout: [weaponById('ak47'), weaponById('pistol'), weaponById('knife')],
    })
    expect(world.loadout[SLOT_PRIMARY]?.damage).toBeCloseTo(10.4)
  })

  test('the base weapon definition is never changed', () => {
    rifleWorld(['rifle_drum', 'rifle_heavy_ammo'])
    expect(assaultRifle.magSize).toBe(31)
    expect(assaultRifle.damage).toBe(1)
  })

  test('mods are kept by resetWorld and replaced by setWeaponMods', () => {
    const world = rifleWorld(['rifle_drum'])
    resetWorld(world, 2)
    expect(world.loadout[SLOT_PRIMARY]?.magSize).toBe(62)
    setWeaponMods(world, {})
    resetWorld(world, 2)
    expect(world.loadout[SLOT_PRIMARY]?.magSize).toBe(31)
  })
})

describe('rifle mods: shots', () => {
  test('piercing rounds go through 2 zombies and through armor', () => {
    const world = rifleWorld(['rifle_piercing'])
    const [shot] = fire(world)
    expect(shot?.pierceLeft).toBe(2)
    expect(shot?.pierceArmor).toBe(true)
    // A knight does not stop it.
    if (!shot) throw new Error('no shot')
    const knight = zombieAt(world, shot.x, shot.z, 1000, KIND_KNIGHT)
    updateCollision(world)
    expect(knight.hp).toBeLessThan(1000)
    expect(shot.active).toBe(true)
  })

  test('marked target: +10% per earlier hit on the same zombie, capped at +100%', () => {
    const world = rifleWorld(['rifle_marked'])
    const e = zombieAt(world, 0, 5, 1000)
    const hits: number[] = []
    for (let i = 0; i < 13; i++) {
      const [shot] = fire(world)
      if (!shot) throw new Error('no shot')
      shot.x = e.x
      shot.z = e.z
      const hp = e.hp
      updateCollision(world)
      hits.push(Math.round((hp - e.hp) * 100) / 100)
      world.player.ammo = world.weapon.magSize
    }
    expect(hits[0]).toBeCloseTo(1)
    expect(hits[1]).toBeCloseTo(1.1)
    expect(hits[5]).toBeCloseTo(1.5)
    expect(hits[10]).toBeCloseTo(2)
    expect(hits[12]).toBeCloseTo(2)
    // Another zombie starts from zero.
    const other = zombieAt(world, 0, -5, 1000)
    const [shot] = fire(world)
    if (!shot) throw new Error('no shot')
    shot.x = other.x
    shot.z = other.z
    updateCollision(world)
    expect(1000 - other.hp).toBeCloseTo(1)
  })

  test('critical: about 15% of the shots deal triple damage (seeded)', () => {
    const world = rifleWorld(['rifle_crit'], 7)
    let crits = 0
    const N = 2000
    for (let i = 0; i < N; i++) {
      world.player.ammo = 10
      const [shot] = fire(world)
      if (!shot) throw new Error('no shot')
      if (shot.damage > 2) {
        expect(shot.damage).toBeCloseTo(3)
        crits++
      } else expect(shot.damage).toBeCloseTo(1)
      shot.active = false
      world.activeProjectiles--
    }
    expect(crits / N).toBeGreaterThan(0.12)
    expect(crits / N).toBeLessThan(0.18)
  })

  test('overload: double damage and every 10th shot explodes', () => {
    const world = rifleWorld(['rifle_overload'])
    const explosive: number[] = []
    for (let i = 1; i <= 30; i++) {
      world.player.ammo = 10
      const [shot] = fire(world)
      if (!shot) throw new Error('no shot')
      expect(shot.damage).toBeCloseTo(4)
      if (shot.blastRadius > 0) {
        explosive.push(i)
        expect(shot.blastRadius).toBeCloseTo(1.5)
        expect(shot.blastDamage).toBeCloseTo(4)
      }
      shot.active = false
      world.activeProjectiles--
    }
    expect(explosive).toEqual([10, 20, 30])
  })

  test('a plain rifle shot has no mod effects', () => {
    const world = rifleWorld([])
    const [shot] = fire(world)
    expect(shot?.damage).toBeCloseTo(1)
    expect(shot?.pierceLeft).toBe(0)
    expect(shot?.blastRadius).toBe(0)
    expect(shot?.markPerHit).toBe(0)
  })
})

describe('rifle mods: replays', () => {
  test('mods change the checksum, are logged (v9) and a modded run replays', () => {
    const mods = { assault_rifle: ['rifle_drum', 'rifle_crit', 'rifle_overload'] as ModId[] }
    expect(worldChecksum(createWorld({ seed: 5 }))).not.toBe(
      worldChecksum(createWorld({ seed: 5, mods })),
    )
    const world = createWorld({ seed: 5, mods })
    const rec = createInputRecorder(5)
    rec.mods = world.weaponMods
    const input = createInputState()
    for (let t = 0; t < 60 * 30; t++) {
      input.switchWeapon = t === 1 ? SLOT_PRIMARY : -1
      input.moveX = Math.sin(t / 50)
      input.moveZ = Math.cos(t / 70)
      input.aimX = Math.cos(t / 30)
      input.aimZ = Math.sin(t / 30)
      input.fire = true
      input.reload = t % 300 === 299
      quantizeInput(input)
      rec.record(world.tick, input)
      stepWorld(world, input, FIXED_DT)
    }
    expect(world.player.shots).toBeGreaterThan(10)
    const parsed = parseRunText(
      formatRunText(rec.export(world.tick, worldChecksum(world), 't'), []),
    )
    expect(parsed.v).toBe(9)
    expect(runMods(parsed)).toEqual(mods)
    expect(replayRun(parsed).matches).toBe(true)
  })

  test('a log without mods replays without them; bad mods are refused', () => {
    const rec = createInputRecorder(5)
    const log = rec.export(0, worldChecksum(createWorld({ seed: 5 })), 't')
    expect(log.mods).toBeUndefined()
    expect(runMods(log)).toEqual({})
    expect(replayRun(log).matches).toBe(true)
    const bad = { ...log, mods: { pistol: ['rifle_drum'] } }
    expect(() => parseRunText(JSON.stringify(bad))).toThrow()
  })
})
