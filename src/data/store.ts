/**
 * [provisional] Lobby store (see "Store" under "Lobby" in DESIGN.md). Skins and Reward Crates do
 * not exist yet: the screen shows the game's trooper and the chest models, and buying is
 * "Em breve". Prices are in wallet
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

/** [provisional] Reward Crates on sale, priced in gems (pictures of the models; opening comes later). */
export const STORE_CHESTS: readonly ChestDef[] = [
  { id: 'chest_common', rarity: 'common', price: 100 },
  { id: 'chest_uncommon', rarity: 'uncommon', price: 250 },
  { id: 'chest_epic', rarity: 'epic', price: 500 },
  { id: 'chest_legendary', rarity: 'legendary', price: 1000 },
]

/** What a chest can give. [open] The user is still defining the items. */
export type ChestDropKind = 'weapon' | 'card' | 'skin'

/** One line of a chest's odds: `chance` in % (0..100), or null while not defined yet ("??%"). */
export type ChestDrop = { kind: ChestDropKind; chance: number | null }

/**
 * [open] Contents and odds of each chest, shown on the chest detail screen. The user has not
 * defined the items or the chances yet: every line is a placeholder with `chance: null`. Fill the
 * numbers here (no UI change needed); per chest they should add up to 100.
 */
export const CHEST_DROPS: Record<ChestId, readonly ChestDrop[]> = {
  chest_common: [
    { kind: 'weapon', chance: null },
    { kind: 'card', chance: null },
    { kind: 'skin', chance: null },
  ],
  chest_uncommon: [
    { kind: 'weapon', chance: null },
    { kind: 'card', chance: null },
    { kind: 'skin', chance: null },
  ],
  chest_epic: [
    { kind: 'weapon', chance: null },
    { kind: 'card', chance: null },
    { kind: 'skin', chance: null },
  ],
  chest_legendary: [
    { kind: 'weapon', chance: null },
    { kind: 'card', chance: null },
    { kind: 'skin', chance: null },
  ],
}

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
