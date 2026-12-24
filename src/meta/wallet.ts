import type { MetaStore } from './save'

/**
 * Persistent wallet (lobby coins and gems). Named `walletCoins` / `walletGems` in code so they are
 * never confused with the run coins (`world.coins`, only inside a run). Both are earned
 * from the run's crate (`meta/runCrate.ts`).
 */
export function walletCoins(store: MetaStore): number {
  return store.data.walletCoins
}

export function setWalletCoins(store: MetaStore, coins: number): Promise<void> {
  return store.save({ walletCoins: coins })
}

export function walletGems(store: MetaStore): number {
  return store.data.walletGems
}

export function setWalletGems(store: MetaStore, gems: number): Promise<void> {
  return store.save({ walletGems: gems })
}
