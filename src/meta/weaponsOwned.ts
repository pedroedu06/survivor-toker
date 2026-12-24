import { STARTER_WEAPONS, weaponPrice } from '../data/unlocks'
import { getWeapon, type WeaponId } from '../data/weapons'
import type { MetaStore } from './save'

let unlockAll = false

/**
 * DEV (`?debug=1`): every weapon counts as owned, without coins or crates. Nothing is written to
 * `ownedWeapons`. Set by `main.ts`.
 */
export function setUnlockAllWeapons(on: boolean) {
  unlockAll = on
}

/** True when the player owns `id` (starters always; others from crates or bought; all in DEV). */
export function ownsWeapon(store: MetaStore, id: WeaponId): boolean {
  return unlockAll || STARTER_WEAPONS.includes(id) || store.data.ownedWeapons.includes(id)
}

export type WeaponPurchaseResult = 'ok' | 'owned' | 'invalid' | 'insufficient'

/** Buys a weapon with wallet coins. Coins and ownership are saved in one write. */
export function buyWeapon(store: MetaStore, id: WeaponId): WeaponPurchaseResult {
  if (!getWeapon(id)) return 'invalid'
  if (ownsWeapon(store, id)) return 'owned'
  const price = weaponPrice(id)
  const coins = store.data.walletCoins
  if (coins < price) return 'insufficient'
  void store.save({
    walletCoins: coins - price,
    ownedWeapons: [...store.data.ownedWeapons, id],
  })
  return 'ok'
}
