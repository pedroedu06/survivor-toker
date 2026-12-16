import { describe, expect, test } from 'bun:test'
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
    for (const id of ['ak47', 'scar', 'uzi', 'shotgun_tactical', 'shotgun_short', 'springfield'] as const)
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
})
