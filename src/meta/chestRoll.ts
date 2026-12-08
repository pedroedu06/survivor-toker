import { createRng } from '../core/rng'
import { type CardDef, type CardId, cardList } from '../data/cards'
import {
  CHEST_GUARANTEE,
  CHEST_ITEM_COUNT,
  CHEST_RARITY_ODDS,
  type ChestId,
  type ChestItemKind,
  ITEM_RARITY_COLORS,
  ITEM_RARITY_ORDER,
  type ItemRarity,
  MAX_MYTHIC_PER_CHEST,
  RARITY_KINDS,
} from '../data/store'
import { type WeaponId, weaponList } from '../data/weapons'

export type ChestReward =
  | { kind: 'weapon'; weapon: WeaponId; rarity: ItemRarity }
  | { kind: 'card'; card: CardId; rarity: ItemRarity }
  | { kind: 'weaponSkin'; weapon: WeaponId; rarity: ItemRarity }
  | { kind: 'characterSkin'; rarity: ItemRarity }

const KIND_ORDER: readonly ChestItemKind[] = ['weapon', 'card', 'weaponSkin', 'characterSkin']

const CARDS_BY_RARITY: Partial<Record<ItemRarity, readonly CardDef[]>> = {}
for (const rarity of ITEM_RARITY_ORDER) {
  const cards = cardList.filter((c) => (c.rarity as ItemRarity) === rarity)
  if (cards.length > 0) CARDS_BY_RARITY[rarity] = cards
}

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

function isSkin(reward: ChestReward): boolean {
  return reward.kind === 'weaponSkin' || reward.kind === 'characterSkin'
}

function hasSkinAtRarity(rarity: ItemRarity): boolean {
  const kinds = RARITY_KINDS[rarity]
  return (kinds.weaponSkin ?? 0) > 0 || (kinds.characterSkin ?? 0) > 0
}

function availableKindsAt(rarity: ItemRarity): { item: ChestItemKind; weight: number }[] {
  const weights = RARITY_KINDS[rarity]
  const out: { item: ChestItemKind; weight: number }[] = []
  for (const kind of KIND_ORDER) {
    const weight = weights[kind] ?? 0
    if (weight <= 0) continue
    if (kind === 'card' && !CARDS_BY_RARITY[rarity]?.length) continue
    out.push({ item: kind, weight })
  }
  return out
}

function buildReward(kind: ChestItemKind, rarity: ItemRarity, rng: () => number): ChestReward {
  if (kind === 'weapon') {
    return { kind: 'weapon', weapon: pickFrom(weaponList, rng).id, rarity }
  }
  if (kind === 'card') {
    const pool = CARDS_BY_RARITY[rarity] ?? cardList
    return { kind: 'card', card: pickFrom(pool, rng).id, rarity }
  }
  if (kind === 'weaponSkin') {
    return { kind: 'weaponSkin', weapon: pickFrom(weaponList, rng).id, rarity }
  }
  return { kind: 'characterSkin', rarity }
}

function rollForRarity(targetRarity: ItemRarity, rng: () => number): ChestReward {
  const start = ITEM_RARITY_ORDER.indexOf(targetRarity)
  for (let i = start; i >= 0; i--) {
    const rarity = ITEM_RARITY_ORDER[i] as ItemRarity
    const entries = availableKindsAt(rarity)
    if (entries.length === 0) continue
    return buildReward(pickWeighted(entries, rng), rarity, rng)
  }
  for (let i = start + 1; i < ITEM_RARITY_ORDER.length; i++) {
    const rarity = ITEM_RARITY_ORDER[i] as ItemRarity
    const entries = availableKindsAt(rarity)
    if (entries.length === 0) continue
    return buildReward(pickWeighted(entries, rng), rarity, rng)
  }
  return { kind: 'weapon', weapon: pickFrom(weaponList, rng).id, rarity: targetRarity }
}

function bestSkinRarityForChest(id: ChestId): ItemRarity {
  const odds = CHEST_RARITY_ODDS[id]
  for (let i = ITEM_RARITY_ORDER.length - 1; i >= 0; i--) {
    const rarity = ITEM_RARITY_ORDER[i] as ItemRarity
    if ((odds[rarity] ?? 0) > 0 && hasSkinAtRarity(rarity)) return rarity
  }
  for (let i = ITEM_RARITY_ORDER.length - 1; i >= 0; i--) {
    const rarity = ITEM_RARITY_ORDER[i] as ItemRarity
    if (hasSkinAtRarity(rarity)) return rarity
  }
  return 'common'
}

function rollGuaranteedSkin(id: ChestId, rng: () => number): ChestReward {
  const rarity = bestSkinRarityForChest(id)
  if (clampUnit(rng()) < 0.5) {
    return { kind: 'weaponSkin', weapon: pickFrom(weaponList, rng).id, rarity }
  }
  return { kind: 'characterSkin', rarity }
}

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
 * Pure reward roll for a store Reward Crate. Uses `rng` returning `[0, 1)`.
 * Each item rolls its rarity from `CHEST_RARITY_ODDS`, then its kind from `RARITY_KINDS`.
 * Applies `CHEST_GUARANTEE` if needed and returns items sorted ascending by `rewardRank`.
 */
export function rollChest(id: ChestId, rng: () => number): ChestReward[] {
  const count = CHEST_ITEM_COUNT[id]
  const odds = CHEST_RARITY_ODDS[id]
  const rarityEntries: { item: ItemRarity; weight: number }[] = []
  for (const rarity of ITEM_RARITY_ORDER) {
    const weight = odds[rarity] ?? 0
    if (weight > 0) rarityEntries.push({ item: rarity, weight })
  }

  const items: ChestReward[] = []
  // Once the crate has given MAX_MYTHIC_PER_CHEST mythics, the rest roll without mythic
  // (the other rarities keep their relative weights).
  const noMythic = rarityEntries.filter((e) => e.item !== 'mythic')
  let mythics = 0
  for (let i = 0; i < count; i++) {
    const pool = mythics >= MAX_MYTHIC_PER_CHEST && noMythic.length > 0 ? noMythic : rarityEntries
    const rarity = pickWeighted(pool, rng)
    if (rarity === 'mythic') mythics++
    items.push(rollForRarity(rarity, rng))
  }

  const guarantee = CHEST_GUARANTEE[id]
  if (guarantee === 'skin' && items.length > 0 && !items.some(isSkin)) {
    let minIdx = 0
    let minRank = rewardRank(items[0] as ChestReward)
    for (let i = 1; i < items.length; i++) {
      const rank = rewardRank(items[i] as ChestReward)
      if (rank < minRank) {
        minRank = rank
        minIdx = i
      }
    }
    items[minIdx] = rollGuaranteedSkin(id, rng)
  }

  return items.sort((a, b) => rewardRank(a) - rewardRank(b))
}
