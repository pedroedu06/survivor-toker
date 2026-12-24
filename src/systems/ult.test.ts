import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputState, type InputState } from '../core/input'
import { createInputRecorder, quantizeInput } from '../core/inputLog'
import { checkInvariants } from '../core/invariants'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { stepWorld } from '../core/step'
import { createWorld, type Enemy, resetWorld, type World } from '../core/world'
import { type CharacterId, getCharacter } from '../data/characters'
import { KIND_BRUTE, KIND_KNIGHT } from '../data/enemies'
import { testArena } from '../data/maps'
import {
  bombBoomTime,
  bombReleaseTime,
  bombUlt,
  bulletsUlt,
  burstUlt,
  cardsUlt,
  dashUlt,
  rageUlt,
  spinUlt,
  ULT_KILLS,
  ultDuration,
  ultFrameTime,
} from '../data/ults'
import { m60, weaponList } from '../data/weapons'
import { damageEnemy } from './collision'
import { applyDamage } from './damage'
import { rebuildEnemyHash } from './enemies'
import { startRound } from './rounds'
import { activeRage, canUlt } from './ult'
import { effectiveBlastDamage, effectiveDamage } from './weaponStats'
import { equipWeapon, startReload } from './weapons'

const character = (id: CharacterId) => {
  const def = getCharacter(id)
  if (!def) throw new Error(`missing ${id}`)
  return def
}

/** An open arena with no spawns, the ult charged and the gun quiet. */
function ultWorld(id: CharacterId, charged = true): World {
  const world = createWorld({
    seed: 1,
    character: character(id),
    map: { ...testArena, obstacles: [], slots: [] },
  })
  startRound(world, 1)
  world.debugFreezeTime = true
  world.round.spawned = world.round.total = 1e6
  world.player.x = world.player.prevX = 0
  world.player.z = world.player.prevZ = 0
  world.player.autoFire = false
  if (charged) world.player.ultCharge = ULT_KILLS
  return world
}

function zombieAt(world: World, x: number, z: number, hp = 100, kind = 0): Enemy {
  const e = world.enemies.find((e) => !e.active)
  if (!e) throw new Error('no slot')
  e.active = true
  e.spawnId = ++world.nextEnemyId
  e.x = e.prevX = x
  e.z = e.prevZ = z
  e.hp = e.maxHp = hp
  e.kind = kind
  // Stands still, so the test controls where it is.
  e.stunTimer = 1e6
  world.activeEnemies++
  rebuildEnemyHash(world)
  return e
}

function run(world: World, seconds: number, input: InputState = createInputState()): void {
  for (let i = 0; i < Math.round(seconds / FIXED_DT); i++) {
    stepWorld(world, input, FIXED_DT)
    input.ult = false
    input.ultThrow = -1
    input.ultCancel = false
  }
}

function press(over: Partial<InputState> = {}): InputState {
  return { ...createInputState(), ult: true, ...over }
}

describe('ult charge', () => {
  test('40 kills unlock it, using it starts over', () => {
    const world = ultWorld('ninja', false)
    for (let i = 0; i < ULT_KILLS - 1; i++) damageEnemy(world, zombieAt(world, 20, 20), 1e6)
    run(world, FIXED_DT)
    expect(canUlt(world)).toBe(false)
    run(world, FIXED_DT, press())
    expect(world.player.ultActive).toBe(false)
    damageEnemy(world, zombieAt(world, 20, 20), 1e6)
    run(world, FIXED_DT)
    expect(canUlt(world)).toBe(true)
    run(world, FIXED_DT, press())
    expect(world.player.ultActive).toBe(true)
    expect(world.player.ultCharge).toBe(0)
  })

  test("the ult's own kills do not charge the next one", () => {
    for (const id of ['ninja', 'cowboy', 'mystic', 'pirate'] as const) {
      const world = ultWorld(id)
      for (let i = 0; i < 6; i++) zombieAt(world, -2 + i, -2)
      run(world, 5, press())
      expect(world.kills).toBeGreaterThan(0)
      expect(world.player.ultActive).toBe(false)
      expect(world.player.ultCharge).toBe(0)
    }
  })

  test('a new run starts empty; characters without an ult never get one', () => {
    const world = ultWorld('mystic')
    run(world, 1, press())
    resetWorld(world, 2)
    expect(world.player.ultCharge).toBe(0)
    expect(world.player.ultActive).toBe(false)
    expect(world.ultShots.some((s) => s.active)).toBe(false)
    const none = ultWorld('locked7')
    run(none, 0.1, press())
    expect(canUlt(none)).toBe(false)
    expect(none.player.ultUses).toBe(0)
  })

  test('hidden players and intermissions cannot use it', () => {
    const world = ultWorld('ninja')
    world.player.hidden = true
    expect(canUlt(world)).toBe(false)
    world.player.hidden = false
    world.round.phase = 'intermission'
    expect(canUlt(world)).toBe(false)
  })
})

