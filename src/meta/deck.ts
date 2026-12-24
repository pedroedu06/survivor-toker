import { type CardId, cardIds, DECK_SIZE, getCard } from '../data/cards'
import type { MetaStore } from './save'

let unlockAll = false

/**
 * DEV (`?debug=1`): every card counts as owned. Nothing is written to `ownedCards`. Set by
 * `main.ts`.
 */
export function setUnlockAllCards(on: boolean) {
  unlockAll = on
}

export function ownsCard(store: MetaStore, id: CardId): boolean {
  return unlockAll || store.data.ownedCards.includes(id)
}

/**
 * Equipped deck card ids, in slot order (a copy; safe to mutate). Cards the player does not own
 * (picked in DEV) are left out.
 */
export function equippedDeck(store: MetaStore): CardId[] {
  return store.data.deck.filter((id) => ownsCard(store, id))
}

/** Owned card ids (a copy). */
export function ownedCards(store: MetaStore): CardId[] {
  return cardIds.filter((id) => ownsCard(store, id))
}

export type EquipCardResult = 'equipped' | 'already' | 'full' | 'not-owned'

/**
 * Adds an owned card to the deck (first free slot) and saves. Never duplicates a card and never
 * goes past `DECK_SIZE`.
 */
export function equipCard(store: MetaStore, id: CardId): EquipCardResult {
  if (!getCard(id) || !ownsCard(store, id)) return 'not-owned'
  const deck = equippedDeck(store)
  if (deck.includes(id)) return 'already'
  if (deck.length >= DECK_SIZE) return 'full'
  void store.save({ deck: [...deck, id] })
  return 'equipped'
}

/** Removes a card from the deck (the others keep their order) and saves. False if absent. */
export function unequipCard(store: MetaStore, id: CardId): boolean {
  const deck = equippedDeck(store)
  if (!deck.includes(id)) return false
  void store.save({ deck: deck.filter((c) => c !== id) })
  return true
}
