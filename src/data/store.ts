import { RARITIES } from './box'

/**
 * [provisional] Lobby store (see "Store" under "Lobby" in DESIGN.md). Skins do not
 * exist yet: the screen shows the game's trooper. Chests give weapons and deck cards, saved by
 * `meta/storeChest.ts`. Prices are in wallet
 * **gems** (user request 2026-12-06: gems buy skins and crates; coins unlock characters and weapon
 * mods). v1 has no real money.
 */
export type SkinRarity = 'common' | 'uncommon' | 'epic' | 'legendary'

export const SKIN_RARITIES: Record<SkinRarity, { color: string; price: number }> = {
  common: { color: '#9aa3ad', price: 150 },
  uncommon: { color: '#3ecf6e', price: 300 },
  epic: { color: '#b45cff', price: 750 },
  legendary: { color: '#ffb300', price: 1500 },
}

/** The featured daily skin (big card beside the grid). */
export const FEATURED_SKIN: SkinRarity = 'legendary'

/** The daily grid, 3 columns x 2 rows: 2 epic, 2 uncommon, 2 common. */
export const DAILY_SKIN_SLOTS: readonly SkinRarity[] = [
  'epic',
  'uncommon',
  'common',
  'epic',
  'uncommon',
  'common',
]

/** Local hour (device clock) when the daily offers change. */
export const STORE_REFRESH_HOUR = 21

export type DailySkinOffer = {
  /** -1 = the featured card, 0.. = position in the grid. */
  slot: number
  rarity: SkinRarity
  price: number
}

export type ChestId = 'chest_common' | 'chest_uncommon' | 'chest_epic' | 'chest_legendary'

/** Models: `art/props/reward_chest_<rarity>.glb` (same rarity colors as the skins). */
export type ChestDef = { id: ChestId; rarity: SkinRarity; price: number }

/** [provisional] Reward Crates on sale, priced in gems. */
export const STORE_CHESTS: readonly ChestDef[] = [
  { id: 'chest_common', rarity: 'common', price: 100 },
  { id: 'chest_uncommon', rarity: 'uncommon', price: 250 },
  { id: 'chest_epic', rarity: 'epic', price: 500 },
  { id: 'chest_legendary', rarity: 'legendary', price: 1000 },
]

/** Unified rarity scale for items rolled from Reward Crates. */
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary' | 'mythic'

export const ITEM_RARITY_ORDER: readonly ItemRarity[] = [
  'common',
  'uncommon',
  'rare',
  'epic',
  'legendary',
  'mythic',
]

export const ITEM_RARITY_COLORS: Record<ItemRarity, string> = {
  common: SKIN_RARITIES.common.color,
  uncommon: SKIN_RARITIES.uncommon.color,
  rare: RARITIES.rare.color,
  epic: SKIN_RARITIES.epic.color,
  legendary: SKIN_RARITIES.legendary.color,
  mythic: RARITIES.mythic.color,
}

/** [provisional] Items per chest. */
export const CHEST_ITEM_COUNT: Record<ChestId, number> = {
  chest_common: 3,
  chest_uncommon: 5,
  chest_epic: 7,
  chest_legendary: 9,
}

/** % per item; rarities a crate cannot give are left out (its floor). Sums to 100. */
export const CHEST_RARITY_ODDS: Record<ChestId, Partial<Record<ItemRarity, number>>> = {
  chest_common: { common: 55, uncommon: 28, rare: 12, epic: 4, legendary: 0.9, mythic: 0.1 },
  chest_uncommon: { uncommon: 60, rare: 27, epic: 10, legendary: 2.6, mythic: 0.4 },
  chest_epic: { epic: 75, legendary: 22, mythic: 3 },
  chest_legendary: { epic: 55, legendary: 35, mythic: 10 },
}

/** Mythic items one crate can give at most (user request 2026-12-07): later rolls skip mythic. */
export const MAX_MYTHIC_PER_CHEST = 1

const HOUR = 3_600_000
const DAY = 24 * HOUR

/**
 * Store day of a moment: changes at `STORE_REFRESH_HOUR` local time. `offsetMin` is
 * `Date#getTimezoneOffset()` (minutes behind UTC), passed in so tests do not depend on the machine.
 */
export function storeDay(ms: number, offsetMin: number): number {
  const local = ms - offsetMin * 60_000
  return Math.floor((local - STORE_REFRESH_HOUR * HOUR) / DAY)
}

/** Milliseconds until the next refresh (always > 0). */
export function msUntilRefresh(ms: number, offsetMin: number): number {
  const local = ms - offsetMin * 60_000
  const next = (storeDay(ms, offsetMin) + 1) * DAY + STORE_REFRESH_HOUR * HOUR
  return next - local
}

/**
 * The daily offers: the featured skin first, then the grid. Placeholder skins (all the game's
 * trooper) until real skins exist; the rotation and its 21:00 countdown already work.
 */
export function dailySkinOffers(): DailySkinOffer[] {
  const offer = (rarity: SkinRarity, slot: number) => ({
    slot,
    rarity,
    price: SKIN_RARITIES[rarity].price,
  })
  return [offer(FEATURED_SKIN, -1), ...DAILY_SKIN_SLOTS.map((r, i) => offer(r, i))]
}
