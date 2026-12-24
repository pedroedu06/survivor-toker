import { DUPLICATE_COINS, DUPLICATE_GEMS } from '../data/runReward'
import { weaponSkinId } from '../data/unlocks'
import type { ChestItem } from './chestRoll'
import type { MetaSave, MetaStore } from './save'

/** An item that came out of a crate or a store chest. */
export type OpenedItem = ChestItem & {
  /** Already owned: it became this many coins (0 = new). */
  duplicateCoins: number
  /** Gems it gave as well (mythic ones only). */
  duplicateGems: number
}

export type Grant = {
  items: OpenedItem[]
  /** What the repeated ones paid. */
  coins: number
  gems: number
  /** Ownership with the new ones in, for the caller's single `store.save`. */
  owned: Pick<MetaSave, 'ownedWeapons' | 'ownedCards' | 'ownedWeaponSkins'>
}

/**
 * Works out what the player gets for `items`: a new one is unlocked, one already owned (or repeated
 * in the same crate) becomes coins, and gems when mythic. Saves nothing.
 */
export function grantItems(store: MetaStore, rolled: readonly ChestItem[]): Grant {
  // Read from the save itself, not `ownsWeapon`: DEV unlock-all must not turn it all into coins.
  const ownedWeapons = [...store.data.ownedWeapons]
  const ownedCards = [...store.data.ownedCards]
  const ownedWeaponSkins = [...store.data.ownedWeaponSkins]
  /** Adds `id` to `list`. False if it was already there. */
  const unlock = <T>(list: T[], id: T): boolean => {
    if (list.includes(id)) return false
    list.push(id)
    return true
  }
  let coins = 0
  let gems = 0
  const items = rolled.map((item): OpenedItem => {
    const isNew =
      item.kind === 'weapon'
        ? unlock(ownedWeapons, item.weapon)
        : item.kind === 'card'
          ? unlock(ownedCards, item.card)
          : unlock(ownedWeaponSkins, weaponSkinId(item.weapon, item.rarity))
    if (isNew) return { ...item, duplicateCoins: 0, duplicateGems: 0 }
    const duplicateCoins = DUPLICATE_COINS[item.rarity]
    const duplicateGems = DUPLICATE_GEMS[item.rarity]
    coins += duplicateCoins
    gems += duplicateGems
    return { ...item, duplicateCoins, duplicateGems }
  })
  return { items, coins, gems, owned: { ownedWeapons, ownedCards, ownedWeaponSkins } }
}
