import bossBruteUrl from '../../art/characters/boss_brute_game.glb?url'
import bossMageUrl from '../../art/characters/boss_mage_game.glb?url'
import bossWerewolfUrl from '../../art/characters/boss_werewolf_game.glb?url'
import bruteRockUrl from '../../art/props/brute_rock.glb?url'
import mageOrbUrl from '../../art/props/mage_lightning_orb.glb?url'

/**
 * Boss model files. Kept in a module with no imports of its own: `characters.ts` needs the list
 * at load time and `bossView.ts` imports `characters.ts`, so defining it there made a cycle
 * ("Cannot access 'BOSS_URLS' before initialization").
 */
export { bossBruteUrl, bossMageUrl, bossWerewolfUrl, bruteRockUrl, mageOrbUrl }
export const BOSS_URLS: readonly string[] = [
  bossBruteUrl,
  bossWerewolfUrl,
  bossMageUrl,
  bruteRockUrl,
  mageOrbUrl,
]
