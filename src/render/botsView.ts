import type { Mesh, Object3D } from 'three'
import type { World } from '../core/world'
import { botDefs } from '../data/bots'
import {
  type CharacterAssets,
  characterTemplate,
  createPlayerPose,
  createPlayerView,
  type DeathSmoke,
  type PlayerPose,
  type PlayerView,
} from './characters'

type BotSlot = { view: PlayerView; pose: PlayerPose; shadow: Mesh }

export type BotsView = {
  update(world: World, alpha: number, dt: number): void
  dispose(): void
}

/**
 * Dev ally bots (`world.bots`): one character per active bot, in its skin, holding its weapon.
 * Views are made when a bot turns on and freed when it turns off (no cost without bots).
 */
export function createBotsView(
  parent: Object3D,
  characters: CharacterAssets,
  smoke: DeathSmoke,
  makeShadow: () => Mesh,
): BotsView {
  const slots: (BotSlot | null)[] = botDefs.map(() => null)

  function free(i: number) {
    const s = slots[i]
    if (!s) return
    s.view.dispose()
    s.shadow.removeFromParent()
    s.shadow.geometry.dispose()
    slots[i] = null
  }

  return {
    update(world, alpha, dt) {
      for (let i = 0; i < slots.length; i++) {
        const b = world.bots[i]
        const def = botDefs[i]
        if (!b?.active || !def) {
          free(i)
          continue
        }
        let s = slots[i]
        if (!s) {
          const shadow = makeShadow()
          parent.add(shadow)
          s = {
            view: createPlayerView(
              parent,
              characterTemplate(characters, def.skin),
              smoke,
              characters.weapons,
            ),
            pose: createPlayerPose(def.weapon),
            shadow,
          }
          slots[i] = s
        }
        const x = b.prevX + (b.x - b.prevX) * alpha
        const z = b.prevZ + (b.z - b.prevZ) * alpha
        s.pose.shots = b.shots
        s.pose.reloadTimer = b.reloadTimer
        s.shadow.position.set(x, 0, z)
        s.view.updatePose(s.pose, x, z, Math.atan2(b.facingX, b.facingZ), dt)
      }
    },
    dispose() {
      for (let i = 0; i < slots.length; i++) free(i)
    },
  }
}
