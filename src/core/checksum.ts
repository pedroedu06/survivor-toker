import { RARITY_ORDER } from '../data/box'
import { cardIndex } from '../data/cards'
import { characterIndex } from '../data/characters'
import { difficulties } from '../data/modes'
import { modIndex } from '../data/weaponMods'
import { weaponIds, weaponIndex } from '../data/weapons'
import type { World } from './world'

/**
 * Short hash of the gameplay state (FNV-1a over rounded numbers).
 * Two runs with the same checksum ended in the same state: used to verify replays.
 */
export function worldChecksum(world: World): string {
  let h = 0x811c9dc5
  const mix = (v: number) => {
    // Round so tiny float noise in the last digits does not matter.
    let x = Math.round(v * 1000) | 0
    for (let i = 0; i < 4; i++) {
      h ^= x & 0xff
      h = Math.imul(h, 0x01000193)
      x >>>= 8
    }
  }

  const p = world.player
  mix(world.tick)
  mix(p.x)
  mix(p.z)
  mix(p.hp)
  mix(p.shield)
  mix(world.coins)
  mix(world.kills)
  for (const id of weaponIds) mix(world.weaponKills[id])
  mix(world.round.number)
  mix(world.round.killed)
  mix(world.round.spawned)
  mix(world.round.spawnMask)
  mix(world.activeEnemies)
  mix(world.activeProjectiles)
  mix(p.hidden ? 1 : 0)
  mix(weaponIndex(world.weapon.id))
  mix(p.ammo)
  mix(p.reloadTimer)
  mix(p.shots)
  mix(p.autoFire ? 1 : 0)
  mix(p.swingTimer)
  mix(p.slot)
  mix(p.swapTimer)
  for (const w of world.loadout) mix(weaponIndex(w.id))
  for (const a of p.slotAmmo) mix(a)
  for (const r of world.slotRarity) mix(RARITY_ORDER.indexOf(r))
  for (const c of world.deck) mix(cardIndex(c.id))
  if (world.character) mix(characterIndex(world.character.id) + 1)
  // Only when set, so runs logged before difficulties keep their checksum.
  if (world.difficulty) mix(100 + difficulties.findIndex((d) => d.id === world.difficulty))
  // Only when set, so runs logged before weapon mods keep their checksum.
  for (const id of weaponIds) {
    const mods = world.weaponMods[id]
    if (!mods) continue
    for (const m of mods) mix(1000 + weaponIndex(id) * 100 + modIndex(m))
  }
  mix(world.keys)
  // Only once one dropped, so older runs keep their checksum.
  if (world.gems > 0) mix(world.gems)
  if (world.botCount > 0) {
    mix(world.botCount)
    for (const b of world.bots) {
      if (!b.active) continue
      mix(b.x)
      mix(b.z)
      mix(b.ammo)
      mix(b.shots)
    }
  }
  // Only once an ult was used, so runs logged before the ults keep their checksum.
  if (p.ultUses > 0) {
    mix(p.ultUses)
    mix(p.ultCharge)
    mix(p.ultActive ? p.ultTime : -1)
    for (const s of world.ultShots) {
      if (!s.active) continue
      mix(s.x)
      mix(s.z)
    }
  }
  if (p.ultAiming) mix(-2)
  if (p.rageTimer > 0) mix(p.rageTimer)
  if (world.ultBomb.active) {
    mix(world.ultBomb.time)
    mix(world.ultBomb.x)
    mix(world.ultBomb.z)
  }
  for (const g of world.ghosts) {
    if (!g.active) continue
    mix(g.x)
    mix(g.z)
    mix(g.life)
  }
  // Only while sliding, so runs on maps without ice keep their checksum.
  if (p.sliding) {
    mix(p.slideX)
    mix(p.slideZ)
  }
  mix(world.boxDay)
  mix(world.box.timer)
  mix(world.box.opened)
  mix(world.box.prize ? weaponIndex(world.box.prize.weapon) : -1)
  mix(world.box.prize ? RARITY_ORDER.indexOf(world.box.prize.rarity) : -1)
  for (const s of world.structures) mix(s.hp)
  for (const tier of world.sideTier) mix(tier)
  for (const t of world.turrets) {
    mix(t.active ? 1 : 0)
    mix(t.yaw)
  }
  for (const e of world.enemies) {
    if (!e.active) continue
    mix(e.x)
    mix(e.z)
    mix(e.hp)
    mix(e.kind)
    mix(e.attack)
    mix(e.attackTimer)
    mix(e.attackDone ? 1 : 0)
    mix(e.attackCooldown)
    mix(e.aimX)
    mix(e.aimZ)
    if (e.sliding) {
      mix(e.slideX)
      mix(e.slideZ)
    }
  }
  for (const r of world.bossRocks) {
    if (!r.active) continue
    mix(r.x)
    mix(r.z)
    mix(r.vx)
    mix(r.vz)
    mix(r.life)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}
