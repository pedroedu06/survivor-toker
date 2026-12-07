import { isModLevel, modPrice, weaponLevel } from '../data/weaponMods'
import type { WeaponId } from '../data/weapons'
import type { MetaStore } from './save'
import { weaponXp } from './weaponXp'

/** Mod-slot levels bought for a weapon (ascending; a copy). */
export function ownedMods(store: MetaStore, id: WeaponId): number[] {
  return (store.data.ownedMods[id] ?? []).slice()
}

export function ownsMod(store: MetaStore, id: WeaponId, level: number): boolean {
  return store.data.ownedMods[id]?.includes(level) ?? false
}

export type ModPurchaseResult = 'ok' | 'owned' | 'locked' | 'invalid' | 'insufficient'

/**
 * Buys the mod slot at `level` for a weapon with wallet coins. The weapon must have reached that
 * level first ('locked' otherwise). Coins and ownership are saved in one write.
 */
export function buyWeaponMod(store: MetaStore, id: WeaponId, level: number): ModPurchaseResult {
  if (!isModLevel(level)) return 'invalid'
  if (ownsMod(store, id, level)) return 'owned'
  if (weaponLevel(weaponXp(store, id)) < level) return 'locked'
  const price = modPrice(level)
  const coins = store.data.walletCoins
  if (coins < price) return 'insufficient'
  void store.save({
    walletCoins: coins - price,
    ownedMods: { ...store.data.ownedMods, [id]: [...ownedMods(store, id), level] },
  })
  return 'ok'
}
