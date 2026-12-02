import type { MetaStore } from './save'

/**
 * Persistent wallet (lobby coins). Named `walletCoins` in code so it is never confused with the
 * run coins (`world.coins`, only inside a run). No earning rule yet (comes with the modes and
 * the Reward Crate): only read and saved.
 */
export function walletCoins(store: MetaStore): number {
  return store.data.walletCoins
}

export function setWalletCoins(store: MetaStore, coins: number): Promise<void> {
  return store.save({ walletCoins: coins })
}