describe('Ryu: dash', () => {
  test('goes for the nearest zombie, even walking and facing away from it', () => {
    const world = ultWorld('ninja')
    const near = zombieAt(world, 0, 4)
    zombieAt(world, 7, 0)
    world.player.facingX = 1
    world.player.facingZ = 0
    run(world, ultDuration(dashUlt), press({ moveZ: -1 }))
    expect(world.player.z).toBeCloseTo(8, 1)
    expect(near.active).toBe(false)
  })

  test('nobody in range: goes where he walks', () => {
    const world = ultWorld('ninja')
    zombieAt(world, 0, 20)
    run(world, ultDuration(dashUlt), press({ moveZ: -1 }))
    expect(world.player.z).toBeCloseTo(-8, 1)
  })

  test('8 m, killing the path (knights too)', () => {
    const world = ultWorld('ninja')
    const path = [
      zombieAt(world, 2, 0),
      zombieAt(world, 4, 1),
      zombieAt(world, 8, 0, 500, KIND_KNIGHT),
    ]
    const far = zombieAt(world, 2, 5)
    run(world, ultDuration(dashUlt), press({ moveX: 1 }))
    expect(world.player.x).toBeCloseTo(8, 1)
    expect(world.player.z).toBeCloseTo(0, 5)
    expect(path.map((e) => e.active)).toEqual([false, false, false])
    expect(far.active).toBe(true)
  })

  test('standing still, nobody around: goes where he faces', () => {
    const world = ultWorld('ninja')
    world.player.facingX = 0
    world.player.facingZ = 1
    run(world, ultDuration(dashUlt), press())
    expect(world.player.z).toBeCloseTo(8, 1)
  })

  test('a thin wall stops him', () => {
    const world = ultWorld('ninja')
    world.map = {
      ...world.map,
      obstacles: [{ x: 2.5, z: 0, hx: 0.1, hz: 4, ux: 1, uz: 0 }],
    }
    run(world, ultDuration(dashUlt), press({ moveX: 1 }))
    expect(world.player.x).toBeLessThan(2.5)
  })

  test('immortal until it ends', () => {
    const world = ultWorld('ninja')
    run(world, 0.1, press())
    expect(applyDamage(world, 50)).toBe(0)
    run(world, 2)
    expect(applyDamage(world, 50)).toBe(50)
  })

  test('a boss loses 25%, once', () => {
    const world = ultWorld('ninja')
    const boss = zombieAt(world, 3, 0, 1000, KIND_BRUTE)
    run(world, ultDuration(dashUlt), press({ moveX: 1 }))
    expect(boss.hp).toBeCloseTo(750)
  })
})

