# Weapon upgrades (proposal)

[idea] Draft for the user to review. Every number is a guess.

**Rifles, shotguns, SMGs and snipers: implemented** (2026-12-17, values [provisional], see "Weapon mods" in `DESIGN.md`): max 5 mods equipped per weapon, the extended mag and the drum are exclusive. Melee weapons: 5 items (levels 10..50), content not decided. The other classes are still ideas. Shotgun values as built: see "Weapon mods" in `DESIGN.md` (buckshot and dragon's breath were raised to x2 like the rifles).

Each class has 10 mod slots on the existing weapon track (see "Weapon mods" in `DESIGN.md`): one every 5 levels, bought with coins. Melee weapons are left out for now.

Levels 5-20 and 30-35 improve the basics. Levels **25, 40 and 50** give the class its identity.

## Rifles (assault rifle, AK-47, SCAR) — implemented

Identity: steady damage that pierces the horde.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +30% magazine |
| 10 | 200 | Laser sight | -40% spread, visible beam |
| 15 | 300 | Heavy ammo | 2x damage (was +25%) |
| 20 | 400 | Fast reload | -35% reload time |
| 25 | 500 | **Piercing rounds** | pierces 2 more zombies, ignores armor |
| 30 | 600 | Light trigger | +25% fire rate |
| 35 | 700 | Drum mag | magazine +100% total |
| 40 | 800 | **Marked target** | each hit on the same zombie adds +10% damage, up to +100% |
| 45 | 900 | Critical | 15% chance of 3x damage |
| 50 | 1000 | **Overload** | 4x damage (was 2x), every 10th shot is an explosive round |

## Shotguns (870, tactical, sawed-off) — implemented

Identity: fire first, then spreading fire, then explosions.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended tube | +3 shells |
| 10 | 200 | Choke | tighter pellets, longer range |
| 15 | 300 | Buckshot | +25% damage |
| 20 | 400 | Double load | loads 2 shells at a time |
| 25 | 500 | **Flaming shells** | zombies burn for 3 s, 4% of max HP per second |
| 30 | 600 | Brutal kick | much stronger knockback |
| 35 | 700 | Extra charge | +4 pellets per shot |
| 40 | 800 | **Wildfire** | burning zombies ignite the ones touching them |
| 45 | 900 | Explosive shells | one area explosion per shot |
| 50 | 1000 | **Dragon's breath** | cone of fire; zombies that die burning explode |

## SMGs (SMG, Uzi) — implemented

Identity: a huge number of bullets that bounce and chain.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | magazine 25 -> 35 |
| 10 | 200 | Grip | -30% spread |
| 15 | 300 | Hollow points | +20% damage |
| 20 | 400 | Quick hands | -40% reload time |
| 25 | 500 | **Ricochet** | a bullet jumps to 1 more zombie |
| 30 | 600 | Turbo trigger | +30% fire rate |
| 35 | 700 | Drum mag | magazine 60 |
| 40 | 800 | **Frenzy** | kills add fire rate, up to +50%, lost after 2 s without a kill |
| 45 | 900 | Shock rounds | 10% chance to stun and arc to 3 zombies |
| 50 | 1000 | **Bullet storm** | magazine 80, ricochets 3 times, no reload for 5 s every 100 kills |

## Pistols (pistol, M1911, revolver)

Identity: precise shots with critical hits, a strong secondary.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +50% magazine |
| 10 | 200 | Red dot | -40% spread |
| 15 | 300 | Magnum ammo | +30% damage |
| 20 | 400 | Speed loader | -50% reload time |
| 25 | 500 | **Headhunter** | 25% chance of 3x damage |
| 30 | 600 | Hair trigger | +30% fire rate |
| 35 | 700 | Long barrel | pierces 1 more zombie, more range |
| 40 | 800 | **Execution** | instantly kills zombies below 15% HP |
| 45 | 900 | Chain shot | a critical hit jumps to 3 zombies |
| 50 | 1000 | **Akimbo** | two pistols: 2x bullets and magazine |

## Snipers (sniper, Springfield) — implemented

Identity: one shot that clears a whole line.

| Level | Coins | Mod | Effect |
|---|---|---|---|
| 5 | 100 | Extended mag | +3 rounds |
| 10 | 200 | Scope | +30% range |
| 15 | 300 | Heavy caliber | +35% damage |
| 20 | 400 | Smooth bolt | +25% fire rate |
| 25 | 500 | **Full penetration** | pierces the whole line, ignores armor |
| 30 | 600 | Fast reload | -35% reload time |
| 35 | 700 | Giant slayer | each hit also removes 5% of max HP (1% on bosses) |
| 40 | 800 | **Head burst** | a kill explodes in a small area |
| 45 | 900 | Critical | 30% chance of 3x damage |
| 50 | 1000 | **Railgun** | a beam through everything that leaves a burning trail |

## Open points

- [open] These mods give permanent power, but `DESIGN.md` says meta-progression is unlocks only, never permanent power. That rule must change (or mods must be limited) before implementing.
- [open] Very hard difficulty: flat bonuses fall behind `hpGrowth`, so late-round strength depends on the % of max HP effects. Check their caps on bosses.
- [open] Performance: explosions, fire spread and chains need per-frame limits for large hordes, with pooled objects.
