import { STARTER_WEAPONS } from '../data/unlocks'
import { getWeapon, SLOT_COUNT, slotOf, type WeaponId } from '../data/weapons'
import type { MetaStore } from './save'
import { ownsWeapon } from './weaponsOwned'

/**
 * Equipped weapon ids in slot order [primary, secondary, melee] (a copy; safe to mutate). A slot
 * whose weapon is not owned (picked in DEV, or from before weapons were locked) gives its starter.
 */
export function equippedLoadout(store: MetaStore): WeaponId[] {
  return store.data.loadout.map((id, slot) =>
    ownsWeapon(store, id) ? id : (STARTER_WEAPONS[slot] ?? id),
  )
}

/**
 * Equips `id` in `slot` (0 primary, 1 secondary, 2 melee) and saves through the store's queued
 * write. Throws if the slot is out of range, or the weapon is not owned or does not
 * belong in that slot.
 */
export function setEquippedSlot(store: MetaStore, slot: number, id: WeaponId): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) {
    throw new RangeError(`Invalid loadout slot: ${slot}`)
  }
  const def = getWeapon(id)
  if (!def || slotOf(def) !== slot) {
    throw new Error(`Weapon "${id}" does not fit loadout slot ${slot}`)
  }
  if (!ownsWeapon(store, def.id)) throw new Error(`Weapon "${id}" is not owned`)
  const loadout = [...store.data.loadout]
  loadout[slot] = def.id
  void store.save({ loadout })
}
