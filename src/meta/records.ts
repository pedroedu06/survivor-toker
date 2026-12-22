import type { DifficultyId } from '../data/modes'
import type { MetaStore } from './save'

/** Highest round reached on a difficulty (0 = never played). */
export function bestRound(store: MetaStore, difficulty: DifficultyId): number {
  return store.data.bestRounds[difficulty] ?? 0
}

/** Keeps `round` if it beats the difficulty's record. True when it did. */
export function recordRound(store: MetaStore, difficulty: DifficultyId, round: number): boolean {
  if (!Number.isInteger(round) || round <= bestRound(store, difficulty)) return false
  void store.save({ bestRounds: { ...store.data.bestRounds, [difficulty]: round } })
  return true
}