describe('John: homing bullets', () => {
  test('one shot on each fire frame', () => {
    const world = ultWorld('cowboy')
    const input = press()
    let t = 0
    const at: number[] = []
    let last = 0
    while (world.player.ultUses === 0 || world.player.ultActive) {
      stepWorld(world, input, FIXED_DT)
      input.ult = false
      t += FIXED_DT
      if (world.player.ultShotsFired !== last) at.push(t)
      last = world.player.ultShotsFired
    }
    expect(at.length).toBe(6)
    at.forEach((time, i) => {
      const want = ultFrameTime(bulletsUlt, bulletsUlt.frames[i] ?? 0)
      expect(Math.abs(time - want)).toBeLessThan(FIXED_DT * 1.5)
    })
  })

  test('6 zombies all around die, whatever their HP', () => {
    const world = ultWorld('cowboy')
    const all = Array.from({ length: 6 }, (_, i) =>
      zombieAt(world, Math.cos(i) * 8, Math.sin(i) * 8, 1e6),
    )
    run(world, 2.5, press())
    expect(all.some((e) => e.active)).toBe(false)
  })

  test('the bullet goes through and kills whoever is behind the target', () => {
    const world = ultWorld('cowboy')
    const front = zombieAt(world, 4, 0)
    const behind = zombieAt(world, 7, 0, 100, KIND_KNIGHT)
    const input = press()
    while (world.player.ultShotsFired < 1) {
      stepWorld(world, input, FIXED_DT)
      input.ult = false
    }
    // Only the first bullet from here on.
    world.player.ultShotsFired = 6
    run(world, 0.6)
    expect(front.active).toBe(false)
    expect(behind.active).toBe(false)
  })

  test('a lone boss takes the 6 bullets: 30%', () => {
    const world = ultWorld('cowboy')
    const boss = zombieAt(world, 6, 0, 1000, KIND_BRUTE)
    run(world, 3, press())
    expect(boss.hp).toBeCloseTo(700)
  })

  test('he can walk and be hurt; the equipped gun stays quiet', () => {
    const world = ultWorld('cowboy')
    world.player.autoFire = true
    run(world, 0.5, press({ moveX: 1 }))
    expect(world.player.x).toBeGreaterThan(2)
    expect(world.player.shots).toBe(0)
    expect(applyDamage(world, 10)).toBe(10)
  })
})

describe('Misty: exploding cards', () => {
  test('8 explosions in a ring when nobody is close', () => {
    const world = ultWorld('mystic')
    run(world, ultDuration(cardsUlt) - 0.05, press({ moveX: 1 }))
    expect(world.player.x).toBe(0)
    expect(world.player.ultShotsFired).toBe(8)
    const blasts = world.blasts.filter((b) => b.tick >= 0)
    expect(blasts.length).toBe(8)
    for (const b of blasts) expect(Math.hypot(b.x, b.z)).toBeCloseTo(4, 1)
  })

  test('clears the crowd around her and she takes no damage', () => {
    const world = ultWorld('mystic')
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2
      zombieAt(world, Math.cos(a) * 3, Math.sin(a) * 3, 1e6)
    }
    run(world, ultDuration(cardsUlt), press())
    expect(world.activeEnemies).toBe(0)
    expect(world.player.hp).toBe(world.playerDef.maxHp)
  })

  test('immortal only while it lasts', () => {
    const world = ultWorld('mystic')
    run(world, 1, press())
    expect(applyDamage(world, 50)).toBe(0)
    run(world, 3)
    expect(applyDamage(world, 50)).toBe(50)
  })

  test('a lone boss loses 28%', () => {
    const world = ultWorld('mystic')
    const boss = zombieAt(world, 5, 0, 1000, KIND_BRUTE)
    run(world, 4, press())
    expect(boss.hp).toBeCloseTo(720)
  })
})

