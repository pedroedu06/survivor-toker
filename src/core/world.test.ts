import { describe, expect, test } from 'bun:test'
import { shotgun, type WeaponId, weaponIds } from '../data/weapons'
import { botInput } from '../dev/bot'
import { equipWeapon } from '../systems/weapons'
import { worldChecksum } from './checksum'
import { createInputState } from './input'
import { createInputRecorder, quantizeInput } from './inputLog'
import { FIXED_DT } from './loop'
import { replayRun } from './replay'
import { stepWorld } from './step'
import { createWorld, resetWorld } from './world'

describe('resetWorld', () => {
  test('play again starts with full HP and shield', () => {
    const world = createWorld()
    world.player.hp = 0
    world.player.shield = 0
    world.round.phase = 'failed'
    world.round.failReason = 'died'
    resetWorld(world)
    expect(world.player.hp).toBe(world.playerDef.maxHp)
    expect(world.player.shield).toBe(world.playerDef.maxShield)
    expect(world.round.failReason).toBeNull()
  })

  test('a reset world plays exactly like a new one', () => {
    const input = { ...createInputState(), moveX: 0.5, aimX: 1 }
    const played = createWorld({ seed: 4 })
    for (let i = 0; i < 60 * 20; i++) stepWorld(played, input, FIXED_DT)
    const pools = [played.projectiles, played.enemies]

    resetWorld(played)
    const fresh = createWorld({ seed: 4 })
    for (const w of [played, fresh]) {
      for (let i = 0; i < 60 * 20; i++) stepWorld(w, input, FIXED_DT)
    }

    expect(played.player).toEqual(fresh.player)
    expect(played.round.failReason).toBe(fresh.round.failReason)
    expect(played.enemies).toEqual(fresh.enemies)
    expect(played.round).toEqual(fresh.round)
    expect(played.kills).toBe(fresh.kills)
    // Same pool arrays are reused, not reallocated.
    expect([played.projectiles, played.enemies]).toEqual(pools)
    expect(played.projectiles).toBe(pools[0] as typeof played.projectiles)
  })
})

describe('resetWorld economy', () => {
  test('play again clears coins, inventory and potion effects', () => {
    const world = createWorld()
    world.coins = 500
    world.inventory.healthPotion = 2
    world.player.speedBoostTimer = 5
    world.weaponLevels.pistol = { damage: 3 }
    resetWorld(world)
    expect(world.coins).toBe(0)
    expect(world.inventory).toEqual({})
    expect(world.player.speedBoostTimer).toBe(0)
    expect(world.weaponLevels).toEqual({})
  })
})

describe('resetWorld dev state', () => {
  test('god mode does not leak into the next run (replays start clean)', () => {
    const world = createWorld()
    world.debugGod = true
    resetWorld(world)
    expect(world.debugGod).toBe(false)
  })
})

describe('weaponKills (per-weapon XP source)', () => {
  const SEGMENT = 60 * 40 // 40 s holding each slot

  test('kills are credited to the held weapon, reset on play again, and replay identically', () => {
    const seed = 11
    const world = createWorld({ seed })
    const recorder = createInputRecorder(seed)
    const input = createInputState()
    const order = [0, 1, 2, 1]
    const ticks = SEGMENT * order.length
    const killsAtSegmentEnd: Record<WeaponId, number>[] = []

    for (let t = 0; t < ticks; t++) {
      botInput(world, input)
      input.switchWeapon = t % SEGMENT === 0 ? (order[t / SEGMENT] as number) : -1
      input.dev = t === 0 ? 'god:1' : ''
      quantizeInput(input)
      recorder.record(t, input)
      stepWorld(world, input, FIXED_DT)
      if ((t + 1) % SEGMENT === 0) killsAtSegmentEnd.push({ ...world.weaponKills })
    }

    // Every weapon id is tracked and every kill is credited to exactly one weapon.
    expect(Object.keys(world.weaponKills)).toEqual([...weaponIds])
    expect(weaponIds.reduce((sum, id) => sum + world.weaponKills[id], 0)).toBe(world.kills)
    // Per segment, only the weapon held during that segment gained kills.
    let prev = Object.fromEntries(weaponIds.map((id) => [id, 0])) as Record<WeaponId, number>
    killsAtSegmentEnd.forEach((now, i) => {
      const heldId = world.loadout[order[i] as number]?.id
      for (const id of weaponIds) {
        if (id !== heldId) expect(now[id]).toBe(prev[id])
      }
      prev = now
    })
    expect(world.weaponKills.assault_rifle).toBeGreaterThan(0)
    expect(world.weaponKills.pistol).toBeGreaterThan(0)
    expect(world.weaponKills.shotgun).toBe(0)

    // A replay recomputes the same per-weapon kills, and the checksum covers them.
    const log = recorder.export(ticks, worldChecksum(world), 'test')
    const replay = replayRun(log)
    expect(replay.matches).toBe(true)
    expect(replay.world.weaponKills).toEqual(world.weaponKills)

    // Play again zeroes them in place (same record, no allocation).
    const counts = world.weaponKills
    const before = worldChecksum(world)
    resetWorld(world)
    expect(world.weaponKills).toBe(counts)
    for (const id of weaponIds) expect(world.weaponKills[id]).toBe(0)
    expect(worldChecksum(world)).not.toBe(before)
  })

  test('mid-run equipWeapon swap into the same slot keeps earlier kills on the first weapon', () => {
    const world = createWorld({ seed: 11 })
    const input = createInputState()

    // Kill zombies with assault_rifle in slot 0.
    for (let t = 0; t < SEGMENT; t++) {
      botInput(world, input)
      input.switchWeapon = t === 0 ? 0 : -1
      input.dev = t === 0 ? 'god:1' : ''
      quantizeInput(input)
      stepWorld(world, input, FIXED_DT)
    }

    const rifleKills = world.weaponKills.assault_rifle
    expect(rifleKills).toBeGreaterThan(0)
    expect(world.weaponKills.shotgun).toBe(0)

    // Mid-run swap (like the Mystery Box) replaces slot 0 with shotgun.
    equipWeapon(world, shotgun)
    expect(world.loadout[0]?.id).toBe('shotgun')
    expect(world.player.slot).toBe(0)
    expect(world.weaponKills.assault_rifle).toBe(rifleKills)
    expect(world.weaponKills.shotgun).toBe(0)

    // Subsequent kills go to shotgun while assault_rifle keeps its earlier kills.
    for (let t = 0; t < SEGMENT; t++) {
      botInput(world, input)
      input.switchWeapon = -1
      input.dev = ''
      quantizeInput(input)
      stepWorld(world, input, FIXED_DT)
    }

    expect(world.weaponKills.assault_rifle).toBe(rifleKills)
    expect(world.weaponKills.shotgun).toBeGreaterThan(0)
    expect(weaponIds.reduce((sum, id) => sum + world.weaponKills[id], 0)).toBe(world.kills)
  })
})
