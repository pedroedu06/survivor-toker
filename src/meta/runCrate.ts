import type { DifficultyId } from '../data/modes'
import {
  CRATE_ITEM_COUNT,
  CRATE_RARITY_ODDS,
  type CrateRarity,
  crateReward,
} from '../data/runReward'
import { type ChestItem, chestRng, rollItems } from './chestRoll'
import { grantItems, type OpenedItem } from './grantItems'
import type { MetaStore } from './save'

/**
 * The run's crate (user 2026-12-24): queued in the save when the run ends, opened in the lobby.
 * Its content is rolled only when it opens, from the seed kept with it, and is granted in the same
 * write that takes it out of the queue: closing the app at any point neither loses nor repeats it.
 */
export type PendingCrate = { rarity: CrateRarity; coins: number; gems: number; seed: number }

export type OpenedCrate = {
  rarity: CrateRarity
  coins: number
  gems: number
  /** Worst first. */
  items: OpenedItem[]
}

/**
 * Keeps the crate of a finished run for the lobby, with the gems found in it. False if the run was too
 * short for one: then those gems go straight to the wallet.
 */
export function queueCrate(
  store: MetaStore,
  difficulty: DifficultyId | null,
  round: number,
  kills: number,
  seed = Date.now(),
  foundGems = 0,
): boolean {
  const reward = crateReward(difficulty, round, kills, foundGems)
  if (!reward) {
    if (foundGems > 0) void store.save({ walletGems: store.data.walletGems + foundGems })
    return false
  }
  const crate: PendingCrate = { ...reward, seed: seed >>> 0 }
  void store.save({ pendingCrates: [...store.data.pendingCrates, crate] })
  return true
}

export function hasPendingCrate(store: MetaStore): boolean {
  return store.data.pendingCrates.length > 0
}

/** Pure roll of a crate's items, worst first. `rng` returns `[0, 1)`. */
export function rollRunCrate(rarity: CrateRarity, rng: () => number): ChestItem[] {
  return rollItems(CRATE_ITEM_COUNT[rarity], CRATE_RARITY_ODDS[rarity], rng)
}

/** Opens the oldest waiting crate: rolls it, grants everything and saves. Null if there is none. */
export function openNextCrate(store: MetaStore): OpenedCrate | null {
  const [crate, ...rest] = store.data.pendingCrates
  if (!crate) return null
  const grant = grantItems(store, rollRunCrate(crate.rarity, chestRng(crate.seed)))
  void store.save({
    pendingCrates: rest,
    walletCoins: store.data.walletCoins + crate.coins + grant.coins,
    walletGems: store.data.walletGems + crate.gems + grant.gems,
    ...grant.owned,
  })
  return { rarity: crate.rarity, coins: crate.coins, gems: crate.gems, items: grant.items }
}