describe('Jack: cutlass spin', () => {
  test('3 turns, each killing everything within 3.5 m, whatever is equipped', () => {
    const world = ultWorld('pirate')
    expect(world.weapon.kind).toBe('gun')
    const far = zombieAt(world, 0, 6)
    const input = press()
    const kills: number[] = []
    let turns = 0
    let ring: Enemy[] = []
    while (world.player.ultUses === 0 || world.player.ultActive) {
      if (world.player.ultShotsFired === turns && ring.length === 0) {
        ring = [0, 1, 2, 3].map((i) =>
          zombieAt(world, Math.cos(i * 1.6) * 3, Math.sin(i * 1.6) * 3, 1e6, KIND_KNIGHT),
        )
      }
      stepWorld(world, input, FIXED_DT)
      input.ult = false
      if (world.player.ultShotsFired > turns) {
        turns = world.player.ultShotsFired
        kills.push(ring.filter((e) => !e.active).length)
        ring = []
      }
    }
    expect(kills).toEqual([4, 4, 4])
    expect(far.active).toBe(true)
    expect(world.slashes.filter((s) => s.tick >= 0).length).toBe(3)
  })

  test('he can walk while spinning, immortal until it ends', () => {
    const world = ultWorld('pirate')
    run(world, 0.5, press({ moveX: 1 }))
    expect(world.player.x).toBeGreaterThan(2)
    expect(applyDamage(world, 50)).toBe(0)
    run(world, ultDuration(spinUlt))
    expect(applyDamage(world, 50)).toBe(50)
  })

  test('a boss loses 24%', () => {
    const world = ultWorld('pirate')
    const boss = zombieAt(world, 2, 0, 1000, KIND_BRUTE)
    run(world, 2, press())
    expect(boss.hp).toBeCloseTo(760)
  })
})

describe('Bombernite: dynamite bundle', () => {
  const throwAt = (dist: number, over: Partial<InputState> = {}) =>
    press({ ultThrow: dist, aimX: 1, ...over })

  test('aiming costs nothing: he walks, can be hurt and does not shoot; canceling keeps the charge', () => {
    const world = ultWorld('miner')
    run(world, 0.5, press({ moveX: 1, aimZ: 1, fire: true, reload: true, switchWeapon: 0 }))
    expect(world.player.ultAiming).toBe(true)
    expect(world.player.ultCharge).toBe(ULT_KILLS)
    expect(world.player.shots).toBe(0)
    expect(world.player.slot).toBe(1)
    expect(world.player.x).toBeGreaterThan(1)
    expect(world.player.facingZ).toBe(1)
    expect(applyDamage(world, 10)).toBe(10)
    run(world, 0.1, { ...createInputState(), ultCancel: true })
    expect(world.player.ultAiming).toBe(false)
    expect(world.player.ultUses).toBe(0)
    expect(canUlt(world)).toBe(true)
    run(world, 0.5, { ...createInputState(), fire: true })
    expect(world.player.shots).toBeGreaterThan(0)
  })

  test('lands as far as it was aimed, 6 m at most', () => {
    for (const [asked, got] of [
      [2.5, 2.5],
      [6, 6],
      [50, 6],
    ] as const) {
      const world = ultWorld('miner')
      run(world, FIXED_DT, throwAt(asked))
      expect(world.ultBomb.active).toBe(true)
      expect(world.ultBomb.x).toBeCloseTo(got)
      expect(world.ultBomb.z).toBeCloseTo(0)
      expect(world.player.ultCharge).toBe(0)
    }
  })

  test('kills everything within 3.5 m, knights too, only when it blows up', () => {
    const world = ultWorld('miner')
    const inside = [
      zombieAt(world, 6, 0),
      zombieAt(world, 9, 0, 1e6, KIND_KNIGHT),
      zombieAt(world, 6, -3.4),
    ]
    const outside = [zombieAt(world, 6, 4.5), zombieAt(world, 0, 3)]
    run(world, bombBoomTime(bombUlt) - 0.05, throwAt(6))
    expect(world.kills).toBe(0)
    run(world, 0.1)
    expect(inside.every((e) => !e.active)).toBe(true)
    expect(outside.every((e) => e.active)).toBe(true)
    expect(world.ultBomb.active).toBe(false)
    run(world, 1)
    expect(world.kills).toBe(3)
    expect(world.player.ultActive).toBe(false)
    expect(world.player.ultCharge).toBe(0)
  })

  test('it leaves his hands where he is then, but lands where it was aimed', () => {
    const world = ultWorld('miner')
    run(world, bombReleaseTime(bombUlt) + 0.1, throwAt(4, { moveZ: 1 }))
    expect(world.ultBomb.fromZ).toBeGreaterThan(1)
    expect(world.player.z).toBeGreaterThan(world.ultBomb.fromZ)
    expect(world.ultBomb.x).toBeCloseTo(4)
    expect(world.ultBomb.z).toBeCloseTo(0)
  })

  test('a boss loses 25%', () => {
    const world = ultWorld('miner')
    const boss = zombieAt(world, 5, 0, 1000, KIND_BRUTE)
    run(world, 2, throwAt(5))
    expect(boss.hp).toBeCloseTo(750)
  })

  test('the end of the round or a hiding spot puts it away; a throw still blows up', () => {
    const world = ultWorld('miner')
    run(world, 0.1, press())
    world.round.phase = 'intermission'
    run(world, FIXED_DT)
    expect(world.player.ultAiming).toBe(false)
    expect(world.player.ultCharge).toBe(ULT_KILLS)

    const hiding = ultWorld('miner')
    run(hiding, 0.1, press())
    hiding.player.hidden = true
    run(hiding, FIXED_DT)
    expect(hiding.player.ultAiming).toBe(false)

    const late = ultWorld('miner')
    run(late, 0.2, throwAt(4))
    late.round.phase = 'intermission'
    late.round.timer = 30
    const z = zombieAt(late, 4, 0)
    run(late, 1.5)
    expect(z.active).toBe(false)
  })

  test('a new run clears the aim and the bundle', () => {
    const world = ultWorld('miner')
    run(world, 0.3, throwAt(4))
    resetWorld(world, 2)
    expect(world.ultBomb).toEqual({ active: false, time: 0, fromX: 0, fromZ: 0, x: 0, z: 0 })
    const aiming = ultWorld('miner')
    run(aiming, 0.1, press())
    resetWorld(aiming, 2)
    expect(aiming.player.ultAiming).toBe(false)
  })
})

