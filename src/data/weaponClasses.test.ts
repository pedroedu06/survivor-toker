import { describe, expect, test } from 'bun:test'
import { weaponHasTag } from './cards'
import { characterIndex, getCharacter } from './characters'
import { upgradeFitsWeapon, weaponUpgrades } from './upgrades'
import {
  PRIMARY_CLASSES,
  SLOT_MELEE,
  SLOT_PRIMARY,
  SLOT_SECONDARY,
  slotOf,
  weaponList,
} from './weapons'

describe('weapon classes', () => {
  test('primary guns are typed rifle / smg / lmg / shotgun / sniper', () => {
    const byId = Object.fromEntries(weaponList.map((w) => [w.id, w.weaponClass]))
    expect(byId).toMatchObject({
      assault_rifle: 'rifle',
      smg: 'smg',
      m60: 'lmg',
      shotgun: 'shotgun',
      sniper: 'sniper',
      pistol: 'pistol',
      knife: 'melee',
    })
  })

  test('the slot follows the class', () => {
    for (const w of weaponList) {
      const expected = PRIMARY_CLASSES.includes(w.weaponClass)
        ? SLOT_PRIMARY
        : w.weaponClass === 'pistol'
          ? SLOT_SECONDARY
          : SLOT_MELEE
      expect(slotOf(w)).toBe(expected)
    }
  })

  test('cards, upgrades and the soldier special target classes', () => {
    const shotgun = weaponList.find((w) => w.id === 'shotgun')
    const sniper = weaponList.find((w) => w.id === 'sniper')
    const rifle = weaponList.find((w) => w.id === 'assault_rifle')
    if (!shotgun || !sniper || !rifle) throw new Error('missing weapon')
    const newShotgun = { ...shotgun, id: 'pistol' as const }
    expect(weaponHasTag(newShotgun, 'shotgun')).toBe(true)
    const pierce = weaponUpgrades.find((u) => u.id === 'pierce')
    if (!pierce) throw new Error('missing upgrade')
    expect(upgradeFitsWeapon(pierce, sniper)).toBe(true)
    expect(upgradeFitsWeapon(pierce, rifle)).toBe(false)
    expect(getCharacter('soldier')?.special?.damageBonus.classes).toEqual(['rifle'])
    expect(characterIndex('soldier')).toBe(0)
  })
})
