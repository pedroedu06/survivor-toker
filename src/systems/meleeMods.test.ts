import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState } from '../core/input'
import { createInputRecorder, formatRunText, parseRunText, quantizeInput } from '../core/inputLog'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, resetWorld, type World } from '../core/world'
import { KIND_BRUTE, KIND_KNIGHT } from '../data/enemies'
import {
  BLEED_TIME,
  CREW_MAX,
  CREW_TIME,
  FURY_COOLDOWN,
  FURY_SLASH_STEPS,
  type ModId,
  moddedWeapon,
  modsFor,
  rewardTrackFor,
} from '../data/weaponMods'
import {
  axe,
  cutlass,
  katana,
  knife,
  SLOT_MELEE,
  smg,
  type WeaponDef,
  type WeaponSpecial,
  weaponById,
} from '../data/weapons'
import { updateBurn } from './burn'
import { rebuildEnemyHash } from './enemies'
import { updateGhosts } from './ghosts'
import { updateMelee } from './melee'
import { startRound } from './rounds'
import { switchSlot } from './weapons'

/** A world holding `def` (melee slot) with these mods, a round running, facing +z. */
function meleeWorld(def: WeaponDef, mods: ModId[], seed = 1): World {
  const world = createWorld({
    seed,
    loadout: [smg, weaponById('pistol'), def],
    mods: { [def.id]: mods },
  })
  switchSlot(world, SLOT_MELEE)
  world.player.swapTimer = 0
  world.player.facingX = 0
  world.player.facingZ = 1
  startRound(world, 1)
  return world
}

/** The fury has no mod now (it waits to become Jack's ult): a cutlass with the special by hand. */
function furyWorld(): World {
  const world = meleeWorld(cutlass, ['cutlass_edge'])
  const special = { ...(moddedWeapon(cutlass, ['cutlass_crew']).special as WeaponSpecial) }
  world.weapon = { ...cutlass, special: { ...special, crewChance: 0, fury: true } }
  world.loadout[SLOT_MELEE] = world.weapon
  return world
}

/** Swings at fresh weak zombies until a ghost shows up. */
function callGhost(world: World) {
  for (let i = 0; i < 200; i++) {
    zombieAt(world, 0, 1.2, 1)
    swing(world)
    const g = world.ghosts.find((g) => g.active)
    if (g) return g
  }
  throw new Error('no ghost')
}