describe('Ryan: rifle burst', () => {
  test('20 bullets, one on each fire frame, with no ammo spent and none lost', () => {
    const world = ultWorld('soldier')
    const { ammo } = world.player
    const input = press()
    const times: number[] = []
    let launched = 0
    let fired = 0
    const flying = new Set<number>()
    while (world.player.ultUses === 0 || world.player.ultActive) {
      stepWorld(world, input, FIXED_DT)
      input.ult = false
      for (const s of world.ultShots) if (s.active) flying.add(s.bit)
      launched = flying.size
      if (world.player.ultShotsFired > fired) {
        fired = world.player.ultShotsFired
        times.push(world.player.ultTime)
        expect(launched).toBe(fired)
      }
    }
    expect(fired).toBe(20)
    times.forEach((t, i) => {
      const at = ultFrameTime(burstUlt, burstUlt.frames[i] ?? 0)
      expect(Math.abs(t - at)).toBeLessThan(FIXED_DT + 1e-9)
    })
    expect(world.player.ammo).toBe(ammo)
    expect(world.player.shots).toBe(0)
    expect(world.player.ultTime).toBeCloseTo(3.5, 1)
  })

  test('each bullet kills the 2 zombies in front, knights too, and stops', () => {
    const world = ultWorld('soldier')
    // Out of order in the pool, and overlapping: always the closest two.
    const third = zombieAt(world, 3.4, 0)
    const second = zombieAt(world, 3, 0, 1e6, KIND_KNIGHT)
    const first = zombieAt(world, 2.6, 0, 1e6)
    const input = press({ aimX: 1 })
    run(world, FIXED_DT, input)
    while (world.player.ultShotsFired < 1) run(world, FIXED_DT, input)
    run(world, 0.11, input) // before the second bullet
    expect(world.player.ultShotsFired).toBe(1)
    expect([first.active, second.active, third.active]).toEqual([false, false, true])
    run(world, 0.3, input)
    expect(third.active).toBe(false)
  })

  test('a zombie right against him is hit', () => {
    const world = ultWorld('soldier')
    const close = zombieAt(world, 0.5, 0)
    run(world, 0.8, press({ aimX: 1 }))
    expect(close.active).toBe(false)
  })

  test('the bullets follow the aim while he walks, and he can be hurt', () => {
    const world = ultWorld('soldier')
    run(world, 1.5, press({ aimX: 1, moveZ: 1 }))
    expect(world.player.z).toBeGreaterThan(3)
    expect(world.ultShots.filter((s) => s.active).every((s) => s.vx > 0)).toBe(true)
    run(world, 1.2, { ...createInputState(), aimX: -1 })
    const flying = world.ultShots.filter((s) => s.active)
    expect(flying.length).toBeGreaterThan(3)
    expect(flying.every((s) => s.vx < 0)).toBe(true)
    expect(applyDamage(world, 10)).toBe(10)
  })

  test('a lone boss loses 25%, and counts once per bullet', () => {
    const world = ultWorld('soldier')
    const boss = zombieAt(world, 4, 0, 1000, KIND_BRUTE)
    run(world, 5, press({ aimX: 1 }))
    expect(boss.hp).toBeCloseTo(750)
  })

  test('its kills do not charge the next one, even after the clip ended', () => {
    const world = ultWorld('soldier')
    for (let i = 0; i < 12; i++) zombieAt(world, 16 + i * 0.5, 0)
    run(world, 5, press({ aimX: 1 }))
    expect(world.kills).toBe(12)
    expect(world.player.ultCharge).toBe(0)
  })
})

