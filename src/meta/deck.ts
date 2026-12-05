import { type CardId, DECK_SIZE, getCard } from '../data/cards'
import type { MetaStore } from './save'

/** Equipped deck card ids, in slot order (a copy; safe to mutate). */
export function equippedDeck(store: MetaStore): CardId[] {
  return [...store.data.deck]
}

/** Owned card ids (a copy). */
export function ownedCards(store: MetaStore): CardId[] {
  return [...store.data.ownedCards]
}

export type EquipCardResult = 'equipped' | 'already' | 'full' | 'not-owned'

/**
 * Adds an owned card to the deck (first free slot) and saves. Never duplicates a card and never
 * goes past `DECK_SIZE`.
 */
export function equipCard(store: MetaStore, id: CardId): EquipCardResult {
  if (!getCard(id) || !store.data.ownedCards.includes(id)) return 'not-owned'
  const deck = store.data.deck
  if (deck.includes(id)) return 'already'
  if (deck.length >= DECK_SIZE) return 'full'
  void store.save({ deck: [...deck, id] })
  return 'equipped'
}

/** Removes a card from the deck (the others keep their order) and saves. False if absent. */
export function unequipCard(store: MetaStore, id: CardId): boolean {
  const deck = store.data.deck
  if (!deck.includes(id)) return false
  void store.save({ deck: deck.filter((c) => c !== id) })
  return true
}