function zombieAt(world: World, x: number, z: number, hp = 100, kind = 0): Enemy {
  const e = world.enemies.find((x) => !x.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = e.maxHp = hp
  e.kind = kind
  e.kbX = e.kbZ = 0
  e.stunTimer = 0
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

/** One swing forward (+z), resolved at once. */
function swing(world: World) {
  const p = world.player
  p.swingX = 0
  p.swingZ = 1
  p.swingTimer = 1e-6
  updateMelee(world, FIXED_DT)
}

describe('melee mods: data', () => {
  test('each melee weapon has its own 5 mods on levels 10..50', () => {
    for (const def of [knife, katana, axe, cutlass]) {
      const mods = modsFor(def)
      expect(mods.map((m) => m.level)).toEqual([10, 20, 30, 40, 50])
      expect(mods.every((m) => m.id.startsWith(def.id))).toBe(true)
      expect(rewardTrackFor(def).map((e) => e.level)).toEqual([10, 20, 30, 40, 50])
    }
  })

  test('best builds raise damage (knife x5, katana x3, axe x2, cutlass x4)', () => {
    expect(moddedWeapon(knife, ['knife_thousand']).damage).toBeCloseTo(10)
    expect(moddedWeapon(katana, ['katana_inferno']).damage).toBeCloseTo(10.5)
    expect(moddedWeapon(axe, ['axe_quake']).damage).toBeCloseTo(12)
    expect(moddedWeapon(cutlass, ['cutlass_edge', 'cutlass_crew']).damage).toBeCloseTo(12)
  })

  test('long blade widens and lengthens; inferno is 360 degrees; heavy blow pushes more', () => {
    const long = moddedWeapon(katana, ['katana_long'])
    expect(long.meleeArcDeg).toBeCloseTo(katana.meleeArcDeg * 1.35)
    expect(long.meleeRange).toBeCloseTo(katana.meleeRange + 0.5)
    expect(moddedWeapon(katana, ['katana_inferno']).meleeArcDeg).toBe(360)
    expect(moddedWeapon(axe, ['axe_heavy']).knockback).toBeCloseTo(axe.knockback * 1.5)
  })
})

describe('knife', () => {
  test('thousand cuts: the line in front is cut too, and kills heal', () => {
    const world = meleeWorld(knife, ['knife_thousand'])
    const near = zombieAt(world, 0, 1, 1e6)
    const far = zombieAt(world, 0, 5, 1e6)
    const weak = zombieAt(world, 0.1, 3.5, 1)
    world.player.hp = 50
    swing(world)
    expect(near.hp).toBeLessThan(1e6)
    expect(far.hp).toBeLessThan(1e6)
    expect(weak.active).toBe(false)
    expect(world.player.hp).toBe(51)
  })

  test('bleed: 3% of max HP per second for 4 s', () => {
    const world = meleeWorld(knife, ['knife_bleed'])
    const e = zombieAt(world, 0, 1, 1000)
    swing(world)
    expect(e.bleedTimer).toBeCloseTo(BLEED_TIME)
    const hp = e.hp
    for (let i = 0; i < 300; i++) updateBurn(world, FIXED_DT)
    expect(hp - e.hp).toBeCloseTo(120, 0)
    expect(e.bleedTimer).toBe(0)
  })

  test('piercing stab sometimes reaches 2 zombies behind (never more)', () => {
    const world = meleeWorld(knife, ['knife_pierce'])
    zombieAt(world, 0, 1, 1e6)
    const behind = [2.5, 3, 3.5].map((z) => zombieAt(world, 0, z, 1e6))
    let stabbed = 0
    for (let i = 0; i < 40; i++) {
      const before = behind.map((e) => e.hp)
      swing(world)
      const hit = behind.filter((e, k) => e.hp < (before[k] ?? 0)).length
      expect(hit === 0 || hit === 2).toBe(true)
      if (hit === 2) stabbed++
    }
    expect(stabbed).toBeGreaterThan(3)
    expect(stabbed).toBeLessThan(30)
  })
})

describe('katana', () => {
  test('flaming blade sets zombies on fire', () => {
    const world = meleeWorld(katana, ['katana_flame'])
    const e = zombieAt(world, 0, 1, 1000)
    swing(world)
    expect(e.burnTimer).toBeCloseTo(3)
  })

  test('fire wave every 4th swing hits the line far ahead', () => {
    const world = meleeWorld(katana, ['katana_wave'])
    zombieAt(world, 0, 1, 1e6)
    const far = zombieAt(world, 0, 6, 1e6)
    for (let i = 0; i < 3; i++) swing(world)
    expect(far.hp).toBe(1e6)
    swing(world)
    expect(far.hp).toBeLessThan(1e6)
    expect(world.trails.some((t) => t.timer > 0)).toBe(true)
  })

  test('inferno hits all around (360)', () => {
    const world = meleeWorld(katana, ['katana_inferno'])
    const behind = zombieAt(world, 0, -1, 1e6)
    swing(world)
    expect(behind.hp).toBeLessThan(1e6)
    expect(behind.burnBlast).toBeGreaterThan(0)
  })
})

describe('axe', () => {
  test('armor breaker: double damage on armored zombies', () => {
    const world = meleeWorld(axe, ['axe_breaker'])
    const k = zombieAt(world, 0, 1, 1000, KIND_KNIGHT)
    swing(world)
    expect(1000 - k.hp).toBeCloseTo(axe.damage * 2)
  })

  test('ground slam every 3rd hit stuns the area; earthquake every swing', () => {
    const world = meleeWorld(axe, ['axe_slam'])
    zombieAt(world, 0, 1, 1e6)
    const side = zombieAt(world, 0, -2, 1e6)
    swing(world)
    swing(world)
    expect(side.stunTimer).toBe(0)
    swing(world)
    expect(side.stunTimer).toBeGreaterThan(0)
    const quake = meleeWorld(axe, ['axe_quake'])
    zombieAt(quake, 0, 1, 1e6)
    const q = zombieAt(quake, 0, -3, 1e6)
    swing(quake)
    expect(q.stunTimer).toBeGreaterThan(0)
  })

  test('execution kills below 20%, never a boss', () => {
    const world = meleeWorld(axe, ['axe_execution'])
    const e = zombieAt(world, 0, 1, 100)
    e.hp = 25 // 25 - 6 = 19 < 20
    swing(world)
    expect(e.active).toBe(false)
    const boss = zombieAt(world, 0, 1, 1000, KIND_BRUTE)
    boss.hp = 100
    swing(world)
    expect(boss.active).toBe(true)
  })
})

describe('cutlass', () => {
  test('life steal heals sometimes', () => {
    const world = meleeWorld(cutlass, ['cutlass_steal'])
    zombieAt(world, 0, 1, 1e6)
    world.player.hp = 10
    for (let i = 0; i < 40; i++) swing(world)
    expect(world.player.hp).toBeGreaterThan(10)
  })

  test("pirate's fury: 3 slashes kill every non-boss around, then 10 s cooldown", () => {
    const world = furyWorld()
    const ring = [
      [0, 2],
      [2, 0],
      [0, -3],
      [-2.5, 0],
    ].map(([x, z]) => zombieAt(world, x ?? 0, z ?? 0, 1e6, KIND_KNIGHT))
    const boss = zombieAt(world, 1, 1, 1e6, KIND_BRUTE)
    const outside = zombieAt(world, 0, 6, 1e6)
    const shots = world.player.shots
    updateMelee(world, FIXED_DT, true)
    expect(ring.every((e) => !e.active)).toBe(true)
    expect(boss.active).toBe(true)
    expect(boss.hp).toBe(1e6)
    expect(outside.active).toBe(true)
    for (let i = 0; i < FURY_SLASH_STEPS * 3; i++) updateMelee(world, FIXED_DT)
    expect(world.player.shots).toBe(shots + 3)
    expect(world.player.furyCooldown).toBeGreaterThan(FURY_COOLDOWN - 1)
    // Pressed again during the cooldown: nothing.
    const again = zombieAt(world, 0, 2, 1e6)
    updateMelee(world, FIXED_DT, true)
    expect(again.active).toBe(true)
  })

  test('ghost crew: about 15% of the kills call a ghost, 3 at most', () => {
    const world = meleeWorld(cutlass, ['cutlass_crew'])
    let calls = 0
    for (let i = 0; i < 1000; i++) {
      zombieAt(world, 0, 1.2, 1)
      swing(world)
      if (world.ghosts.some((g) => g.active)) calls++
      for (const g of world.ghosts) g.active = false
    }
    expect(calls).toBeGreaterThan(110)
    expect(calls).toBeLessThan(190)
    for (let i = 0; i < 200; i++) {
      zombieAt(world, 0, 1.2, 1)
      swing(world)
    }
    expect(world.ghosts.filter((g) => g.active).length).toBe(CREW_MAX)
    // Hits that do not kill, and other cutlasses, never call one.
    const plain = meleeWorld(cutlass, ['cutlass_edge'])
    for (let i = 0; i < 200; i++) {
      zombieAt(plain, 0, 1.2, 1)
      swing(plain)
    }
    expect(plain.ghosts.some((g) => g.active)).toBe(false)
  })

  test('ghost crew: it goes after zombies, slashes them and vanishes', () => {
    const world = meleeWorld(cutlass, ['cutlass_crew'])
    const g = callGhost(world)
    expect(g.damage).toBeCloseTo(6)
    const weak = zombieAt(world, 6, 0, 6)
    const tough = zombieAt(world, 6.5, 0.5, 1e6)
    for (let i = 0; i < 60 * 3; i++) updateGhosts(world, FIXED_DT)
    expect(weak.active).toBe(false)
    expect(tough.hp).toBeLessThan(1e6 - 6)
    expect(world.ghosts.filter((g) => g.active).length).toBe(1)
    for (let i = 0; i < 60 * CREW_TIME; i++) updateGhosts(world, FIXED_DT)
    expect(g.active).toBe(false)
    callGhost(world)
    resetWorld(world, 2)
    expect(world.ghosts.some((g) => g.active)).toBe(false)
  })

  test('without the fury mod the button does nothing', () => {
    const world = meleeWorld(cutlass, ['cutlass_edge'])
    const e = zombieAt(world, 0, 2, 1e6)
    updateMelee(world, FIXED_DT, true)
    expect(e.active).toBe(true)
  })
})

describe('melee mods: replay', () => {
  test('a run with ghosts and special presses replays to the same checksum', () => {
    const mods = { cutlass: ['cutlass_crew', 'cutlass_shock', 'cutlass_edge'] as ModId[] }
    let ghosts = 0
    const loadout = [smg, weaponById('pistol'), cutlass]
    const world = createWorld({ seed: 8, loadout, mods })
    const rec = createInputRecorder(8)
    rec.loadout = loadout.map((w) => w.id)
    rec.mods = world.weaponMods
    const input = createInputState()
    for (let t = 0; t < 60 * 40; t++) {
      Object.assign(input, createInputState())
      input.switchWeapon = t === 1 ? SLOT_MELEE : -1
      input.moveX = Math.sin(t / 50)
      input.moveZ = Math.cos(t / 70)
      input.aimX = Math.cos(t / 30)
      input.aimZ = Math.sin(t / 30)
      input.fire = true
      input.special = t % 300 === 150
      if (t === 100) input.dev = 'god:1;spawn:30'
      quantizeInput(input)
      rec.record(world.tick, input)
      stepWorld(world, input, FIXED_DT)
      if (world.ghosts.some((g) => g.active)) ghosts++
    }
    expect(ghosts).toBeGreaterThan(0)
    const log = rec.export(world.tick, worldChecksum(world), 't')
    expect(log.c.some((c) => c[11] === 1)).toBe(true)
    const back = parseRunText(formatRunText(log, []))
    const r = replayRun(back, 60)
    expect(r.firstProblem).toBeNull()
    expect(r.matches).toBe(true)
  })
})
