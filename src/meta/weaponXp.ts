import type { WeaponId } from '../data/weapons'
import type { MetaStore } from './save'

/** Total accumulated XP of a weapon id (0 if it never earned any). */
export function weaponXp(store: MetaStore, id: WeaponId): number {
  return store.data.weaponXp[id] ?? 0
}

/** Total XP of every weapon that has any (a copy; safe to mutate). */
export function allWeaponXp(store: MetaStore): Partial<Record<WeaponId, number>> {
  return { ...store.data.weaponXp }
}

/**
 * Adds `amount` XP to a weapon id and saves through the store's queued write. A non-positive or
 * non-finite amount is ignored; an unknown id is dropped by the save migration.
 */
export function addWeaponXp(store: MetaStore, id: WeaponId, amount: number): void {
  if (!Number.isFinite(amount) || amount <= 0) return
  const total = weaponXp(store, id) + amount
  if (!Number.isFinite(total)) return
  void store.save({ weaponXp: { ...store.data.weaponXp, [id]: total } })
}
