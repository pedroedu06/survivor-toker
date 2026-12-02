import { getWeapon, SLOT_COUNT, slotOf, type WeaponId } from '../data/weapons'
import type { MetaStore } from './save'

/** Equipped weapon ids in slot order [primary, secondary, melee] (a copy; safe to mutate). */
export function equippedLoadout(store: MetaStore): WeaponId[] {
  return [...store.data.loadout]
}

/**
 * Equips `id` in `slot` (0 primary, 1 secondary, 2 melee) and saves through the store's queued
 * write. Throws if the slot is out of range or the weapon does not belong in that slot.
 */
export function setEquippedSlot(store: MetaStore, slot: number, id: WeaponId): void {
  if (!Number.isInteger(slot) || slot < 0 || slot >= SLOT_COUNT) {
    throw new RangeError(`Invalid loadout slot: ${slot}`)
  }
  const def = getWeapon(id)
  if (!def || slotOf(def) !== slot) {
    throw new Error(`Weapon "${id}" does not fit loadout slot ${slot}`)
  }
  const loadout = [...store.data.loadout]
  loadout[slot] = def.id
  void store.save({ loadout })
}
