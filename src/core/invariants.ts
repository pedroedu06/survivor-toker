import { tierDef } from '../data/base'
import { BOX_ROLL_TIME, RARITY_ORDER } from '../data/box'
import { DECK_SIZE } from '../data/cards'
import { enemyKinds } from '../data/enemies'
import { shopItems } from '../data/shop'
import { weaponUpgrades } from '../data/upgrades'
import { boxDistance } from './navGrid'
import type { World } from './world'

const EPS = 1e-6

/**
 * Sanity checks on the world state. Returns human-readable problems ([] = all good).
 * Used by the debug build (every few ticks), the soak test and replays to catch bugs early.
 * Allocates: do not call every frame in release builds.
 */
export function checkInvariants(world: World): string[] {
  const problems: string[] = []
  const bad = (msg: string) => problems.push(msg)
  const finite = (v: number, what: string) => {
    if (!Number.isFinite(v)) bad(`${what} is not finite (${v})`)
  }

  const p = world.player
  const half = world.arena.halfSize
  finite(p.x, 'player.x')
  finite(p.z, 'player.z')
  finite(p.facingX, 'player.facingX')
  finite(p.facingZ, 'player.facingZ')
  if (Math.abs(p.x) > half + EPS || Math.abs(p.z) > half + EPS) {
    bad(`player outside arena (${p.x.toFixed(2)}, ${p.z.toFixed(2)})`)
  }
  finite(p.hp, 'player.hp')
  finite(p.shield, 'player.shield')
  if (p.hp < 0 || p.hp > p.maxHp + EPS) bad(`player.hp out of range (${p.hp})`)
  if (p.shield < 0 || p.shield > world.playerDef.maxShield + EPS) {
    bad(`player.shield out of range (${p.shield})`)
  }
  if (p.hp <= 0 && world.round.phase !== 'failed') bad('player has 0 HP but the run is not failed')
  if (world.weapon.kind === 'melee' && p.ammo !== 0) bad(`melee weapon with ammo ${p.ammo}`)
  if (!Number.isInteger(p.ammo) || p.ammo < 0 || p.ammo > world.weapon.magSize) {
    bad(`player.ammo out of range (${p.ammo}/${world.weapon.magSize})`)
  }
  if (world.loadout[p.slot] !== world.weapon) bad(`slot ${p.slot} is not the equipped weapon`)
  world.loadout.forEach((w, i) => {
    const a = i === p.slot ? p.ammo : (p.slotAmmo[i] ?? -1)
    if (!Number.isInteger(a) || a < 0 || a > w.magSize) bad(`slot ${i} ammo out of range (${a})`)
  })
  if (!Number.isFinite(p.swapTimer) || p.swapTimer < 0) bad(`player.swapTimer invalid`)
  const box = world.box
  if (!Number.isFinite(box.timer) || box.timer < 0 || box.timer > BOX_ROLL_TIME + 1e-9) {
    bad(`box.timer out of range (${box.timer})`)
  }
  if (box.timer > 0 !== (box.prize !== null))
    bad('box prize without a running roll (or vice versa)')
  if (!Number.isInteger(world.keys) || world.keys < 0) bad(`keys invalid (${world.keys})`)
  if (world.slotRarity.length !== world.loadout.length) bad('slotRarity does not match the loadout')
  for (const r of world.slotRarity) if (!RARITY_ORDER.includes(r)) bad(`unknown rarity ${r}`)
  if (world.deck.length > DECK_SIZE) bad(`deck has ${world.deck.length} cards`)
  if (new Set(world.deck).size !== world.deck.length) bad('deck has a repeated card')
  if (!Number.isInteger(p.shots) || p.shots < 0) bad(`player.shots invalid (${p.shots})`)
  for (const t of [
    'hurtTimer',
    'speedBoostTimer',
    'damageBoostTimer',
    'reloadTimer',
    'swingTimer',
  ] as const) {
    finite(p[t], `player.${t}`)
    if (p[t] < 0) bad(`player.${t} is negative (${p[t]})`)
  }

  let enemies = 0
  world.enemies.forEach((e, i) => {
    if (!e.active) return
    enemies++
    finite(e.x, `enemy[${i}].x`)
    finite(e.z, `enemy[${i}].z`)
    finite(e.hp, `enemy[${i}].hp`)
    if (Math.abs(e.x) > half + EPS || Math.abs(e.z) > half + EPS) bad(`enemy[${i}] outside arena`)
    if (e.hp <= 0) bad(`enemy[${i}] is active with hp ${e.hp}`)
    finite(e.kbX, `enemy[${i}].kbX`)
    finite(e.kbZ, `enemy[${i}].kbZ`)
    if (!Number.isInteger(e.kind) || e.kind < 0 || e.kind >= enemyKinds.length)
      bad(`enemy[${i}] has unknown kind ${e.kind}`)
  })
  if (enemies !== world.activeEnemies) {
    bad(`activeEnemies=${world.activeEnemies} but ${enemies} enemies are active`)
  }

  let projectiles = 0
  world.projectiles.forEach((pr, i) => {
    if (!pr.active) return
    projectiles++
    finite(pr.x, `projectile[${i}].x`)
    finite(pr.z, `projectile[${i}].z`)
    if (Math.abs(pr.x) > half + 1 || Math.abs(pr.z) > half + 1)
      bad(`projectile[${i}] outside arena`)
    if (!(pr.radius > 0)) bad(`projectile[${i}] has radius ${pr.radius}`)
    if (!Number.isInteger(pr.pierceLeft) || pr.pierceLeft < 0)
      bad(`projectile[${i}] pierceLeft invalid (${pr.pierceLeft})`)
    if (pr.blastRadius < 0 || pr.blastDamage < 0) bad(`projectile[${i}] blast invalid`)
  })
  if (projectiles !== world.activeProjectiles) {
    bad(`activeProjectiles=${world.activeProjectiles} but ${projectiles} are active`)
  }

  const r = world.round
  finite(r.timer, 'round.timer')
  if (r.timer < 0) bad(`round.timer is negative (${r.timer})`)
  if (r.number > 0) {
    if (r.killed > r.spawned) bad(`round.killed (${r.killed}) > spawned (${r.spawned})`)
    if (r.spawned > r.total) bad(`round.spawned (${r.spawned}) > total (${r.total})`)
    if (r.phase === 'intermission' && enemies > 0)
      bad(`${enemies} zombies alive in the intermission`)
  }
  if (r.phase === 'failed' && !r.failReason) bad('run failed without a reason')
  if (r.knightsSpawned > r.knightsTotal) {
    bad(`round.knightsSpawned (${r.knightsSpawned}) > knightsTotal (${r.knightsTotal})`)
  }
  if (r.number > 0 && r.phase === 'active' && r.spawnMask === 0)
    bad('active round with no spawn point')
  if (r.spawnMask >= 1 << world.map.spawnPoints.length)
    bad(`spawnMask ${r.spawnMask} has unknown points`)

  if (!Number.isInteger(world.coins) || world.coins < 0) bad(`coins invalid (${world.coins})`)
  if (!Number.isInteger(world.gems) || world.gems < 0) bad(`gems invalid (${world.gems})`)
  for (const item of shopItems) {
    const n = world.inventory[item.id] ?? 0
    if (!Number.isInteger(n) || n < 0) bad(`inventory.${item.id} invalid (${n})`)
    if (item.maxStack !== undefined && n > item.maxStack) {
      bad(`inventory.${item.id}=${n} above max ${item.maxStack}`)
    }
  }
  for (const [weaponId, levels] of Object.entries(world.weaponLevels)) {
    for (const up of weaponUpgrades) {
      const level = levels[up.id] ?? 0
      if (level < 0 || level > up.maxLevel)
        bad(`weapon ${weaponId} ${up.id} level ${level} invalid`)
    }
  }
  // Base: life within the tier, tiers in range, nobody inside an intact wall.
  const slots = world.map.slots ?? []
  world.structures.forEach((s, i) => {
    const def = slots[i]
    if (!def) {
      bad(`structure[${i}] has no slot`)
      return
    }
    finite(s.hp, `structure ${def.id}.hp`)
    const tier = world.sideTier[['n', 'e', 's', 'w'].indexOf(def.side)] ?? 0
    if (s.maxHp !== tierDef(tier).hp) bad(`${def.id} maxHp ${s.maxHp} != tier ${tier} life`)
    if (s.hp < 0 || s.hp > s.maxHp + EPS) bad(`${def.id} hp out of range (${s.hp})`)
    if (s.hp <= 0) return
    const pr = world.playerDef.radius
    if (!s.open && boxDistance(def.box, p.x, p.z) < pr - 0.05) bad(`player inside ${def.id}`)
  })
  world.sideTier.forEach((t, i) => {
    if (!Number.isInteger(t) || t < 1 || t > 4) bad(`sideTier[${i}] invalid (${t})`)
  })
  world.turrets.forEach((t, i) => {
    finite(t.yaw, `turret[${i}].yaw`)
  })
  if (p.hidden && p.exposed) bad('player hidden and exposed at once')
  return problems
}
