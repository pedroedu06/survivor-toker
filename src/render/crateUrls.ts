import commonUrl from '../../art/props/reward_crate_common.glb?url'
import epicUrl from '../../art/props/reward_crate_epic.glb?url'
import legendaryUrl from '../../art/props/reward_crate_legendary.glb?url'
import mythicUrl from '../../art/props/reward_crate_mythic.glb?url'
import uncommonUrl from '../../art/props/reward_crate_uncommon.glb?url'
import { type CrateRarity, crateColor } from '../data/runReward'
import type { ChestModel } from './chestShowcase'

const URLS: Record<CrateRarity, string> = {
  common: commonUrl,
  uncommon: uncommonUrl,
  epic: epicUrl,
  legendary: legendaryUrl,
  mythic: mythicUrl,
}

/** The run's crate for the opening stage (`art/props/reward_crate_<rarity>.glb`). */
export function crateModel(rarity: CrateRarity): ChestModel {
  return { url: URLS[rarity], node: `reward_crate_${rarity}`, color: crateColor(rarity) }
}
