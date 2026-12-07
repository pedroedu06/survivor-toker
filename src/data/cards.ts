import type { Rarity } from './box'
import type { WeaponDef } from './weapons'

/**
 * [provisional] Deck cards (see "Cards and build" and "Arsenal" in DESIGN.md, list in
 * agents/CARDS.md). The player equips up to `DECK_SIZE` of the cards they own in the Arsenal;
 * the run starts with them and their effects last the whole run. Rarity colors come from
 * `RARITIES` (`data/box.ts`).
 */
export type CardId =
  | 'damage_common'
  | 'shotgun_area_common'
  | 'fire_rate_common'
  | 'damage_rare'
  | 'shotgun_area_rare'
  | 'melee_speed_rare'
  | 'damage_epic'
  | 'shotgun_area_epic'
  | 'melee_damage_epic'
  | 'damage_legendary'
  | 'shotgun_area_legendary'
  | 'smg_damage_legendary'
  | 'ignore_armor_mythic'

/**
 * What an effect changes:
 * - `damage`: damage per hit (projectile or melee swing);
 * - `blastDamage`: explosion (area) damage, the shotgun's blast;
 * - `fireRate`: shots per second; on a melee weapon, swings per second (attack speed);
 * - `ignoreArmor`: armored zombies spawn without the extra health their armor gives (`value` unused).
 */
export type CardStat = 'damage' | 'blastDamage' | 'fireRate' | 'ignoreArmor'

/**
 * A weapon tag an effect may require: a weapon class (`shotgun`, `smg`, `rifle`, ...), a weapon id
 * or its kind (`gun`, `melee`). Cards should target classes, so new weapons of a class get them.
 * See `weaponHasTag`.
 */
export type CardTag = string

export type CardEffect = {
  stat: CardStat
  /** `increased`: +value as a fraction (0.1 = +10%), adds with every other `increased` of the stat. */
  op: 'increased' | 'flag'
  value: number
  /** Only applies while the held weapon has this tag. Missing = every weapon. */
  requiresTag?: CardTag
}

export type CardDef = {
  id: CardId
  rarity: Rarity
  effects: readonly CardEffect[]
}

/** Cards equipped at once (one deck). */
export const DECK_SIZE = 5

const inc = (stat: CardStat, value: number, requiresTag?: CardTag): CardEffect =>
  requiresTag ? { stat, op: 'increased', value, requiresTag } : { stat, op: 'increased', value }

/** Every card, in a fixed order (the index goes into the checksum: append, never reorder). */
export const cardList: readonly CardDef[] = [
  { id: 'damage_common', rarity: 'common', effects: [inc('damage', 0.1)] },
  { id: 'shotgun_area_common', rarity: 'common', effects: [inc('blastDamage', 0.15, 'shotgun')] },
  { id: 'fire_rate_common', rarity: 'common', effects: [inc('fireRate', 0.05)] },
  { id: 'damage_rare', rarity: 'rare', effects: [inc('damage', 0.15)] },
  { id: 'shotgun_area_rare', rarity: 'rare', effects: [inc('blastDamage', 0.2, 'shotgun')] },
  { id: 'melee_speed_rare', rarity: 'rare', effects: [inc('fireRate', 0.1, 'melee')] },
  { id: 'damage_epic', rarity: 'epic', effects: [inc('damage', 0.2)] },
  { id: 'shotgun_area_epic', rarity: 'epic', effects: [inc('blastDamage', 0.25, 'shotgun')] },
  { id: 'melee_damage_epic', rarity: 'epic', effects: [inc('damage', 0.2, 'melee')] },
  { id: 'damage_legendary', rarity: 'legendary', effects: [inc('damage', 0.25)] },
  {
    id: 'shotgun_area_legendary',
    rarity: 'legendary',
    effects: [inc('blastDamage', 0.3, 'shotgun')],
  },
  { id: 'smg_damage_legendary', rarity: 'legendary', effects: [inc('damage', 0.2, 'smg')] },
  {
    id: 'ignore_armor_mythic',
    rarity: 'mythic',
    effects: [{ stat: 'ignoreArmor', op: 'flag', value: 1 }],
  },
]

export const cardIds: readonly CardId[] = cardList.map((c) => c.id)

const byId = new Map<string, CardDef>(cardList.map((c) => [c.id, c]))

export function getCard(id: string): CardDef | undefined {
  return byId.get(id)
}

/** Definition of a known id (throws on an unknown one: callers validate first). */
export function cardById(id: CardId): CardDef {
  const def = byId.get(id)
  if (!def) throw new Error(`Unknown card: ${id}`)
  return def
}

/** Position in `cardList` (checksum). */
export function cardIndex(id: CardId): number {
  return cardIds.indexOf(id)
}

/**
 * [provisional] Cards the player owns until there is a way to obtain them (crate, boss, store):
 * all of them, so every card can be tested. The save still keeps its own owned list.
 */
export const starterCards: readonly CardId[] = cardIds

/** A weapon's tags: its id and its kind. */
export function weaponHasTag(w: WeaponDef, tag: CardTag): boolean {
  return w.weaponClass === tag || w.id === tag || w.kind === tag
}

/**
 * Sum of the `increased` values of `stat` in `deck` that apply to `w` (0 = no bonus).
 * Loops over at most `DECK_SIZE` cards; no allocation (called per shot).
 */
export function deckIncreased(deck: readonly CardDef[], stat: CardStat, w: WeaponDef): number {
  let sum = 0
  for (const card of deck) {
    for (const e of card.effects) {
      if (e.stat !== stat || e.op !== 'increased') continue
      if (e.requiresTag !== undefined && !weaponHasTag(w, e.requiresTag)) continue
      sum += e.value
    }
  }
  return sum
}

/** True if any card in `deck` has the `stat` flag. */
export function deckHasFlag(deck: readonly CardDef[], stat: CardStat): boolean {
  for (const card of deck) {
    for (const e of card.effects) if (e.stat === stat && e.op === 'flag') return true
  }
  return false
}

/**
 * Validates a list of card ids: known ids only, no duplicates, at most `max` entries, and
 * (when given) only ids in `owned`. Bad entries are dropped; order is kept.
 */
export function sanitizeDeck(raw: unknown, owned?: readonly CardId[], max = DECK_SIZE): CardId[] {
  const out: CardId[] = []
  if (!Array.isArray(raw)) return out
  for (const v of raw) {
    if (out.length >= max) break
    const def = typeof v === 'string' ? getCard(v) : undefined
    if (!def || out.includes(def.id)) continue
    if (owned && !owned.includes(def.id)) continue
    out.push(def.id)
  }
  return out
}
