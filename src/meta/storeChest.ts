import type { ChestDef } from '../data/store'
import { chestRng, rollChest } from './chestRoll'
import { grantItems, type OpenedItem } from './grantItems'
import type { MetaStore } from './save'

/**
 * Buys and opens a store chest: pays the gems, rolls it, grants everything (repeated items pay
 * back, see `grantItems`) and saves it all in one write. Null when the gems are not enough.
 * `free` = DEV: opens without paying when short of gems.
 */
export function buyStoreChest(
  store: MetaStore,
  chest: ChestDef,
  free = false,
  seed = Date.now(),
): OpenedItem[] | null {
  const { walletCoins, walletGems } = store.data
  const enough = walletGems >= chest.price
  if (!enough && !free) return null
  const grant = grantItems(store, rollChest(chest.id, chestRng(seed)))
  void store.save({
    walletCoins: walletCoins + grant.coins,
    walletGems: walletGems - (enough ? chest.price : 0) + grant.gems,
    ...grant.owned,
  })
  return grant.items
}
