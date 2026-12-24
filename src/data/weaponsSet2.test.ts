import { describe, expect, test } from 'bun:test'
import { dailyBoxPool } from '../core/boxPool'
import { modIndex, modsFor } from './weaponMods'
import { slotOf, weaponById, weaponIndex, weaponList } from './weapons'

describe('second weapon set', () => {
  test('stats the user asked for', () => {
    const rifle = weaponById('assault_rifle')
    const ak = weaponById('ak47')
    expect(ak.damage).toBeGreaterThan(rifle.damage)
    expect(ak.fireRate).toBeLessThan(rifle.fireRate)
    expect(weaponById('shotgun_tactical').magSize).toBe(8)
    const shotgun = weaponById('shotgun')
    const short = weaponById('shotgun_short')
    expect(short.magSize).toBe(5)
    expect(short.damage).toBeGreaterThan(shotgun.damage)
    // Short range: wider fan, shots die sooner.
    expect(short.pelletFanDeg).toBeGreaterThan(shotgun.pelletFanDeg)
    expect(short.projectileLifetime).toBeLessThan(shotgun.projectileLifetime)
    expect(weaponById('uzi').magSize).toBe(25)
    expect(weaponById('m1911').damage).toBeLessThan(weaponById('pistol').damage)
    expect(weaponById('revolver').magSize).toBe(8)
    const spring = weaponById('springfield')
    expect(spring.magSize).toBe(5)
    expect(spring.reloadTime).toBeGreaterThan(weaponById('sniper').reloadTime)
  })

  test('slots follow the class', () => {
    expect(slotOf(weaponById('m1911'))).toBe(1)
    expect(slotOf(weaponById('revolver'))).toBe(1)
    for (const id of [
      'ak47',
      'scar',
      'uzi',
      'shotgun_tactical',
      'shotgun_short',
      'springfield',
    ] as const)
      expect(slotOf(weaponById(id))).toBe(0)
  })

  test('old weapons keep their index (replays)', () => {
    expect(weaponList.slice(0, 8).map((w) => w.id)).toEqual([
      'pistol',
      'assault_rifle',
      'smg',
      'shotgun',
      'sniper',
      'knife',
      'katana',
      'axe',
    ])
    expect(weaponIndex('springfield')).toBe(15)
  })

  test('cutlass: appended melee weapon (replays keep the old indices)', () => {
    const c = weaponById('cutlass')
    expect(c.kind).toBe('melee')
    expect(slotOf(c)).toBe(2)
    expect(weaponIndex('cutlass')).toBe(16)
    // Between the knife and the katana.
    expect(c.fireRate).toBeGreaterThan(weaponById('katana').fireRate)
    expect(c.damage).toBeGreaterThan(weaponById('knife').damage)
  })

  test('pickaxe: the heaviest and slowest melee, narrow arc, joins the box', () => {
    const w = weaponById('pickaxe')
    expect(slotOf(w)).toBe(2)
    expect(weaponIndex('pickaxe')).toBe(18)
    expect(modsFor(w).map((m) => m.level)).toEqual([10, 20, 30, 40, 50])
    for (const o of weaponList) {
      if (o.kind !== 'melee' || o.id === 'pickaxe') continue
      expect(o.damage).toBeLessThan(w.damage)
      expect(o.fireRate).toBeGreaterThan(w.fireRate)
      expect(o.meleeArcDeg).toBeGreaterThan(w.meleeArcDeg)
    }
    // The hit comes before the next swing can start.
    expect(w.hitDelay).toBeLessThan(1 / w.fireRate)
    const days = Array.from({ length: 200 }, (_, i) => dailyBoxPool(20000 + i))
    expect(days.some((pool) => pool.some((e) => e.weapon === 'pickaxe'))).toBe(true)
    // Appended after the M60's, so logged runs keep their mod indices.
    expect(modIndex('pickaxe_tip')).toBe(modIndex('lmg_barrel') + 1)
    expect(modIndex('lmg_belt')).toBe(modIndex('cutlass_crew') + 1)
  })

  test('M60: light machine gun, 60 rounds, primary, appended, enters the box', () => {
    const w = weaponById('m60')
    expect(w.weaponClass).toBe('lmg')
    expect(w.magSize).toBe(60)
    expect(slotOf(w)).toBe(0)
    expect(weaponIndex('m60')).toBe(17)
    expect(modsFor(w)).toHaveLength(10)
    // The slowest reload of all.
    expect(w.reloadTime).toBe(4.5)
    for (const o of weaponList) if (o.id !== 'm60') expect(o.reloadTime).toBeLessThan(w.reloadTime)
    const days = Array.from({ length: 60 }, (_, d) => dailyBoxPool(20000 + d))
    expect(days.some((pool) => pool.some((e) => e.weapon === 'm60'))).toBe(true)
  })
})
