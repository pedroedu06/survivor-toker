import { createRng } from '../core/rng'
import { type CardId, cardList } from '../data/cards'
import {
  CHEST_ITEM_COUNT,
  CHEST_RARITY_ODDS,
  type ChestId,
  ITEM_RARITY_COLORS,
  ITEM_RARITY_ORDER,
  type ItemRarity,
  MAX_MYTHIC_PER_CHEST,
  type SkinRarity,
} from '../data/store'
import { isSkinRarity, WEAPON_RARITY, weaponsOfTier } from '../data/unlocks'
import { type WeaponId, weaponIds } from '../data/weapons'

/** Everything an opening can show. Nothing rolls character skins. */
export type ChestReward =
  | { kind: 'weapon'; weapon: WeaponId; rarity: ItemRarity }
  | { kind: 'card'; card: CardId; rarity: ItemRarity }
  | { kind: 'weaponSkin'; weapon: WeaponId; rarity: SkinRarity }
  | { kind: 'characterSkin'; rarity: ItemRarity }

function clampUnit(v: number): number {
  if (!(v >= 0)) return 0
  return v >= 1 ? 0.9999999999999999 : v
}

function pickFrom<T>(list: readonly T[], rng: () => number): T {
  const idx = Math.floor(clampUnit(rng()) * list.length)
  return list[Math.min(list.length - 1, Math.max(0, idx))] as T
}

function pickWeighted<T>(entries: readonly { item: T; weight: number }[], rng: () => number): T {
  let total = 0
  for (const e of entries) if (e.weight > 0) total += e.weight
  if (total <= 0) return entries[0]?.item as T
  let roll = clampUnit(rng()) * total
  let lastPositive = entries[0]?.item as T
  for (const e of entries) {
    if (e.weight <= 0) continue
    lastPositive = e.item
    roll -= e.weight
    if (roll < 0) return e.item
  }
  return lastPositive
}

/** What crates and chests roll: weapons, deck cards and (store only) weapon skins. */
export type ChestItem = Extract<ChestReward, { kind: 'weapon' | 'card' | 'weaponSkin' }>

/** Seeded RNG for a store chest opening (uses core mulberry32, never Math.random). */
export function chestRng(seed = Date.now()): () => number {
  return createRng(seed >>> 0).next
}

/** 0..5 rank for sorting (ascending so the best item is revealed last) and reveal intensity. */
export function rewardRank(r: ChestReward): number {
  return ITEM_RARITY_ORDER.indexOf(r.rarity)
}

/** CSS color for a chest reward's rarity. */
export function rewardColor(r: ChestReward): string {
  return ITEM_RARITY_COLORS[r.rarity]
}

/**
 * Pure roll of `count` items, worst first (the best is revealed last). `rng` returns `[0, 1)`. Each
 * item rolls its rarity from `odds`, with at most `MAX_MYTHIC_PER_CHEST` mythics (after that the
 * other rarities keep their relative weights), then what it is. `skins` lets weapon skins in.
 */
export function rollItems(
  count: number,
  odds: Partial<Record<ItemRarity, number>>,
  rng: () => number,
  skins = false,
): ChestItem[] {
  const all = ITEM_RARITY_ORDER.map((item) => ({ item, weight: odds[item] ?? 0 }))
  const noMythic = all.filter((e) => e.item !== 'mythic')
  const items: ChestItem[] = []
  let mythics = 0
  for (let i = 0; i < count; i++) {
    const rarity = pickWeighted(mythics >= MAX_MYTHIC_PER_CHEST ? noMythic : all, rng)
    if (rarity === 'mythic') mythics++
    items.push(rollItem(rarity, rng, skins))
  }
  return items.sort((a, b) => rewardRank(a) - rewardRank(b))
}

/**
 * What a roll of `rarity` gives: a weapon of that tier, a card or a weapon skin of that rarity, even
 * odds among the ones that exist. The weapon itself is always a common item.
 */
function rollItem(rarity: ItemRarity, rng: () => number, skins: boolean): ChestItem {
  const weapons = weaponsOfTier(rarity)
  const cards = cardList.filter((c) => c.rarity === rarity)
  const kinds: ChestItem['kind'][] = []
  if (weapons.length > 0) kinds.push('weapon')
  if (cards.length > 0) kinds.push('card')
  if (skins && isSkinRarity(rarity)) kinds.push('weaponSkin')
  const kind = pickFrom(kinds, rng)
  if (kind === 'weapon') {
    return { kind, weapon: pickFrom(weapons, rng), rarity: WEAPON_RARITY }
  }
  if (kind === 'weaponSkin' && isSkinRarity(rarity)) {
    return { kind, weapon: pickFrom(weaponIds, rng), rarity }
  }
  return { kind: 'card', card: pickFrom(cards, rng).id, rarity }
}

/** The items of a store chest (with weapon skins). */
export function rollChest(id: ChestId, rng: () => number): ChestItem[] {
  return rollItems(CHEST_ITEM_COUNT[id], CHEST_RARITY_ODDS[id], rng, true)
}