describe('gunner: rage', () => {
  /** Powered up: the boost has just started. */
  function raging(): World {
    const world = ultWorld('gunner')
    run(world, ultFrameTime(rageUlt, rageUlt.startFrame) + 0.05, press())
    return world
  }

  test('needs 50 zombies, like everyone', () => {
    expect(ULT_KILLS).toBe(50)
    const world = ultWorld('gunner')
    world.player.ultCharge = 49
    expect(canUlt(world)).toBe(false)
    world.player.ultCharge = 50
    expect(canUlt(world)).toBe(true)
  })

  test('powers up standing still and safe, then has 300 health, speed and x3 damage', () => {
    const world = ultWorld('gunner')
    const p = world.player
    p.hp = 20
    const damage = effectiveDamage(world)
    const blast = effectiveBlastDamage(world)
    run(world, 0.3, press({ moveX: 1 }))
    expect(p.x).toBe(0)
    expect(applyDamage(world, 50)).toBe(0)
    expect(activeRage(world)).toBeNull()
    run(world, ultDuration(rageUlt), createInputState())
    expect(p.ultActive).toBe(false)
    expect(p.maxHp).toBe(300)
    expect(p.hp).toBe(300)
    expect(effectiveDamage(world)).toBeCloseTo(damage * 3)
    expect(effectiveBlastDamage(world)).toBeCloseTo(blast * 3)
    // He can be hurt now, and shoots his own gun.
    p.shield = 0
    applyDamage(world, 50)
    expect(p.hp).toBe(250)
    const x = p.x
    run(world, 0.5, press({ ult: false, moveX: 1 }))
    expect(p.x - x).toBeCloseTo(world.playerDef.speed * rageUlt.speedMul * 0.5, 1)
    const shots = p.shots
    p.autoFire = true
    run(world, 0.5, createInputState())
    expect(p.shots).toBeGreaterThan(shots)
  })

  test('lasts 45 s, then everything goes back; its kills do not charge the next one', () => {
    const world = raging()
    const p = world.player
    world.kills += 200
    run(world, 44, createInputState())
    expect(activeRage(world)).not.toBeNull()
    expect(p.ultCharge).toBe(0)
    expect(canUlt(world)).toBe(false)
    p.hp = 280
    run(world, 1.5, createInputState())
    expect(activeRage(world)).toBeNull()
    expect(p.maxHp).toBe(world.playerDef.maxHp)
    expect(p.hp).toBe(world.playerDef.maxHp)
    expect(p.ultCharge).toBe(0)
    world.kills += 50
    run(world, 0.1, createInputState())
    expect(canUlt(world)).toBe(true)
  })

  test('every gun reloads in 1.2 s, also the one already reloading; faster ones stay faster', () => {
    const world = ultWorld('gunner')
    const p = world.player
    const w = world.weapon
    p.ammo = 0
    startReload(world)
    expect(p.reloadTimer).toBe(w.reloadTime)
    for (const def of weaponList) {
      if (def.kind === 'melee') continue
      const raged = raging()
      equipWeapon(raged, def)
      raged.player.ammo = 0
      startReload(raged)
      expect(raged.player.reloadTimer).toBeCloseTo(1.2)
      run(raged, 1.25, createInputState())
      expect(raged.player.ammo).toBe(def.magSize)
    }
    // The M60 half reloaded (4.5 s) when he powers up: half of 1.2 s is left.
    const mid = ultWorld('gunner')
    equipWeapon(mid, m60)
    mid.player.ammo = 0
    startReload(mid)
    const start = ultFrameTime(rageUlt, rageUlt.startFrame)
    mid.player.reloadTimer = 2.25 + start
    run(mid, start + 0.02, press())
    expect(mid.player.reloadTimer).toBeCloseTo(0.6, 1)
    // A pistol with a quicker reload than that keeps its own.
    const quick = raging()
    equipWeapon(quick, { ...m60, reloadTime: 0.75 })
    quick.player.ammo = 0
    startReload(quick)
    expect(quick.player.reloadTimer).toBeCloseTo(0.75)
  })

  test('the aura hurts who is inside it, bosses very little', () => {
    const world = raging()
    const near = zombieAt(world, 2, 0, 1000)
    const far = zombieAt(world, 6, 0, 1000)
    const boss = zombieAt(world, 0, 2.5, 1000, KIND_BRUTE)
    world.debugGod = true
    run(world, 1, createInputState())
    expect(near.hp).toBeCloseTo(500, -1)
    expect(far.hp).toBe(1000)
    expect(boss.hp).toBeCloseTo(995, 0)
  })

  test('a new run starts without it', () => {
    const world = raging()
    resetWorld(world, 2)
    expect(world.player.rageTimer).toBe(0)
    expect(world.player.maxHp).toBe(world.playerDef.maxHp)
    expect(activeRage(world)).toBeNull()
  })
})

