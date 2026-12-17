import {
  getMod,
  isModLevel,
  type ModId,
  maxEquippedFor,
  modPrice,
  modsFor,
  sanitizeEquippedMods,
  weaponLevel,
} from '../data/weaponMods'
import { getWeapon, type WeaponId } from '../data/weapons'
import type { MetaStore } from './save'
import { weaponXp } from './weaponXp'

/** Mod-slot levels bought for a weapon (ascending; a copy). */
export function ownedMods(store: MetaStore, id: WeaponId): number[] {
  return (store.data.ownedMods[id] ?? []).slice()
}

let unlockAll = false

/**
 * DEV (`?debug=1`): every mod counts as bought, without coins or levels, so they can all be
 * tested. Nothing is written to `ownedMods`. Set by `main.ts`.
 */
export function setUnlockAllMods(on: boolean) {
  unlockAll = on
}

export function ownsMod(store: MetaStore, id: WeaponId, level: number): boolean {
  if (unlockAll && isModLevel(level, getWeapon(id))) return true
  return store.data.ownedMods[id]?.includes(level) ?? false
}

/** Mods equipped on a weapon that the player owns (a copy, in equip order). */
export function equippedMods(store: MetaStore, id: WeaponId): ModId[] {
  return (store.data.equippedMods[id] ?? []).filter((m) => {
    const def = getMod(m)
    return def !== undefined && ownsMod(store, id, def.level)
  })
}

export type ModToggleResult = 'equipped' | 'unequipped' | 'swapped' | 'full' | 'locked' | 'invalid'

/**
 * Equips a bought mod on a weapon, or takes it off when already equipped. A mod of the same
 * group (magazines) is swapped out ('swapped'); with `maxEquippedFor` on it refuses ('full').
 */
export function toggleMod(store: MetaStore, id: WeaponId, modId: ModId): ModToggleResult {
  const weapon = getWeapon(id)
  const mod = weapon ? modsFor(weapon).find((m) => m.id === modId) : undefined
  if (!weapon || !mod) return 'invalid'
  if (!ownsMod(store, id, mod.level)) return 'locked'
  const current = equippedMods(store, id)
  if (current.includes(modId)) {
    save(
      store,
      id,
      current.filter((m) => m !== modId),
    )
    return 'unequipped'
  }
  const rival = mod.group ? current.find((m) => getMod(m)?.group === mod.group) : undefined
  if (rival) {
    save(
      store,
      id,
      current.map((m) => (m === rival ? modId : m)),
    )
    return 'swapped'
  }
  if (current.length >= maxEquippedFor(weapon)) return 'full'
  save(store, id, [...current, modId])
  return 'equipped'
}

function save(store: MetaStore, id: WeaponId, ids: ModId[]) {
  const weapon = getWeapon(id)
  if (!weapon) return
  void store.save({
    equippedMods: { ...store.data.equippedMods, [id]: sanitizeEquippedMods(weapon, ids) },
  })
}

/** Equipped (and owned) mods of each weapon in `ids`, for a run start. */
export function equippedModsFor(
  store: MetaStore,
  ids: readonly WeaponId[],
): Partial<Record<WeaponId, ModId[]>> {
  const out: Partial<Record<WeaponId, ModId[]>> = {}
  for (const id of ids) {
    const mods = equippedMods(store, id)
    if (mods.length) out[id] = mods
  }
  return out
}

export type ModPurchaseResult = 'ok' | 'owned' | 'locked' | 'invalid' | 'insufficient'

/**
 * Buys the mod slot at `level` for a weapon with wallet coins. The weapon must have reached that
 * level first ('locked' otherwise). Coins and ownership are saved in one write.
 */
export function buyWeaponMod(store: MetaStore, id: WeaponId, level: number): ModPurchaseResult {
  if (!isModLevel(level, getWeapon(id))) return 'invalid'
  if (ownsMod(store, id, level)) return 'owned'
  if (weaponLevel(weaponXp(store, id)) < level) return 'locked'
  const price = modPrice(level)
  const coins = store.data.walletCoins
  if (coins < price) return 'insufficient'
  void store.save({
    walletCoins: coins - price,
    ownedMods: { ...store.data.ownedMods, [id]: [...ownedMods(store, id), level] },
  })
  return 'ok'
}
