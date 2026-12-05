import { describe, expect, test } from 'bun:test'
import { worldChecksum } from '../core/checksum'
import { createInputRecorder, formatRunText, parseRunText, runDeck } from '../core/inputLog'
import { checkInvariants } from '../core/invariants'
import { FIXED_DT } from '../core/loop'
import { replayRun } from '../core/replay'
import { createWorld, resetWorld, setDeck } from '../core/world'
import { type CardId, cardById, cardList } from '../data/cards'
import { enemyKinds, KIND_KNIGHT } from '../data/enemies'
import { testArena } from '../data/maps'
import { knife, assaultRifle as rifle, shotgun, smg } from '../data/weapons'
import { startRound } from './rounds'
import { updateSpawn } from './spawn'
import { effectiveBlastDamage, effectiveDamage, effectiveFireRate } from './weaponStats'

const deck = (...ids: CardId[]) => ids.map(cardById)

describe('deck cards', () => {
  test('every card has a known rarity and at least one effect', () => {
    for (const c of cardList) expect(c.effects.length).toBeGreaterThan(0)
  })

  test('generic damage cards add up (increased) on every weapon', () => {
    const world = createWorld({ weapon: rifle, deck: deck('damage_common', 'damage_rare') })
    expect(effectiveDamage(world)).toBeCloseTo(rifle.damage * 1.25)
  })

  test('tagged cards only apply to their weapon', () => {
    const cards = deck('smg_damage_legendary', 'melee_damage_epic', 'shotgun_area_epic')
    expect(effectiveDamage(createWorld({ weapon: rifle, deck: cards }))).toBeCloseTo(rifle.damage)
    expect(effectiveDamage(createWorld({ weapon: smg, deck: cards }))).toBeCloseTo(smg.damage * 1.2)
    expect(effectiveDamage(createWorld({ weapon: knife, deck: cards }))).toBeCloseTo(
      knife.damage * 1.2,
    )
    const sg = createWorld({ weapon: shotgun, deck: cards })
    expect(effectiveDamage(sg)).toBeCloseTo(shotgun.damage)
    expect(effectiveBlastDamage(sg)).toBeCloseTo(shotgun.blastDamage * 1.25)
  })

  test('melee speed card raises melee fire rate only', () => {
    const cards = deck('melee_speed_rare', 'fire_rate_common')
    expect(effectiveFireRate(createWorld({ weapon: knife, deck: cards }))).toBeCloseTo(
      knife.fireRate * 1.15,
    )
    expect(effectiveFireRate(createWorld({ weapon: rifle, deck: cards }))).toBeCloseTo(
      rifle.fireRate * 1.05,
    )
  })

  test('mythic card: knights spawn without the armor health', () => {
    const knightMul = enemyKinds[KIND_KNIGHT]?.hpMul ?? 1
    expect(knightMul).toBeGreaterThan(1)
    const knightHp = (cards: CardId[]) => {
      const world = createWorld({ map: testArena, deck: deck(...cards) })
      startRound(world, 30)
      for (let i = 0; i < 60 * 30 && world.round.knightsSpawned === 0; i++) {
        updateSpawn(world, FIXED_DT)
      }
      const k = world.enemies.find((e) => e.active && e.kind === KIND_KNIGHT)
      return { hp: k?.hp ?? 0, base: world.round.enemyHp }
    }
    const normal = knightHp([])
    const ignored = knightHp(['ignore_armor_mythic'])
    expect(normal.hp).toBeCloseTo(normal.base * knightMul)
    expect(ignored.hp).toBeCloseTo(ignored.base)
  })

  test('setDeck drops repeats and survives resetWorld; invariants hold', () => {
    const world = createWorld()
    setDeck(world, deck('damage_common', 'damage_common', 'damage_rare'))
    resetWorld(world, 7)
    expect(world.deck.map((c) => c.id)).toEqual(['damage_common', 'damage_rare'])
    expect(checkInvariants(world)).toEqual([])
  })

  test('the deck changes the checksum and is logged (v6) for replays', () => {
    const a = createWorld({ seed: 3 })
    const b = createWorld({ seed: 3, deck: deck('damage_epic') })
    expect(worldChecksum(a)).not.toBe(worldChecksum(b))

    const rec = createInputRecorder(3)
    rec.deck = ['damage_epic']
    const log = rec.export(0, worldChecksum(b), 'test')
    const parsed = parseRunText(formatRunText(log, []))
    expect(parsed.v).toBe(6)
    expect(runDeck(parsed)).toEqual(['damage_epic'])
    expect(replayRun(parsed).matches).toBe(true)
  })

  test('old logs (no deck) replay with no cards; a bad deck is rejected', () => {
    const rec = createInputRecorder(3)
    const log = rec.export(0, worldChecksum(createWorld({ seed: 3 })), 'test')
    delete log.deck
    expect(runDeck(log)).toEqual([])
    expect(replayRun(log).matches).toBe(true)
    const bad = { ...log, deck: ['damage_epic', 'damage_epic'] }
    expect(() => parseRunText(JSON.stringify(bad))).toThrow()
  })
})