describe('ult replay', () => {
  test('a run with ults replays to the same state', () => {
    for (const id of [
      'ninja',
      'cowboy',
      'mystic',
      'pirate',
      'miner',
      'soldier',
      'gunner',
    ] as const) {
      const world = createWorld({ seed: 7, character: character(id) })
      const rec = createInputRecorder(7)
      rec.character = id
      const input = createInputState()
      const ticks = 60 * 30
      for (let t = 0; t < ticks; t++) {
        input.moveX = Math.sin(t / 50)
        input.moveZ = Math.cos(t / 70)
        input.dev = t % 400 === 300 ? 'ult;spawn:20' : t === 0 ? 'god:1' : ''
        input.ult = t % 400 === 310 || t % 400 === 350
        input.aimX = Math.cos(t / 30)
        input.aimZ = Math.sin(t / 30)
        // Bombernite: aims, puts it away, aims again and throws.
        input.ultCancel = t % 400 === 330
        input.ultThrow = t % 400 === 370 ? 1 + ((t * 0.377) % 5) : -1
        quantizeInput(input)
        rec.record(t, input)
        stepWorld(world, input, FIXED_DT)
        if (t % 20 === 0) expect(checkInvariants(world)).toEqual([])
      }
      // The gunner's lasts longer than the wait between two of them here.
      expect(world.player.ultUses).toBeGreaterThan(id === 'gunner' ? 0 : 2)
      const log = JSON.parse(JSON.stringify(rec.export(ticks, worldChecksum(world), 'test')))
      expect(replayRun(log).matches).toBe(true)
    }
  })
})
