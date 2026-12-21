import { Group, Mesh, MeshLambertMaterial, type Object3D, SkinnedMesh } from 'three'
import type { Ghost, World } from '../core/world'
import { CREW_RATE, CREW_TIME } from '../data/weaponMods'
import { cutlass } from '../data/weapons'
import {
  type CharacterAssets,
  characterTemplate,
  createPlayerPose,
  createPlayerView,
  type DeathSmoke,
  type PlayerPose,
  type PlayerView,
} from './characters'

export type GhostsView = {
  update(world: World, alpha: number, dt: number): void
  dispose(): void
}

const OPACITY = 0.72
/** Seconds a ghost takes to fade in and out, and how high it floats (m). */
const FADE = 0.35
const FLOAT = 0.18

type Slot = {
  holder: Group
  view: PlayerView
  pose: PlayerPose
  body: MeshLambertMaterial
  weapon: MeshLambertMaterial
  time: number
  shown: boolean
}

/**
 * Ghost crew (cutlass mod): Jack's own model, see-through and pale blue, cutlass in hand. The
 * models are only made in a run whose cutlass has the mod (one per frame, hidden until called).
 */
export function createGhostsView(
  parent: Object3D,
  characters: CharacterAssets,
  smoke: DeathSmoke,
): GhostsView {
  const slots: Slot[] = []

  const ghostMaterial = (vertexColors: boolean) =>
    new MeshLambertMaterial({
      vertexColors,
      color: 0xc8ffff,
      emissive: 0x3a9fb0,
      transparent: true,
      opacity: OPACITY,
    })

  function build(): Slot {
    const holder = new Group()
    holder.visible = false
    parent.add(holder)
    const view = createPlayerView(
      holder,
      characterTemplate(characters, 'pirate'),
      undefined,
      characters.weapons,
    )
    const body = ghostMaterial(true)
    const weapon = ghostMaterial(false)
    // The clones share their materials with the real characters and weapons: swap, never edit.
    holder.traverse((o) => {
      if (!(o instanceof Mesh)) return
      o.material = o instanceof SkinnedMesh ? body : weapon
      o.castShadow = false
    })
    const pose = createPlayerPose(cutlass)
    pose.fireRate = CREW_RATE
    return { holder, view, pose, body, weapon, time: 0, shown: false }
  }

  function draw(s: Slot, g: Ghost, alpha: number, dt: number) {
    const x = g.prevX + (g.x - g.prevX) * alpha
    const z = g.prevZ + (g.z - g.prevZ) * alpha
    const yaw = Math.atan2(g.facingX, g.facingZ)
    if (g.active !== s.shown) {
      s.shown = g.active
      s.holder.visible = g.active
      s.time = 0
      smoke.spawn(x, z, yaw)
    }
    if (!g.active) return
    s.time += dt
    const fade = Math.min(1, (CREW_TIME - g.life) / FADE + 0.15, g.life / FADE)
    s.body.opacity = s.weapon.opacity = OPACITY * fade
    s.holder.position.y = FLOAT + Math.sin(s.time * 4) * 0.06
    s.pose.shots = g.shots
    s.view.updatePose(s.pose, x, z, yaw, dt)
  }

  return {
    update(world, alpha, dt) {
      const wanted = world.loadout.some((w) => (w.special?.crewChance ?? 0) > 0)
      if (wanted && slots.length < world.ghosts.length) slots.push(build())
      for (let i = 0; i < slots.length; i++) {
        const s = slots[i]
        const g = world.ghosts[i]
        if (s && g) draw(s, g, alpha, dt)
      }
    },
    dispose() {
      for (const s of slots) {
        s.view.dispose()
        s.holder.removeFromParent()
        s.body.dispose()
        s.weapon.dispose()
      }
      slots.length = 0
    },
  }
}
