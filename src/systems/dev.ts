import { clearBossRock, type World } from '../core/world'
import { RARITY_ORDER, type Rarity } from '../data/box'
import { boxWeapon } from '../data/boxBuilds'
import { KIND_BRUTE, KIND_MAGE, KIND_WEREWOLF } from '../data/enemies'
import { SIDES, type Side } from '../data/maps'
import { shopItems } from '../data/shop'
import { ULT_KILLS } from '../data/ults'
import { getWeapon } from '../data/weapons'
import { damageStructure, placeTurret, restoreSide } from './base'
import { setBotCount } from './bots'
import { startRound } from './rounds'
import { spawnEnemy } from './spawn'
import { equipWeapon } from './weapons'

/**
 * Dev/cheat commands. They go through the input (like buy/skip), so a recorded run
 * replays exactly even when the dev panel was used.
 *
 * Commands (';'-separated in one string):
 *   coins:N   add N coins          god:1 / god:0   god mode on/off
 *   ammo:1 / ammo:0  infinite ammo: guns never spend it nor reload
 *   freeze:1 / freeze:0  stop / resume the round and intermission clocks (infinite time)
 *   round:N   jump to round N      spawn:N         spawn N extra zombies now
 *   boss      spawn one Zombie Brute now (active round only)
 *   boss:werewolf  spawn one Werewolf now (active round only)
 *   boss:mage      spawn one Mage now (active round only; it rains while a mage is alive)
 *   killAll   kill every zombie    heal            full HP and shield
 *   endRound  clear the current round (goes to the intermission)
 *   potions   +1 of each potion (up to the max)
 *   wallhp:<slot>:<pct>  set a base piece's life to pct% (slot id like wall_n1 or "all")
 *   breakall  destroy every wall/door      repairall  rebuild every side at full life
 *   turret:<side>        place a free turret (n/e/s/w)
 *   weapon:<id>          put a weapon in its loadout slot (full magazine) and equip it
 *   keys:N               add N Mystery Box keys
 *   boxFree              no one-opening-per-intermission limit (DEV)
 *   bots:N               N dev ally bots (0-3; roam near the player and shoot, immortal)
 *   box:<id>:<rarity>[:<build>]  give a weapon as if won from the box (default common, build 0)
 *   ult                  charge the character's ult
 * Unknown commands are ignored.
 */
export function applyDevCommands(world: World, commands: string): void {
  if (!commands) return
  for (const raw of commands.split(';')) {
    const [name = '', arg = '', arg2 = '', arg3 = ''] = raw.trim().split(':')
    const n = Number(arg)
    switch (name) {
      case 'coins':
        if (Number.isFinite(n)) world.coins = Math.max(0, world.coins + Math.trunc(n))
        break
      case 'god':
        world.debugGod = arg !== '0'
        break
      case 'ammo':
        world.debugAmmo = arg !== '0'
        break
      case 'freeze':
        world.debugFreezeTime = arg !== '0'
        break
      case 'round':
        if (Number.isFinite(n) && n >= 1) {
          clearEnemies(world, false)
          for (const r of world.bossRocks) clearBossRock(r)
          startRound(world, Math.trunc(n))
        }
        break
      case 'spawn':
        // Not before round 1 starts (startRound would reset the counters under them).
        if (Number.isFinite(n) && world.round.phase === 'active' && world.round.number > 0) {
          for (let i = 0; i < Math.trunc(n); i++) {
            if (!spawnEnemy(world)) break
            // Extra zombies join the round so it still ends when all are dead.
            world.round.total++
            world.round.spawned++
          }
        }
        break
      case 'boss':
        if (world.round.phase === 'active' && world.round.number > 0) {
          const bossKind =
            arg === 'werewolf' ? KIND_WEREWOLF : arg === 'mage' ? KIND_MAGE : KIND_BRUTE
          if (spawnEnemy(world, bossKind)) {
            world.round.total++
            world.round.spawned++
          }
        }
        break
      case 'killAll':
        clearEnemies(world, true)
        break
      case 'endRound':
        // Clears the round now (the intermission starts on this step's round update).
        if (world.round.phase === 'active' && world.round.number > 0) {
          clearEnemies(world, true)
          for (const r of world.bossRocks) clearBossRock(r)
          world.round.spawned = world.round.total
          world.round.killed = world.round.total
        }
        break
      case 'bots':
        if (Number.isFinite(n)) setBotCount(world, n)
        break
      case 'heal':
        world.player.hp = world.playerDef.maxHp
        world.player.shield = world.playerDef.maxShield
        break
      case 'wallhp': {
        const pct = Number(arg2)
        if (!Number.isFinite(pct)) break
        const slots = world.map.slots ?? []
        for (let i = 0; i < slots.length; i++) {
          if (arg !== 'all' && slots[i]?.id !== arg) continue
          const s = world.structures[i]
          if (!s) continue
          const target = Math.max(0, Math.min(1, pct / 100)) * s.maxHp
          if (target < s.hp) damageStructure(world, i, s.hp - target)
          else if (target > s.hp) {
            s.hp = target
            world.nav.dirty = true
          }
        }
        break
      }
      case 'breakall':
        world.structures.forEach((s, i) => {
          damageStructure(world, i, s.hp)
        })
        break
      case 'repairall':
        for (const side of SIDES) restoreSide(world, side)
        break
      case 'turret':
        if ((SIDES as readonly string[]).includes(arg)) placeTurret(world, arg as Side)
        break
      case 'weapon': {
        const def = getWeapon(arg)
        if (def) equipWeapon(world, def)
        break
      }
      case 'ult':
        world.player.ultCharge = ULT_KILLS
        break
      case 'boxFree':
        world.box.free = true
        break
      case 'keys':
        if (Number.isFinite(n)) world.keys = Math.max(0, world.keys + Math.trunc(n))
        break
      case 'box': {
        const def = getWeapon(arg)
        const rarity = (RARITY_ORDER as readonly string[]).includes(arg2)
          ? (arg2 as Rarity)
          : 'common'
        if (def) equipWeapon(world, boxWeapon(def, rarity, Number(arg3) || 0), rarity)
        break
      }
      case 'potions':
        for (const item of shopItems) {
          if (item.kind !== 'potion' || item.maxStack === undefined) continue
          world.inventory[item.id] = Math.min(item.maxStack, (world.inventory[item.id] ?? 0) + 1)
        }
        break
    }
  }
}

/** Removes every zombie. `countAsKills` keeps round progress (killed) consistent. */
function clearEnemies(world: World, countAsKills: boolean): void {
  for (const e of world.enemies) {
    if (!e.active) continue
    e.active = false
    world.activeEnemies--
    if (countAsKills) {
      world.kills++
      world.round.killed++
    }
  }
}
