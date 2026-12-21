import { applyBaseCommand, updateDoors } from '../systems/base'
import { updateBoss } from '../systems/boss'
import { updateBots } from '../systems/bots'
import { updateBox } from '../systems/box'
import { updateBurn } from '../systems/burn'
import { updateCollision } from '../systems/collision'
import { updatePlayerDamage } from '../systems/damage'
import { applyDevCommands } from '../systems/dev'
import { updateEnemies } from '../systems/enemies'
import { updateGhosts } from '../systems/ghosts'
import { updateHide } from '../systems/hide'
import { updateMelee } from '../systems/melee'
import { updateMovement } from '../systems/movement'
import { updateProjectiles } from '../systems/projectiles'
import { updateRounds } from '../systems/rounds'
import { updateShop } from '../systems/shop'
import { updateSpawn } from '../systems/spawn'
import { updateTurrets } from '../systems/turrets'
import { beginUlt, updateUlt } from '../systems/ult'
import { updateWeapons } from '../systems/weapons'
import type { InputState } from './input'
import type { World } from './world'

// A function (not an inline check) so TypeScript does not narrow the phase across system calls.
const isFailed = (world: World) => world.round.phase === 'failed'

/** Advances the simulation by one fixed step. Order matters. */
export function stepWorld(world: World, input: InputState, dt: number): void {
  // Mission failed: everything freezes until the run is reset.
  if (isFailed(world)) return

  applyDevCommands(world, input.dev)

  const p = world.player
  p.prevX = p.x
  p.prevZ = p.z

  updateShop(world, input, dt) // buy/use commands + timed potion effects
  updateBox(world, input.openBox, dt) // Mystery Box: open with a key, roulette, prize to its slot
  if (input.base) applyBaseCommand(world, input.base) // base upgrades, repairs, turrets
  updateDoors(world) // open for the player when near
  beginUlt(world, input, dt) // charge by kills, ult button, its clock
  updateMovement(world, input, dt) // + walls/obstacles
  updateHide(world) // trees/bushes
  updateEnemies(world, dt) // flow field, wander, wall attacks; rebuilds the enemy spatial hash
  updateBoss(world, dt) // boss attacks (slam, rock throw) and boulders in flight
  if (!isFailed(world)) updatePlayerDamage(world, dt)
  if (isFailed(world)) {
    // Died this step: freeze right here.
    world.tick++
    return
  }
  updateProjectiles(world, dt)
  updateCollision(world)
  updateUlt(world, dt) // dash kills, homing bullets, exploding cards
  updateBurn(world, dt) // shotgun mods: fire over time, Wildfire, Dragon's breath blasts
  updateTurrets(world, dt)
  updateWeapons(world, dt, input.reload, input.fire, input.toggleAutoFire, input.switchWeapon)
  updateMelee(world, dt, input.special) // swing hits (after its delay) + knockback; pirate's fury
  updateGhosts(world, dt) // cutlass mod: ghost pirates chase and slash
  updateBots(world, dt) // dev ally bots: follow the player and shoot
  updateSpawn(world, dt)
  updateRounds(world, input, dt)

  world.tick++
}
